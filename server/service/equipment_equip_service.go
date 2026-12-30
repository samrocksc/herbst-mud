package service

import (
	"context"
	"errors"
	"fmt"

	"herbst-server/constants"
	"herbst-server/db"
	"herbst-server/db/character"
	"herbst-server/db/equipment"
	"herbst-server/db/predicate"
	"herbst-server/repository"
)

// Equipment equip domain errors. Route handlers map these to HTTP statuses.
var (
	ErrEquipInvalidSlot       = errors.New("item has an invalid equipment slot")
	ErrEquipNotEquipped       = errors.New("item is not equipped")
	ErrEquipItemNotFound      = errors.New("equipment not found")
	ErrEquipCharNotFound      = errors.New("character not found")
	ErrEquipCharNotOwner      = errors.New("character does not belong to you")
	ErrEquipNotOwner          = errors.New("you do not own this item")
	ErrEquipTwoHandedConflict = errors.New("cannot equip off-hand item while wielding a two-handed weapon")
	ErrEquipFailed            = errors.New("failed to update equipment")
)

// EquipInput describes an equip/unequip request from an authenticated player.
// The item is addressed by ID and the character by ID; the character must be
// a player character owned by the authenticated user (ADR-0005).
type EquipInput struct {
	ItemID      int
	CharacterID int
	UserID      int
}

// EquipResult is the outcome of a successful equip/unequip.
type EquipResult struct {
	Message        string
	Messages       []string
	ItemID         int
	Slot           string
	AutoUnequipped []int
}

// EquipmentEquipService handles slot-aware equip/unequip flows
// (TASK-004 / ADR-0005).
type EquipmentEquipService interface {
	Equip(ctx context.Context, input EquipInput) (*EquipResult, error)
	Unequip(ctx context.Context, input EquipInput) (*EquipResult, error)
}

type equipmentEquipService struct {
	tx repository.TransactionRunner
}

// NewEquipmentEquipService creates an EquipmentEquipService backed by a
// transaction runner.
func NewEquipmentEquipService(tx repository.TransactionRunner) EquipmentEquipService {
	return &equipmentEquipService{tx: tx}
}

// Equip sets is_equipped=true in an atomic slot swap: the current occupant of
// the target slot is auto-unequipped in the same transaction that equips the
// new item, so a failure rolls both back. The slot comes from the equipment
// template when the instance carries one (ADR-0005), falling back to the
// instance's own slot otherwise.
func (s *equipmentEquipService) Equip(ctx context.Context, input EquipInput) (*EquipResult, error) {
	var result *EquipResult
	err := s.tx.WithTx(ctx, func(tx *db.Tx) error {
		r, err := equipInTx(ctx, tx, input)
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

func equipInTx(ctx context.Context, tx *db.Tx, input EquipInput) (*EquipResult, error) {
	pc, item, err := loadEquipOwnership(ctx, tx, input)
	if err != nil {
		return nil, err
	}

	// Serialize concurrent equips for this character: the value-preserving
	// no-op update takes the character row's X lock before any equipment
	// row is touched, so the sweep-then-equip pair below cannot interleave
	// with another equip for the same character (same pattern as the buy
	// endpoint's single-row guards).
	affected, err := tx.Character.Update().
		Where(character.IDEQ(pc.ID)).
		AddGoldCredits(0).
		Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to lock character row: %w", err)
	}
	if affected == 0 {
		return nil, ErrEquipCharNotFound
	}

	// ADR-0005: slot is derived from the template's slot field; instances
	// minted from templates already carry it, but the template is the
	// source of truth. Fall back to the instance slot for untemplated gear.
	slot := item.Slot
	if item.EquipmentTemplateID != 0 {
		if tmpl, err := tx.EquipmentTemplate.Get(ctx, item.EquipmentTemplateID); err == nil {
			slot = tmpl.Slot
		}
	}
	if !constants.IsValidSlot(slot) {
		return nil, fmt.Errorf("%w: %s", ErrEquipInvalidSlot, slot)
	}

	messages := []string{}

	// Two-handed rule: equipping off-hand is blocked while a two-handed
	// weapon occupies main_hand (pre-existing behaviour, kept in v1).
	if slot == "off_hand" {
		handled, err := twoHanderInMainHand(ctx, tx, pc.ID)
		if err != nil {
			return nil, err
		}
		if handled {
			return nil, ErrEquipTwoHandedConflict
		}
	}

	// Auto-unequip whatever currently occupies the target slot (and the
	// off-hand too when a two-hander moves into main_hand).
	targets := equipment.OwnerIdEQ(pc.ID)
	idle, err := tx.Equipment.Query().
		Where(
			targets,
			equipment.SlotEQ(slot),
			equipment.IsEquippedEQ(true),
			equipment.IDNEQ(item.ID),
		).
		All(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to list slot occupants: %w", err)
	}
	if item.IsTwoHanded && slot == "main_hand" {
		offItems, err := tx.Equipment.Query().
			Where(equippedSlotQuery(pc.ID, "off_hand")...).
			All(ctx)
		if err != nil {
			return nil, fmt.Errorf("failed to list off-hand occupants: %w", err)
		}
		idle = append(idle, offItems...)
	}

	autoUnequipped := make([]int, 0, len(idle))
	for _, occupant := range idle {
		n, err := tx.Equipment.Update().
			Where(
				equipment.IDEQ(occupant.ID),
				equipment.OwnerIdEQ(pc.ID),
				equipment.IsEquippedEQ(true),
			).
			SetIsEquipped(false).
			Save(ctx)
		if err != nil {
			return nil, fmt.Errorf("failed to unequip %s: %w", occupant.Name, err)
		}
		if n > 0 {
			autoUnequipped = append(autoUnequipped, occupant.ID)
			messages = append(messages, "Unequipped "+occupant.Name+" from "+occupant.Slot)
		}
	}

	// Equip the new item, persisting the template-derived slot so the
	// instance row stays consistent with its template (ADR-0005). The
	// predicate re-checks ownership so a concurrent giveaway/delete aborts
	// the whole swap.
	affected, err = tx.Equipment.Update().
		Where(equipment.IDEQ(item.ID), equipment.OwnerIdEQ(pc.ID)).
		SetSlot(slot).
		SetIsEquipped(true).
		Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to equip item: %w", err)
	}
	if affected == 0 {
		return nil, ErrEquipFailed
	}

	message := fmt.Sprintf("Equipped %s in %s", item.Name, slot)
	return &EquipResult{
		Message:        message,
		Messages:       messages,
		ItemID:         item.ID,
		Slot:           slot,
		AutoUnequipped: autoUnequipped,
	}, nil
}

// Unequip removes an item from its slot. Always allowed: any owned, equipped
// item can be unequipped, with no slot or gating restrictions (ADR-0005).
// "Unequip always allowed" refers to slot semantics; ownership and
// authentication are still enforced.
func (s *equipmentEquipService) Unequip(ctx context.Context, input EquipInput) (*EquipResult, error) {
	var result *EquipResult
	err := s.tx.WithTx(ctx, func(tx *db.Tx) error {
		r, err := unequipInTx(ctx, tx, input)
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

func unequipInTx(ctx context.Context, tx *db.Tx, input EquipInput) (*EquipResult, error) {
	_, item, err := loadEquipOwnership(ctx, tx, input)
	if err != nil {
		return nil, err
	}

	if !item.IsEquipped {
		return nil, fmt.Errorf("%w: %s", ErrEquipNotEquipped, item.Name)
	}

	affected, err := tx.Equipment.Update().
		Where(
			equipment.IDEQ(item.ID),
			equipment.OwnerIdEQ(input.CharacterID),
			equipment.IsEquippedEQ(true),
		).
		SetIsEquipped(false).
		Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to unequip item: %w", err)
	}
	if affected == 0 {
		return nil, ErrEquipFailed
	}

	return &EquipResult{
		Message: fmt.Sprintf("Unequipped %s from %s", item.Name, item.Slot),
		ItemID:  item.ID,
		Slot:    item.Slot,
	}, nil
}

// loadEquipOwnership validates that the character exists, is a player
// character belonging to the authenticated user, and that the equipment item
// exists and is owned by the character. Character-identity failures map to
// 404 (prevents character probing, same as the buy endpoint); item ownership
// failures map to 403.
func loadEquipOwnership(ctx context.Context, tx *db.Tx, input EquipInput) (*db.Character, *db.Equipment, error) {
	item, err := tx.Equipment.Get(ctx, input.ItemID)
	if db.IsNotFound(err) {
		return nil, nil, ErrEquipItemNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("failed to load equipment: %w", err)
	}

	pc, err := tx.Character.Get(ctx, input.CharacterID)
	if db.IsNotFound(err) {
		return nil, nil, ErrEquipCharNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("failed to load character: %w", err)
	}
	if pc.IsNPC {
		return nil, nil, ErrEquipCharNotOwner
	}
	owner, err := pc.QueryUser().Only(ctx)
	if db.IsNotFound(err) {
		return nil, nil, ErrEquipCharNotOwner
	}
	if err != nil {
		return nil, nil, fmt.Errorf("failed to load character owner: %w", err)
	}
	if owner.ID != input.UserID {
		return nil, nil, ErrEquipCharNotOwner
	}

	if item.OwnerId == nil || *item.OwnerId != pc.ID {
		return nil, nil, ErrEquipNotOwner
	}
	return pc, item, nil
}

// twoHanderInMainHand reports whether the character currently wields a
// two-handed weapon in main_hand.
func twoHanderInMainHand(ctx context.Context, tx *db.Tx, charID int) (bool, error) {
	count, err := tx.Equipment.Query().
		Where(
			equipment.OwnerIdEQ(charID),
			equipment.SlotEQ("main_hand"),
			equipment.IsEquippedEQ(true),
			equipment.IsTwoHandedEQ(true),
		).
		Count(ctx)
	if err != nil {
		return false, fmt.Errorf("failed to check main-hand occupant: %w", err)
	}
	return count > 0, nil
}

// equippedSlotQuery matches equipped items of a character in a slot.
func equippedSlotQuery(charID int, slot string) []predicate.Equipment {
	return []predicate.Equipment{
		equipment.OwnerIdEQ(charID),
		equipment.SlotEQ(slot),
		equipment.IsEquippedEQ(true),
	}
}
