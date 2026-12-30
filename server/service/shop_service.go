package service

import (
	"context"
	"errors"
	"fmt"

	"herbst-server/db"
	"herbst-server/db/character"
	"herbst-server/db/shopitem"
	"herbst-server/repository"
)

// Shop purchase domain errors. Route handlers map these to HTTP statuses.
var (
	ErrShopNotFound          = errors.New("shop not found")
	ErrShopClosed            = errors.New("shop is currently closed")
	ErrShopItemNotFound      = errors.New("item not found in this shop")
	ErrShopItemUnavailable   = errors.New("item is not available for purchase")
	ErrShopWrongWorld        = errors.New("shop is not in your current world")
	ErrShopVendorNotPresent  = errors.New("the shopkeeper is not here")
	ErrShopInvalidQuantity   = errors.New("quantity must be between 1 and 100")
	ErrShopOutOfStock        = errors.New("not enough stock")
	ErrShopInsufficientGold  = errors.New("not enough gold")
	ErrShopCharNotFound      = errors.New("character not found")
	ErrShopNotCharacterOwner = errors.New("character does not belong to you")
)

// ShopMaxQuantity caps purchases per request so instance minting stays bounded.
const ShopMaxQuantity = 100

// ShopBuyInput describes a purchase request from an authenticated player.
type ShopBuyInput struct {
	ShopID      int
	ItemID      int
	CharacterID int
	UserID      int
	Quantity    int
}

// ShopBuyItemView describes the purchased shop item in the response.
type ShopBuyItemView struct {
	ID                  int    `json:"id"`
	Name                string `json:"name"`
	EquipmentTemplateID int    `json:"equipment_template_id"`
	Price               int    `json:"price"`
	Quantity            int    `json:"quantity"`
}

// ShopBuyResult is the outcome of a successful purchase.
type ShopBuyResult struct {
	Message     string
	Gold        int
	Stock       int
	Item        ShopBuyItemView
	InstanceIDs []int
}

// ShopService handles vendor purchase flows (TASK-002 / ADR-0004).
type ShopService interface {
	Buy(ctx context.Context, input ShopBuyInput) (*ShopBuyResult, error)
}

type shopService struct {
	tx repository.TransactionRunner
}

// NewShopService creates a ShopService backed by a transaction runner.
func NewShopService(tx repository.TransactionRunner) ShopService {
	return &shopService{tx: tx}
}

// Buy runs the whole purchase inside a single transaction: char/world/shop
// validation, stock decrement, gold debit, and instance minting either all
// commit or all roll back.
func (s *shopService) Buy(ctx context.Context, input ShopBuyInput) (*ShopBuyResult, error) {
	if input.Quantity <= 0 || input.Quantity > ShopMaxQuantity {
		return nil, ErrShopInvalidQuantity
	}

	var result *ShopBuyResult
	err := s.tx.WithTx(ctx, func(tx *db.Tx) error {
		r, err := buyInTx(ctx, tx, input)
		if err != nil {
			return err
		}
		result = r
		return nil
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

func buyInTx(ctx context.Context, tx *db.Tx, input ShopBuyInput) (*ShopBuyResult, error) {
	pc, err := loadBuyerForShop(ctx, tx, input)
	if err != nil {
		return nil, err
	}

	shop, err := tx.ShopTemplate.Get(ctx, input.ShopID)
	if db.IsNotFound(err) {
		return nil, ErrShopNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to load shop: %w", err)
	}
	if !shop.IsActive {
		return nil, ErrShopClosed
	}
	if pc.CurrentWorld != shop.WorldID {
		return nil, ErrShopWrongWorld
	}
	if err := requireVendorNearby(ctx, tx, pc, shop); err != nil {
		return nil, err
	}

	item, err := tx.ShopItem.Query().
		Where(shopitem.IDEQ(input.ItemID), shopitem.ShopIDEQ(input.ShopID)).
		Only(ctx)
	if db.IsNotFound(err) {
		return nil, ErrShopItemNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to load shop item: %w", err)
	}
	if !item.IsEnabled || item.Price < 0 {
		return nil, ErrShopItemUnavailable
	}

	total, err := purchaseTotal(item.Price, input.Quantity)
	if err != nil {
		return nil, err
	}

	// Atomic stock decrement: only succeeds if sufficient stock remains.
	// Concurrent purchases serialize on this row; the predicate re-checks
	// against the committed value after waiting on the row lock.
	affected, err := tx.ShopItem.Update().
		Where(
			shopitem.IDEQ(item.ID),
			shopitem.ShopIDEQ(input.ShopID),
			shopitem.IsEnabledEQ(true),
			shopitem.QuantityGTE(input.Quantity),
		).
		AddQuantity(-input.Quantity).
		Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to decrement shop stock: %w", err)
	}
	if affected == 0 {
		return nil, ErrShopOutOfStock
	}
	remainingStock := item.Quantity - input.Quantity

	// Atomic gold debit: only succeeds if the balance covers the total.
	// A failure here aborts the tx, rolling back the stock decrement.
	affected, err = tx.Character.Update().
		Where(
			character.IDEQ(pc.ID),
			character.GoldCreditsGTE(total),
		).
		AddGoldCredits(-total).
		Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to debit gold: %w", err)
	}
	if affected == 0 {
		return nil, ErrShopInsufficientGold
	}

	updatedPC, err := tx.Character.Get(ctx, pc.ID)
	if err != nil {
		return nil, fmt.Errorf("failed to reload buyer: %w", err)
	}

	tmpl, err := tx.EquipmentTemplate.Get(ctx, item.EquipmentTemplateID)
	if db.IsNotFound(err) {
		return nil, fmt.Errorf("equipment template %d not found: %w", item.EquipmentTemplateID, ErrShopItemUnavailable)
	}
	if err != nil {
		return nil, fmt.Errorf("failed to load equipment template: %w", err)
	}

	instanceIDs, err := mintEquipmentInstances(ctx, tx, tmpl, pc.ID, input.Quantity)
	if err != nil {
		return nil, err
	}

	return &ShopBuyResult{
		Message:     fmt.Sprintf("Bought %s x%d for %d gold.", tmpl.Name, input.Quantity, total),
		Gold:        updatedPC.GoldCredits,
		Stock:       remainingStock,
		Item: ShopBuyItemView{
			ID:                  item.ID,
			Name:                tmpl.Name,
			EquipmentTemplateID: tmpl.ID,
			Price:               item.Price,
			Quantity:            remainingStock,
		},
		InstanceIDs: instanceIDs,
	}, nil
}

// loadBuyerForShop validates that the character exists, is a player
// character, and belongs to the authenticated user.
func loadBuyerForShop(ctx context.Context, tx *db.Tx, input ShopBuyInput) (*db.Character, error) {
	pc, err := tx.Character.Get(ctx, input.CharacterID)
	if db.IsNotFound(err) {
		return nil, ErrShopCharNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to load character: %w", err)
	}
	if pc.IsNPC {
		return nil, ErrShopNotCharacterOwner
	}
	owner, err := pc.QueryUser().Only(ctx)
	if db.IsNotFound(err) {
		return nil, ErrShopNotCharacterOwner
	}
	if err != nil {
		return nil, fmt.Errorf("failed to load character owner: %w", err)
	}
	if owner.ID != input.UserID {
		return nil, ErrShopNotCharacterOwner
	}
	return pc, nil
}

// requireVendorNearby ensures a vendor NPC instance for this shop's template
// stands in the buyer's current room.
func requireVendorNearby(ctx context.Context, tx *db.Tx, pc *db.Character, shop *db.ShopTemplate) error {
	if shop.NpcTemplateID == "" {
		return nil
	}
	vendors, err := tx.Character.Query().
		Where(
			character.IsNPCEQ(true),
			character.CurrentRoomIdEQ(pc.CurrentRoomId),
			character.NpcTemplateIDEQ(shop.NpcTemplateID),
		).
		Count(ctx)
	if err != nil {
		return fmt.Errorf("failed to check vendor presence: %w", err)
	}
	if vendors == 0 {
		return ErrShopVendorNotPresent
	}
	return nil
}

// purchaseTotal computes price * quantity guarding against overflow.
func purchaseTotal(price int, quantity int) (int, error) {
	if quantity <= 0 || quantity > ShopMaxQuantity || price < 0 {
		return 0, fmt.Errorf("%w: invalid price or quantity", ErrShopInvalidQuantity)
	}
	total := price * quantity
	if price > 0 && total/price != quantity {
		return 0, fmt.Errorf("%w: total exceeds limits", ErrShopInvalidQuantity)
	}
	return total, nil
}

// mintEquipmentInstances copies a template into quantity owned equipment
// instances. Each purchased unit is its own wearable/held instance.
func mintEquipmentInstances(ctx context.Context, tx *db.Tx, tmpl *db.EquipmentTemplate, ownerID int, quantity int) ([]int, error) {
	ids := make([]int, 0, quantity)
	for i := 0; i < quantity; i++ {
		inst, err := tx.Equipment.Create().
			SetName(tmpl.Name).
			SetDescription(tmpl.Description).
			SetSlot(tmpl.Slot).
			SetLevel(tmpl.Level).
			SetWeight(tmpl.Weight).
			SetItemType(tmpl.ItemType).
			SetColor(tmpl.Color).
			SetIsImmovable(tmpl.IsImmovable).
			SetIsVisible(tmpl.IsVisible).
			SetEffectType(tmpl.EffectType).
			SetEffectValue(tmpl.EffectValue).
			SetEffectDuration(tmpl.EffectDuration).
			SetIsContainer(tmpl.IsContainer).
			SetContainerCapacity(tmpl.ContainerCapacity).
			SetIsLocked(tmpl.IsLocked).
			SetArmorRating(tmpl.ArmorRating).
			SetArmorType(tmpl.ArmorType).
			SetStats(tmpl.Stats).
			SetRarity(tmpl.Rarity).
			SetSkillRequirement(tmpl.SkillRequirement).
			SetSkillRequirementLevel(tmpl.SkillRequirementLevel).
			SetDamageDiceCount(tmpl.DamageDiceCount).
			SetDamageDiceSides(tmpl.DamageDiceSides).
			SetDamageBonus(tmpl.DamageBonus).
			SetDamageType(tmpl.DamageType).
			SetWeaponType(tmpl.WeaponType).
			SetIsTwoHanded(tmpl.IsTwoHanded).
			SetNillableEquipmentTemplateID(&tmpl.ID).
			SetOwnerId(ownerID).
			Save(ctx)
		if err != nil {
			return nil, fmt.Errorf("failed to create purchased item instance: %w", err)
		}
		ids = append(ids, inst.ID)
	}
	return ids, nil
}
