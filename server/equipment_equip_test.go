package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"herbst-server/db"
	"herbst-server/db/equipment"
)

// equipJWTSecret is the JWT secret the equip tests sign against. The env is
// forced to the same value before signing (see shopBuyJWTSecret for the
// same convention in the buy fixture).
const equipJWTSecret = "test-secret-key-for-integration-tests"

// equipContext is the ent context for the fixture's direct DB helpers.
var equipContext = context.Background()

// equipmentFixture holds a self-contained equip scenario: a player with
// owned item instances in known slots, a stranger in a separate account,
// and equipment templates to exercise template-slot derivation.
type equipmentFixture struct {
	userID         int
	playerID       int
	strangerUserID int
	strangerID     int
	roomID         int
	strangerItemID int

	feetTemplateID  int
	chestTemplateID int

	// Player-owned instances.
	bootsAID    int // equipped in "feet"
	bootsBID    int // unequipped in "feet"
	misSlotID   int // instance slot "legs", template slot "feet"
	noSlotID    int // slot "none", no template -> invalid
	twoHanderID int // main_hand two-handed, unequipped
	shieldID    int // off_hand, equipped

	playerToken   string
	strangerToken string
}

// setupEquipmentFixture creates the characters, templates, and item
// instances directly through ent so each test controls its own state.
func setupEquipmentFixture(t *testing.T, client *db.Client) *equipmentFixture {
	t.Helper()
	ctx := equipContext
	suffix := fmt.Sprintf("eq%d", time.Now().UnixNano())

	owner, err := client.User.Create().
		SetEmail("equip_" + suffix + "@example.com").
		SetPassword("test-password").
		Save(ctx)
	require.NoError(t, err)
	strangerUser, err := client.User.Create().
		SetEmail("equip_other_" + suffix + "@example.com").
		SetPassword("test-password").
		Save(ctx)
	require.NoError(t, err)

	room, err := client.Room.Create().
		SetName("Equip Room " + suffix).
		SetDescription("A room for equipping.").
		SetWorldID("2").
		SetExits(map[string]int{}).
		Save(ctx)
	require.NoError(t, err)

	player, err := client.Character.Create().
		SetName("Equipster " + suffix).
		SetIsNPC(false).
		SetCurrentRoomId(room.ID).
		SetStartingRoomId(room.ID).
		SetCurrentWorld("2").
		SetGoldCredits(100).
		SetUserID(owner.ID).
		Save(ctx)
	require.NoError(t, err)
	stranger, err := client.Character.Create().
		SetName("Stranger Equip " + suffix).
		SetIsNPC(false).
		SetCurrentRoomId(room.ID).
		SetStartingRoomId(room.ID).
		SetCurrentWorld("2").
		SetGoldCredits(100).
		SetUserID(strangerUser.ID).
		Save(ctx)
	require.NoError(t, err)

	feetTmpl, err := client.EquipmentTemplate.Create().
		SetSlug("traveler_boots_" + suffix).
		SetName("Traveler Boots").
		SetDescription("Sturdy walking boots.").
		SetSlot("feet").
		SetWorldID("2").
		SetItemType("armor").
		SetWeight(2).
		SetLevel(1).
		Save(ctx)
	require.NoError(t, err)
	chestTmpl, err := client.EquipmentTemplate.Create().
		SetSlug("plain_robe_" + suffix).
		SetName("Plain Robe").
		SetDescription("A plain tunic.").
		SetSlot("chest").
		SetWorldID("2").
		SetItemType("armor").
		SetWeight(1).
		SetLevel(1).
		Save(ctx)
	require.NoError(t, err)

	// Helper to mint an owned instance with the fixture's boilerplate.
	newItem := func(name, slot string, equipped bool, templateID *int, twoHanded bool) *db.Equipment {
		builder := client.Equipment.Create().
			SetName(name).
			SetDescription("Fixture item " + suffix).
			SetSlot(slot).
			SetLevel(1).
			SetWeight(1).
			SetItemType("armor").
			SetColor("gray").
			SetIsImmovable(false).
			SetIsVisible(true).
			SetHealing(0).
			SetEffect("").
			SetArmorRating(0).
			SetArmorType("").
			SetRarity("common").
			SetSkillRequirement("").
			SetSkillRequirementLevel(0).
			SetDamageDiceCount(0).
			SetDamageDiceSides(0).
			SetDamageBonus(0).
			SetDamageType("").
			SetWeaponType("").
			SetIsTwoHanded(twoHanded).
			SetOwnerId(player.ID).
			SetIsEquipped(equipped)
		if templateID != nil {
			builder = builder.SetNillableEquipmentTemplateID(templateID)
		}
		item, err := builder.Save(ctx)
		require.NoError(t, err)
		return item
	}

	tpID := feetTmpl.ID
	bootsA := newItem("Traveler Boots A", "feet", true, &tpID, false)
	bootsB := newItem("Traveler Boots B", "feet", false, &tpID, false)
	misSlotted := newItem("Drift Boots", "legs", false, &tpID, false) // template says feet
	noSlot := newItem("Pocket Pebble", "none", false, nil, false)
	twoHander := newItem("Great Axe", "main_hand", false, nil, true)
	shield := newItem("Wooden Shield", "off_hand", true, nil, false)

	// Stranger-owned item for foreign-item denial tests.
	strangerItem, err := client.Equipment.Create().
		SetName("Stranger's Mitten").
		SetDescription("Not yours.").
		SetSlot("hands").
		SetLevel(1).
		SetWeight(1).
		SetItemType("armor").
		SetIsVisible(true).
		SetOwnerId(stranger.ID).
		SetIsEquipped(true).
		Save(ctx)
	require.NoError(t, err)

	playerToken, err := generateTokenWithSecret(uint(owner.ID), owner.Email, false, equipJWTSecret)
	require.NoError(t, err)
	strangerToken, err := generateTokenWithSecret(uint(strangerUser.ID), strangerUser.Email, false, equipJWTSecret)
	require.NoError(t, err)
	// Signing secret must match what AuthMiddleware will validate with.
	os.Setenv("JWT_SECRET", equipJWTSecret)

	return &equipmentFixture{
		userID:          owner.ID,
		playerID:        player.ID,
		strangerUserID:  strangerUser.ID,
		strangerID:      stranger.ID,
		roomID:          room.ID,
		strangerItemID:  strangerItem.ID,
		feetTemplateID:  feetTmpl.ID,
		chestTemplateID: chestTmpl.ID,
		bootsAID:        bootsA.ID,
		bootsBID:        bootsB.ID,
		misSlotID:       misSlotted.ID,
		noSlotID:        noSlot.ID,
		twoHanderID:     twoHander.ID,
		shieldID:        shield.ID,
		playerToken:     playerToken,
		strangerToken:   strangerToken,
	}
}

// buildEquipRequest constructs an equip/unequip request (ADR-0005: the
// player is addressed by the character_id query param; no body) so it can be
// replayed from concurrent goroutines (one request per attempt).
func buildEquipRequest(t *testing.T, token, method, path string) *http.Request {
	t.Helper()
	req, err := http.NewRequest(method, path, bytes.NewBuffer(nil))
	require.NoError(t, err)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return req
}

// doEquip issues an equipment action request and returns the recorder.
func doEquip(t *testing.T, router http.Handler, token, method, path string) *httptest.ResponseRecorder {
	t.Helper()
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, buildEquipRequest(t, token, method, path))
	return resp
}

type equipResponse struct {
	Success        bool     `json:"success"`
	Message        string   `json:"message"`
	Messages       []string `json:"messages"`
	ItemID         int      `json:"item_id"`
	Slot           string   `json:"slot"`
	AutoUnequipped []int    `json:"auto_unequipped"`
}

// equipByToken builds the authed equip URL for a fixture item.
func equipPath(itemID, charID int) string {
	return fmt.Sprintf("/api/equipment/%d/equip?character_id=%d", itemID, charID)
}

func unequipPath(itemID, charID int) string {
	return fmt.Sprintf("/api/equipment/%d/unequip?character_id=%d", itemID, charID)
}

// eqItem returns the equipment row for an ID.
func eqItem(t *testing.T, client *db.Client, id int) *db.Equipment {
	t.Helper()
	item, err := client.Equipment.Get(equipContext, id)
	require.NoError(t, err)
	return item
}

// countEquippedInSlot counts a character's equipped items in one slot.
func countEquippedInSlot(t *testing.T, client *db.Client, ownerID int, slot string) int {
	t.Helper()
	n, err := client.Equipment.Query().
		Where(
			equipment.OwnerIdEQ(ownerID),
			equipment.SlotEQ(slot),
			equipment.IsEquippedEQ(true),
		).
		Count(equipContext)
	require.NoError(t, err)
	return n
}

// TestEquipRequiresAuth is part of the Herbst Mud implementation.
func TestEquipRequiresAuth(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	respEquip := doEquip(t, router, "", http.MethodPut, equipPath(fix.bootsBID, fix.playerID))
	respUnequip := doEquip(t, router, "", http.MethodPut, unequipPath(fix.bootsAID, fix.playerID))

	assert.Equal(t, http.StatusUnauthorized, respEquip.Code)
	assert.Equal(t, http.StatusUnauthorized, respUnequip.Code)

	// Untouched: bootsB still unequipped, bootsA still equipped.
	assert.False(t, eqItem(t, client, fix.bootsBID).IsEquipped)
	assert.True(t, eqItem(t, client, fix.bootsAID).IsEquipped)
}

// TestEquipRejectsForeignItem is part of the Herbst Mud implementation.
func TestEquipRejectsForeignItem(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	resp := doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.strangerItemID, fix.playerID))
	assert.Equal(t, http.StatusForbidden, resp.Code)
	var errBody map[string]interface{}
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &errBody))
	assert.Contains(t, errBody["error"], "do not own")

	// Foreign item untouched.
	assert.True(t, eqItem(t, client, fix.strangerItemID).IsEquipped)
}

// TestEquipRejectsForeignCharacter is part of the Herbst Mud implementation.
func TestEquipRejectsForeignCharacter(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	// The player's token claiming the stranger's character is a 404 so
	// character IDs cannot be probed (TASK-002 convention).
	resp := doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.bootsBID, fix.strangerID))
	assert.Equal(t, http.StatusNotFound, resp.Code)

	// Missing character and missing item are 404 as well.
	resp = doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.bootsBID, 999999))
	assert.Equal(t, http.StatusNotFound, resp.Code)
	resp = doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(999999, fix.playerID))
	assert.Equal(t, http.StatusNotFound, resp.Code)
}

// TestEquipSwapsSlotOccupant is part of the Herbst Mud implementation.
func TestEquipSwapsSlotOccupant(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	resp := doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.bootsBID, fix.playerID))
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	var parsed equipResponse
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &parsed))

	assert.True(t, parsed.Success)
	assert.Equal(t, fix.bootsBID, parsed.ItemID)
	assert.Equal(t, "feet", parsed.Slot)
	assert.Contains(t, parsed.Messages, "Unequipped Traveler Boots A from feet")

	// New item equipped, old occupant unequipped, exactly one per slot.
	assert.True(t, eqItem(t, client, fix.bootsBID).IsEquipped)
	assert.False(t, eqItem(t, client, fix.bootsAID).IsEquipped)
	assert.Equal(t, 1, countEquippedInSlot(t, client, fix.playerID, "feet"))
}

// TestEquipSlotFromTemplate is part of the Herbst Mud implementation.
func TestEquipSlotFromTemplate(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	// The instance carries slot "legs" but its template says "feet";
	// ADR-0005 makes the template the source of truth for the slot.
	resp := doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.misSlotID, fix.playerID))
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	var parsed equipResponse
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &parsed))

	assert.Equal(t, "feet", parsed.Slot)
	// The slot swap also evicted bootsA (the current "feet" occupant).
	assert.Contains(t, parsed.Messages, "Unequipped Traveler Boots A from feet")
	assert.Equal(t, 1, countEquippedInSlot(t, client, fix.playerID, "feet"))
}

// TestEquipTwoHandedSwap is part of the Herbst Mud implementation.
func TestEquipTwoHandedSwap(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	// Equipping a two-hander auto-unequips the off-hand occupant.
	resp := doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.twoHanderID, fix.playerID))
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	var parsed equipResponse
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &parsed))
	assert.Contains(t, parsed.Messages, "Unequipped Wooden Shield from off_hand")
	assert.False(t, eqItem(t, client, fix.shieldID).IsEquipped)
	assert.True(t, eqItem(t, client, fix.twoHanderID).IsEquipped)

	// Equipping with a two-hander in main_hand: unequip is always allowed,
	// but equipping into off_hand is blocked.
	respShield := doEquip(t, router, fix.playerToken, http.MethodPut, unequipPath(fix.shieldID, fix.playerID))
	assert.Equal(t, http.StatusBadRequest, respShield.Code) // already unequipped

	respBlock := doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.shieldID, fix.playerID))
	assert.Equal(t, http.StatusConflict, respBlock.Code)
	// The blocked equip must not leave the shield equipped.
	assert.False(t, eqItem(t, client, fix.shieldID).IsEquipped)
	assert.True(t, eqItem(t, client, fix.twoHanderID).IsEquipped)
}

// TestUnEquipEquippedItem is part of the Herbst Mud implementation.
func TestUnEquipEquippedItem(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	resp := doEquip(t, router, fix.playerToken, http.MethodPut, unequipPath(fix.bootsAID, fix.playerID))
	require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	var parsed equipResponse
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &parsed))
	assert.Equal(t, fix.bootsAID, parsed.ItemID)
	assert.Equal(t, "feet", parsed.Slot)
	assert.False(t, eqItem(t, client, fix.bootsAID).IsEquipped)

	// Unequipping an unequipped item is a 400.
	respAgain := doEquip(t, router, fix.playerToken, http.MethodPut, unequipPath(fix.bootsAID, fix.playerID))
	assert.Equal(t, http.StatusBadRequest, respAgain.Code)
}

// TestUnEquipRejectsForeignItem is part of the Herbst Mud implementation.
func TestUnEquipRejectsForeignItem(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	resp := doEquip(t, router, fix.strangerToken, http.MethodPut, unequipPath(fix.bootsAID, fix.strangerID))
	assert.Equal(t, http.StatusForbidden, resp.Code)
	assert.True(t, eqItem(t, client, fix.bootsAID).IsEquipped)
}

// TestEquipInvalidSlot is part of the Herbst Mud implementation.
func TestEquipInvalidSlot(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	resp := doEquip(t, router, fix.playerToken, http.MethodPut, equipPath(fix.noSlotID, fix.playerID))
	assert.Equal(t, http.StatusBadRequest, resp.Code)
	var errBody map[string]interface{}
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &errBody))
	assert.Contains(t, errBody["error"], "invalid equipment slot")
}

// TestEquipMalformedRequest is part of the Herbst Mud implementation.
func TestEquipMalformedRequest(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	// Missing character_id query param.
	resp := doEquip(t, router, fix.playerToken, http.MethodPut, fmt.Sprintf("/api/equipment/%d/equip", fix.bootsBID))
	assert.Equal(t, http.StatusBadRequest, resp.Code)

	// Non-numeric equipment ID.
	resp = doEquip(t, router, fix.playerToken, http.MethodPut, "/api/equipment/notanid/equip?character_id=1")
	assert.Equal(t, http.StatusBadRequest, resp.Code)
}

// TestEquipConcurrentSlotSwap is part of the Herbst Mud implementation.
func TestEquipConcurrentSlotSwap(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupEquipmentFixture(t, client)

	// Five unequipped chest items race into the empty chest slot; the
	// atomic swap must leave exactly one equipped, whatever interleaving
	// the requests take. (Validates the per-character row-lock pattern.)
	ctx := equipContext
	chestIDs := make([]int, 0, 5)
	for i := 0; i < 5; i++ {
		item, err := client.Equipment.Create().
			SetName(fmt.Sprintf("Robe %d", i)).
			SetDescription("Race robe.").
			SetSlot("chest").
			SetLevel(1).
			SetWeight(1).
			SetItemType("armor").
			SetIsVisible(true).
			SetOwnerId(fix.playerID).
			SetIsEquipped(false).
			Save(ctx)
		require.NoError(t, err)
		chestIDs = append(chestIDs, item.ID)
	}

	const workers = 5
	responses := make([]*httptest.ResponseRecorder, workers)
	var wg sync.WaitGroup
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			req := buildEquipRequest(t, fix.playerToken, http.MethodPut, equipPath(chestIDs[i], fix.playerID))
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			responses[i] = rec
		}(i)
	}
	wg.Wait()

	for _, rec := range responses {
		require.NotNil(t, rec, "every worker must record a response")
		assert.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	}
	assert.Equal(t, 1, countEquippedInSlot(t, client, fix.playerID, "chest"))
}
