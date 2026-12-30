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

// shopBuyJWTSecret is the JWT secret these tests sign against. The env is
// forced to the same value before signing because other tests in this
// package may have left a different JWT_SECRET behind.
const shopBuyJWTSecret = "test-secret-key-for-integration-tests"

// shopBuyFixture holds the IDs of a self-contained vendor scenario used by
// the shop purchase tests: a room with a vendor NPC, a shop template with
// one item, and player characters in separate accounts.
type shopBuyFixture struct {
	userEmail      string
	userID         int
	playerID       int
	strangerUserID int
	strangerID     int
	vendorRoomID   int
	emptyRoomID    int
	shopID         int
	itemID         int
	templateID     int
	playerToken    string
	strangerToken  string
	price          int
	initialGold    int
	initialStock   int
}

// shopBuyContext is the ent context for the fixture's direct DB helpers.
var shopBuyContext = context.Background()

// setupShopBuyFixture creates the vendor, shop, item, and players directly
// through ent so each test controls its own isolated state.
func setupShopBuyFixture(t *testing.T, client *db.Client, price, gold, stock int) *shopBuyFixture {
	t.Helper()
	ctx := shopBuyContext
	suffix := fmt.Sprintf("buy%d", time.Now().UnixNano())

	// Authenticated account + a second account that must be denied.
	buyer, err := client.User.Create().
		SetEmail("buyer_" + suffix + "@example.com").
		SetPassword("test-password").
		Save(ctx)
	require.NoError(t, err)
	strangerUser, err := client.User.Create().
		SetEmail("other_" + suffix + "@example.com").
		SetPassword("test-password").
		Save(ctx)
	require.NoError(t, err)

	// Room where the vendor stands, plus an empty room for location checks.
	vendorRoom, err := client.Room.Create().
		SetName("Vendor Room " + suffix).
		SetDescription("A room with a vendor.").
		SetWorldID("2").
		SetExits(map[string]int{}).
		Save(ctx)
	require.NoError(t, err)
	emptyRoom, err := client.Room.Create().
		SetName("Empty Room " + suffix).
		SetDescription("No vendors here.").
		SetWorldID("2").
		SetExits(map[string]int{}).
		Save(ctx)
	require.NoError(t, err)

	npcTemplateID := "vendor_test_" + suffix
	player, err := client.Character.Create().
		SetName("Buyer " + suffix).
		SetIsNPC(false).
		SetCurrentRoomId(vendorRoom.ID).
		SetStartingRoomId(vendorRoom.ID).
		SetCurrentWorld("2").
		SetGoldCredits(gold).
		SetUserID(buyer.ID).
		Save(ctx)
	require.NoError(t, err)
	stranger, err := client.Character.Create().
		SetName("Stranger " + suffix).
		SetIsNPC(false).
		SetCurrentRoomId(vendorRoom.ID).
		SetStartingRoomId(vendorRoom.ID).
		SetCurrentWorld("2").
		SetGoldCredits(gold).
		SetUserID(strangerUser.ID).
		Save(ctx)
	require.NoError(t, err)

	// Vendor NPC template row (characters.npc_template_id FKs to it), then
	// the vendor NPC instance standing in vendorRoom.
	npcTemplate, err := client.NPCTemplate.Create().
		SetID(npcTemplateID).
		SetName("Gearmo Del Toro " + suffix).
		SetDescription("A chatty fixer with a rolling pin problem.").
		SetSkills(map[string]int{}).
		SetTradesWith([]string{}).
		SetGreeting("Check the gear, friend.").
		SetWorldID("2").
		Save(ctx)
	require.NoError(t, err)
	_, err = client.Character.Create().
		SetName("Gearmo " + suffix).
		SetIsNPC(true).
		SetIsInstance(true).
		SetInstanceNumber(1).
		SetNpcTemplateID(npcTemplate.ID).
		SetCurrentRoomId(vendorRoom.ID).
		SetStartingRoomId(vendorRoom.ID).
		SetCurrentWorld("2").
		Save(ctx)
	require.NoError(t, err)

	tmpl, err := client.EquipmentTemplate.Create().
		SetSlug("rolling_pin_" + suffix).
		SetName("Rolling Pin").
		SetDescription("Baker's favorite bludgeon.").
		SetSlot("weapon").
		SetWorldID("2").
		SetItemType("weapon").
		SetDamageDiceCount(1).
		SetDamageDiceSides(4).
		SetDamageType("bludgeoning").
		Save(ctx)
	require.NoError(t, err)

	shop, err := client.ShopTemplate.Create().
		SetName("Gear Bazaar " + suffix).
		SetWorldID("2").
		SetNpcTemplateID(npcTemplateID).
		SetIsActive(true).
		SetGoldReserves(500).
		Save(ctx)
	require.NoError(t, err)

	item, err := client.ShopItem.Create().
		SetShopID(shop.ID).
		SetEquipmentTemplateID(tmpl.ID).
		SetCategory("tools").
		SetPrice(price).
		SetQuantity(stock).
		SetMaxStock(stock).
		SetIsEnabled(true).
		Save(ctx)
	require.NoError(t, err)

	playerToken, err := generateTokenWithSecret(uint(buyer.ID), buyer.Email, false, shopBuyJWTSecret)
	require.NoError(t, err)
	strangerToken, err := generateTokenWithSecret(uint(strangerUser.ID), strangerUser.Email, false, shopBuyJWTSecret)
	require.NoError(t, err)
	// Signing secret must match what AuthMiddleware will validate with.
	os.Setenv("JWT_SECRET", shopBuyJWTSecret)

	return &shopBuyFixture{
		userEmail:      buyer.Email,
		userID:         buyer.ID,
		playerID:       player.ID,
		strangerUserID: strangerUser.ID,
		strangerID:     stranger.ID,
		vendorRoomID:   vendorRoom.ID,
		emptyRoomID:    emptyRoom.ID,
		shopID:         shop.ID,
		itemID:         item.ID,
		templateID:     tmpl.ID,
		playerToken:    playerToken,
		strangerToken:  strangerToken,
		price:          price,
		initialGold:    gold,
		initialStock:   stock,
	}
}

// postBuy issues an authenticated purchase request and returns the recorder.
func postBuy(t *testing.T, router http.Handler, token string, shopID, itemID, quantity, charID int) *httptest.ResponseRecorder {
	t.Helper()
	req := buildBuyRequest(t, token, shopID, itemID, quantity, charID)
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)
	return resp
}

// postBuyWithoutCharacterID omits the character_id query param to exercise
// the malformed-request branch of the endpoint.
func postBuyWithoutCharacterID(t *testing.T, router http.Handler, token string, shopID, itemID, quantity int) *httptest.ResponseRecorder {
	t.Helper()
	body, err := json.Marshal(map[string]int{"item_id": itemID, "quantity": quantity})
	require.NoError(t, err)
	req, err := http.NewRequest("POST", fmt.Sprintf("/api/shops/%d/buy", shopID), bytes.NewBuffer(body))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)
	return resp
}

// buildBuyRequest constructs the purchase request (ADR-0004: body
// {item_id, quantity}, buyer addressed by the character_id query param) so
// it can be replayed from concurrent goroutines (one request per attempt).
func buildBuyRequest(t *testing.T, token string, shopID, itemID, quantity, charID int) *http.Request {
	t.Helper()
	body, err := json.Marshal(map[string]int{"item_id": itemID, "quantity": quantity})
	require.NoError(t, err)
	req, err := http.NewRequest("POST", fmt.Sprintf("/api/shops/%d/buy?character_id=%d", shopID, charID), bytes.NewBuffer(body))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	return req
}

type buyResponse struct {
	Success     bool   `json:"success"`
	Message     string `json:"message"`
	Gold        int    `json:"gold"`
	Stock       int    `json:"stock"`
	InstanceIDs []int  `json:"instance_ids"`
	Item        struct {
		ID                  int    `json:"id"`
		Name                string `json:"name"`
		EquipmentTemplateID int    `json:"equipment_template_id"`
		Price               int    `json:"price"`
		Quantity            int    `json:"quantity"`
	} `json:"item"`
}

// mustBuy decodes a successful purchase response.
func mustBuy(t *testing.T, resp *httptest.ResponseRecorder) buyResponse {
	t.Helper()
	require.Equal(t, http.StatusOK, resp.Code, "expected purchase to succeed, got: %s", resp.Body.String())
	var parsed buyResponse
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &parsed))
	return parsed
}

// charGold returns the current gold of a character.
func charGold(t *testing.T, client *db.Client, charID int) int {
	t.Helper()
	char, err := client.Character.Get(shopBuyContext, charID)
	require.NoError(t, err)
	return char.GoldCredits
}

// itemStock returns the current stock of a shop item.
func itemStock(t *testing.T, client *db.Client, itemID int) int {
	t.Helper()
	item, err := client.ShopItem.Get(shopBuyContext, itemID)
	require.NoError(t, err)
	return item.Quantity
}

// ownedEquipmentCount counts equipment instances owned by a character.
func ownedEquipmentCount(t *testing.T, client *db.Client, ownerID int) int {
	t.Helper()
	n, err := client.Equipment.Query().Where(equipment.OwnerIdEQ(ownerID)).Count(shopBuyContext)
	require.NoError(t, err)
	return n
}

// openShopTestDB connects to the shared integration-test postgres or skips
// the test when it is unavailable.
func openShopTestDB(t *testing.T) *db.Client {
	t.Helper()
	client, err := db.Open("postgres", "host=localhost port=5432 user=herbst password=herbst_password dbname=herbst_mud sslmode=disable")
	if err != nil {
		t.Skipf("Skipping test - no database available: %v", err)
	}
	return client
}

// TestBuyShopItemSuccess is part of the Herbst Mud implementation.
func TestBuyShopItemSuccess(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 2, fix.playerID)
	parsed := mustBuy(t, resp)

	// Response carries updated gold, stock, item snapshot, and minted instances.
	assert.True(t, parsed.Success)
	assert.Contains(t, parsed.Message, "Bought Rolling Pin x2 for 30 gold")
	assert.Equal(t, fix.initialGold-2*fix.price, parsed.Gold)
	assert.Equal(t, fix.initialStock-2, parsed.Stock)
	assert.Equal(t, fix.itemID, parsed.Item.ID)
	assert.Equal(t, "Rolling Pin", parsed.Item.Name)
	assert.Equal(t, fix.templateID, parsed.Item.EquipmentTemplateID)
	assert.Equal(t, fix.price, parsed.Item.Price)
	assert.Equal(t, fix.initialStock-2, parsed.Item.Quantity)
	require.Len(t, parsed.InstanceIDs, 2)
	for _, instanceID := range parsed.InstanceIDs {
		assert.Greater(t, instanceID, 0)
	}

	// Database: gold debited, stock decremented, instances created un-equipped.
	assert.Equal(t, fix.initialGold-2*fix.price, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock-2, itemStock(t, client, fix.itemID))
	assert.Equal(t, 2, ownedEquipmentCount(t, client, fix.playerID))

	for _, instanceID := range parsed.InstanceIDs {
		eq, err := client.Equipment.Get(shopBuyContext, instanceID)
		require.NoError(t, err)
		require.NotNil(t, eq.OwnerId)
		assert.Equal(t, fix.playerID, *eq.OwnerId)
		assert.False(t, eq.IsEquipped)
		assert.Equal(t, "Rolling Pin", eq.Name)
		assert.Equal(t, fix.templateID, eq.EquipmentTemplateID)
	}
}

// TestBuyShopItemInsufficientGold is part of the Herbst Mud implementation.
func TestBuyShopItemInsufficientGold(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	// Price 15, gold 20 — the buyer cannot afford two.
	fix := setupShopBuyFixture(t, client, 15, 20, 10)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 2, fix.playerID)

	assert.Equal(t, http.StatusPaymentRequired, resp.Code)
	var errBody map[string]interface{}
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &errBody))
	assert.Contains(t, errBody["error"], "not enough gold")

	// Rollback: stock decrement reverted, gold untouched, no item created.
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
	assert.Equal(t, 0, ownedEquipmentCount(t, client, fix.playerID))
}

// TestBuyShopItemInsufficientStock is part of the Herbst Mud implementation.
func TestBuyShopItemInsufficientStock(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 5000, 3)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 5, fix.playerID)

	assert.Equal(t, http.StatusConflict, resp.Code)
	var errBody map[string]interface{}
	require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &errBody))
	assert.Contains(t, errBody["error"], "not enough stock")

	// Rollback: nothing changed.
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
	assert.Equal(t, 0, ownedEquipmentCount(t, client, fix.playerID))
}

// TestBuyShopItemRollbackOnMissingTemplate is part of the Herbst Mud implementation.
func TestBuyShopItemRollbackOnMissingTemplate(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	// Point the shop item at a template that does not exist. Stock and gold
	// mutate first; the dangling reference then aborts the transaction.
	_, err := client.ShopItem.UpdateOneID(fix.itemID).SetEquipmentTemplateID(99999999).Save(shopBuyContext)
	require.NoError(t, err)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, fix.playerID)

	assert.Equal(t, http.StatusConflict, resp.Code)

	// Full rollback: stock restored, gold restored, no instance created.
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, 0, ownedEquipmentCount(t, client, fix.playerID))
}

// TestBuyShopItemRaceOversellProtection is part of the Herbst Mud implementation.
func TestBuyShopItemRaceOversellProtection(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	const concurrentBuyers = 10
	const stock = 5
	// Gold must cover every would-be buyer: losers lose on stock, not gold.
	fix := setupShopBuyFixture(t, client, 10, stock*concurrentBuyers, stock)

	results := make([]*httptest.ResponseRecorder, concurrentBuyers)
	requests := make([]*http.Request, concurrentBuyers)
	for i := 0; i < concurrentBuyers; i++ {
		requests[i] = buildBuyRequest(t, fix.playerToken, fix.shopID, fix.itemID, 1, fix.playerID)
	}

	wg := sync.WaitGroup{}
	for i := 0; i < concurrentBuyers; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			resp := httptest.NewRecorder()
			router.ServeHTTP(resp, requests[idx])
			results[idx] = resp
		}(i)
	}
	wg.Wait()

	// Exactly the available stock sells; the rest is rejected — never oversold.
	successes := 0
	for _, resp := range results {
		if resp.Code == http.StatusOK {
			successes++
		} else {
			assert.Equal(t, http.StatusConflict, resp.Code)
		}
	}
	assert.Equal(t, stock, successes, "expected exactly the stock to sell, got %d successes in %d attempts", successes, concurrentBuyers)
	assert.Equal(t, 0, itemStock(t, client, fix.itemID))
	assert.Equal(t, fix.initialGold-stock*fix.price, charGold(t, client, fix.playerID))
	assert.Equal(t, stock, ownedEquipmentCount(t, client, fix.playerID))
}

// TestBuyShopItemRequiresAuth is part of the Herbst Mud implementation.
func TestBuyShopItemRequiresAuth(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	resp := postBuy(t, router, "", fix.shopID, fix.itemID, 1, fix.playerID)
	assert.Equal(t, http.StatusUnauthorized, resp.Code)
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
}

// TestBuyShopItemRejectsForeignCharacter is part of the Herbst Mud implementation.
func TestBuyShopItemRejectsForeignCharacter(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	// Authenticated as the buyer while spending stranger's gold.
	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, fix.strangerID)

	assert.Equal(t, http.StatusNotFound, resp.Code)
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.strangerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
	assert.Equal(t, 0, ownedEquipmentCount(t, client, fix.strangerID))
}

// TestBuyShopItemRejectsWrongLocation is part of the Herbst Mud implementation.
func TestBuyShopItemRejectsWrongLocation(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	// Move the player to an empty room: no vendor at their location.
	_, err := client.Character.UpdateOneID(fix.playerID).SetCurrentRoomId(fix.emptyRoomID).Save(shopBuyContext)
	require.NoError(t, err)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, fix.playerID)

	assert.Equal(t, http.StatusConflict, resp.Code)
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
	assert.Equal(t, 0, ownedEquipmentCount(t, client, fix.playerID))
}

// TestBuyShopItemRejectsWrongWorld is part of the Herbst Mud implementation.
func TestBuyShopItemRejectsWrongWorld(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	// Buyer wanders into world "1" while the shop stays in world "2".
	_, err := client.Character.UpdateOneID(fix.playerID).SetCurrentWorld("1").Save(shopBuyContext)
	require.NoError(t, err)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, fix.playerID)

	assert.Equal(t, http.StatusConflict, resp.Code)
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
	assert.Equal(t, 0, ownedEquipmentCount(t, client, fix.playerID))
}

// TestBuyShopItemRejectsClosedShop is part of the Herbst Mud implementation.
func TestBuyShopItemRejectsClosedShop(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	_, err := client.ShopTemplate.UpdateOneID(fix.shopID).SetIsActive(false).Save(shopBuyContext)
	require.NoError(t, err)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, fix.playerID)

	assert.Equal(t, http.StatusConflict, resp.Code)
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
}

// TestBuyShopItemRejectsDisabledItem is part of the Herbst Mud implementation.
func TestBuyShopItemRejectsDisabledItem(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	_, err := client.ShopItem.UpdateOneID(fix.itemID).SetIsEnabled(false).Save(shopBuyContext)
	require.NoError(t, err)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, fix.playerID)

	assert.Equal(t, http.StatusConflict, resp.Code)
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
}

// TestBuyShopItemRejectsNPCBuyer is part of the Herbst Mud implementation.
func TestBuyShopItemRejectsNPCBuyer(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	// The vendor NPC itself must never be a valid buyer.
	_, err := client.Character.UpdateOneID(fix.playerID).SetIsNPC(true).Save(shopBuyContext)
	require.NoError(t, err)

	resp := postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, fix.playerID)

	assert.Equal(t, http.StatusNotFound, resp.Code)
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
}

// TestBuyShopItemValidation is part of the Herbst Mud implementation.
func TestBuyShopItemValidation(t *testing.T) {
	client := openShopTestDB(t)
	router := setupTestRouter(client)
	fix := setupShopBuyFixture(t, client, 15, 200, 10)

	// Quantities outside 1..100 are rejected.
	assert.Equal(t, http.StatusBadRequest, postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 0, fix.playerID).Code)
	assert.Equal(t, http.StatusBadRequest, postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 101, fix.playerID).Code)

	// Missing character_id query param is a malformed request.
	assert.Equal(t, http.StatusBadRequest, postBuyWithoutCharacterID(t, router, fix.playerToken, fix.shopID, fix.itemID, 1).Code)

	// Unknown shop, shop item, or character are 404.
	assert.Equal(t, http.StatusNotFound, postBuy(t, router, fix.playerToken, 0, fix.itemID, 1, fix.playerID).Code)
	assert.Equal(t, http.StatusNotFound, postBuy(t, router, fix.playerToken, fix.shopID, 99999999, 1, fix.playerID).Code)
	assert.Equal(t, http.StatusNotFound, postBuy(t, router, fix.playerToken, fix.shopID, fix.itemID, 1, 99999999).Code)

	// Nothing changed by any of the rejected attempts.
	assert.Equal(t, fix.initialGold, charGold(t, client, fix.playerID))
	assert.Equal(t, fix.initialStock, itemStock(t, client, fix.itemID))
	assert.Equal(t, 0, ownedEquipmentCount(t, client, fix.playerID))
}
