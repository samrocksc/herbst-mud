package routes

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/websocket"
	"herbst-server/db"
	"herbst-server/db/character"
	"herbst-server/db/characterfaction"
	"herbst-server/db/characterskill"
	"herbst-server/db/faction"
	"herbst-server/db/skill"
	"herbst-server/dblog"
	"herbst-server/events"
	"herbst-server/middleware"
	"herbst-server/repository"
	"herbst-server/service"
)

// ─── Message protocol ─────────────────────────────────────────────────────────

// ClientMessage is parsed from the WebSocket client.
type ClientMessage struct {
	Type    string          `json:"type"`    // "command" | "heartbeat" | "subscribe"
	Payload string          `json:"payload"` // raw command text when type="command"
	Data    json.RawMessage `json:"data,omitempty"`
}

// ServerMessage is sent to the WebSocket client.
type ServerMessage struct {
	Type      string      `json:"type"`
	Kind      string      `json:"kind,omitempty"`
	Tone      string      `json:"tone,omitempty"`
	Room      int         `json:"room,omitempty"`
	Text      string      `json:"text"`
	Channel   string      `json:"channel,omitempty"`
	From      string      `json:"from,omitempty"`
	Data      interface{} `json:"data,omitempty"`
	Timestamp int64       `json:"timestamp"`
}

// WebSocket message kinds sent by the server over the /ws connection.
const (
	MsgRefusal     = "refusal"
	MsgOutput      = "output"
	MsgSystem      = "system"
	MsgError       = "error"
	MsgPing        = "ping"
	MsgScreen      = "screen"
	MsgVitals      = "vitals"
	MsgNotify      = "notification" // Notification events (quest completed, etc.)
	MsgPlayerState = "player_state" // Header-synced gold/XP/vitals (TASK-008)
	MsgChat        = "chat"        // Player comms frame (ADR-0012)
)

// VitalsPayload represents character vitality stats
type VitalsPayload struct {
	HP         int `json:"hp"`
	MaxHP      int `json:"max_hp"`
	Stamina    int `json:"stamina"`
	MaxStamina int `json:"max_stamina"`
	Mana       int `json:"mana"`
	MaxMana    int `json:"max_mana"`
}

// PlayerStatePayload carries the player-facing scalars (gold/XP/level plus
// vitals) pushed to the client whenever server-side changes affect the
// header. TASK-008: fixes "kill shows gold but header stays 0" by mirroring
// the tryShop ws payload pattern.
type PlayerStatePayload struct {
	Gold       int `json:"gold"`
	XP         int `json:"xp"`
	Level      int `json:"level"`
	HP         int `json:"hp"`
	MaxHP      int `json:"max_hp"`
	Stamina    int `json:"stamina"`
	MaxStamina int `json:"max_stamina"`
	Mana       int `json:"mana"`
	MaxMana    int `json:"max_mana"`
}

// ─── Screen payload types ──────────────────────────────────────────────────────

// CharInfo represents a visible character in a room.
type CharInfo struct {
	Name          string `json:"name"`
	Type          string `json:"type"` // "npc" | "player"
	ID            int    `json:"id"`
	Hostile       bool   `json:"hostile"`
	NpcTemplateID string `json:"npc_template_id,omitempty"`
}

// ItemInfo represents a visible item in a room.
type ItemInfo struct {
	ID         int    `json:"id"`
	Name       string `json:"name"`
	Takeable   bool   `json:"takeable"`
	Examinable bool   `json:"examinable"`
}

// RoomExit represents an exit from the room.
type RoomExit struct {
	Direction string `json:"direction"`
	Target    int    `json:"target"`
	Label     string `json:"label"`
}

// RoomScreenPayload is the structured room data sent to the client.
type RoomScreenPayload struct {
	ViewType    string     `json:"view_type"`
	ID          int        `json:"id"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	Exits       []RoomExit `json:"exits"`
	Characters  []CharInfo `json:"characters"`
	Items       []ItemInfo `json:"items"`
}

var (
	upgrader = websocket.Upgrader{
		CheckOrigin:     func(r *http.Request) bool { return true }, // CORS handled by Gin
		ReadBufferSize:  1024,
		WriteBufferSize: 1024,
	}

	connMu sync.RWMutex
	// connections maps user_id → active websocket connection
	connections = make(map[uint]*WSConn)
)

// WSConn wraps an active WebSocket with metadata. CurrentRoom mirrors the
// character's room for the chat topic registry (ADR-0012) and is maintained
// by chatRoomMove.
type WSConn struct {
	Conn        *websocket.Conn
	UserID      uint
	CharacterID int
	World       string
	CurrentRoom int
	Send        chan ServerMessage
	done        chan struct{}
}

// ─── Helper functions ─────────────────────────────────────────────────────────

func sendScreen(wsc *WSConn, payload RoomScreenPayload) {
	wsc.send(ServerMessage{
		Type:      MsgScreen,
		Text:      payload.Title,
		Data:      payload,
		Timestamp: time.Now().UnixMilli(),
	})
}

func sendVitals(wsc *WSConn, payload VitalsPayload) {
	wsc.send(ServerMessage{
		Type:      MsgVitals,
		Text:      "vitals",
		Data:      payload,
		Timestamp: time.Now().UnixMilli(),
	})
}

func sendPlayerState(wsc *WSConn, payload PlayerStatePayload) {
	wsc.send(ServerMessage{
		Type:      MsgPlayerState,
		Text:      "player_state",
		Data:      payload,
		Timestamp: time.Now().UnixMilli(),
	})
}

// playerStateFrom builds the player_state payload for a character row.
// TASK-008.
func playerStateFrom(ch *db.Character) PlayerStatePayload {
	return PlayerStatePayload{
		Gold:       ch.GoldCredits,
		XP:         ch.Xp,
		Level:      ch.Level,
		HP:         ch.Hitpoints,
		MaxHP:      ch.MaxHitpoints,
		Stamina:    ch.Stamina,
		MaxStamina: ch.MaxStamina,
		Mana:       ch.Mana,
		MaxMana:    ch.MaxMana,
	}
}

// SendPlayerStateToCharacter pushes the latest gold/XP/vitals for a character
// to its active WebSocket connection (TASK-008; same pattern as tryShop).
// No-op when the character is not connected.
func SendPlayerStateToCharacter(repos *repository.Container, characterID int) {
	ch, err := repos.Character.Get(context.Background(), characterID)
	if err != nil {
		dblog.Error("player_state: failed to get character", err, slog.Int("character_id", characterID))
		return
	}
	connMu.RLock()
	defer connMu.RUnlock()
	for _, wsc := range connections {
		if wsc.CharacterID == characterID {
			sendPlayerState(wsc, playerStateFrom(ch))
			return
		}
	}
}

// sendNotification sends a notification message to the WebSocket client
func sendNotification(wsc *WSConn, text string) {
	wsc.send(ServerMessage{
		Type:      MsgNotify,
		Text:      text,
		Timestamp: time.Now().UnixMilli(),
	})
}

// connectedCharacterIDs returns a set of character IDs that currently have
// an active WebSocket connection. NPCs are not included — they're always
// visible.
func connectedCharacterIDs() map[int]bool {
	connMu.RLock()
	defer connMu.RUnlock()
	m := make(map[int]bool, len(connections))
	for _, wsc := range connections {
		if wsc.CharacterID != 0 {
			m[wsc.CharacterID] = true
		}
	}
	return m
}

// isCharacterConnected checks whether a player character's user currently
// has an active WebSocket connection. NPCs are always considered "connected"
// since they're server-side entities.
func isCharacterConnected(ch *db.Character, connected map[int]bool) bool {
	if ch.IsNPC {
		return true
	}
	return connected[ch.ID]
}

func buildRoomScreen(ctx context.Context, roomID int, worldID string, repos *repository.Container) (RoomScreenPayload, error) {
	rm, err := repos.Room.Get(ctx, roomID)
	if err != nil {
		return RoomScreenPayload{}, err
	}

	// Build exits from room.Exits map (direction -> targetID)
	var exits []RoomExit
	for dir, targetID := range rm.Exits {
		label := fmt.Sprintf("Exit %s", dir)
		// Try to get the target room name for a nicer label
		if tgt, err := repos.Room.Get(ctx, targetID); err == nil {
			label = tgt.Name
		}
		exits = append(exits, RoomExit{
			Direction: dir,
			Target:    targetID,
			Label:     label,
		})
	}

	// Characters in room (NPCs + other players).
	// Only show player characters that are currently connected via WebSocket.
	// Offline PCs linger in the DB with their last current_room_id — they must
	// not appear in the room list. This was a regression; the fix was lost
	// during the ws_routes refactor.
	connected := connectedCharacterIDs()
	var chars []CharInfo
	rmChars, err := repos.Character.ListByRoom(ctx, roomID)
	if err != nil {
		dblog.Error("buildRoomScreen: failed to list characters", err, slog.Int("room_id", roomID))
	} else {
		for _, ch := range rmChars {
			if !isCharacterConnected(ch, connected) {
				continue
			}
			chType := "player"
			if ch.IsNPC {
				chType = "npc"
			}
			hostile := chType == "npc" // default
			if chType == "npc" && ch.NpcTemplateID != "" {
				tmpl, tmplErr := repos.NPCTemplate.Get(ctx, ch.NpcTemplateID)
				if tmplErr == nil && (tmpl.Disposition == "friendly" || tmpl.Disposition == "shopkeeper") {
					hostile = false
				}
			}
			chars = append(chars, CharInfo{
				Name:          ch.Name,
				Type:          chType,
				ID:            ch.ID,
				Hostile:       hostile,
				NpcTemplateID: ch.NpcTemplateID,
			})
		}
	}

	// Equipment in room
	var items []ItemInfo = []ItemInfo{}
	rmItems, err := repos.Equipment.ListByRoom(ctx, roomID)
	if err != nil {
		dblog.Error("buildRoomScreen: failed to list equipment", err, slog.Int("room_id", roomID))
	} else {
		for _, it := range rmItems {
			items = append(items, ItemInfo{
				ID:         it.ID,
				Name:       it.Name,
				Takeable:   !it.IsImmovable,
				Examinable: it.IsVisible,
			})
		}
	}

	return RoomScreenPayload{
		ViewType:    "room",
		ID:          roomID,
		Title:       rm.Name,
		Description: rm.Description,
		Exits:       exits,
		Characters:  chars,
		Items:       items,
	}, nil
}

// ─── Handler ──────────────────────────────────────────────────────────────────

// RegisterWSRoutes registers the WebSocket upgrade endpoint.
func RegisterWSRoutes(router *gin.Engine, repos *repository.Container, client *db.Client) {
	// TASK-008: kill XP is awarded asynchronously by the defeat event
	// subscriber; this hook pushes fresh player state to the connected
	// player right after that award so the header (GOLD/XP/vitals) syncs.
	events.XPChangedHook = func(characterID, _, _ int) {
		SendPlayerStateToCharacter(repos, characterID)
	}
	// ADR-0012: the chat delivery subscriber resolves chat topics into
	// live connections via the listener registry below.
	registerChatDeliverySubscribers(events.Default(), repos)
	router.GET("/ws", wsHandler(repos, client))
}

func wsHandler(repos *repository.Container, client *db.Client) gin.HandlerFunc {
	return func(c *gin.Context) {
		// JWT from query param (WebSocket constructor can't set headers)
		token := c.Query("token")
		if token == "" {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "token query param required"})
			return
		}

		userID, _, err := middleware.ValidateToken(token)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid token"})
			return
		}

		// Character selection is required to enter the game world
		charIDStr := c.Query("character_id")
		if charIDStr == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "character_id query param required"})
			return
		}
		charID, err := strconv.Atoi(charIDStr)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "invalid character_id"})
			return
		}

		// Verify character ownership via ListByUser (safer than ent edge methods)
		userChars, err := repos.Character.ListByUser(c.Request.Context(), int(userID))
		if err != nil {
			dblog.Error("Failed to load user characters for WS", err, slog.String("service", "ws"), slog.Int("user_id", int(userID)))
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load characters"})
			return
		}
		found := false
		for _, uc := range userChars {
			if uc.ID == charID {
				found = true
				break
			}
		}
		if !found {
			c.JSON(http.StatusForbidden, gin.H{"error": "character does not belong to user"})
			return
		}

		char := userChars[0] // We need the actual char object for Name/CurrentWorld
		for _, uc := range userChars {
			if uc.ID == charID {
				char = uc
				break
			}
		}

		// Upgrade to WebSocket
		ws, err := upgrader.Upgrade(c.Writer, c.Request, nil)
		if err != nil {
			dblog.Error("ws upgrade failed", err)
			return
		}
		defer ws.Close()

		wsc := &WSConn{
			Conn:        ws,
			UserID:      userID,
			CharacterID: charID,
			World:       char.CurrentWorld,
			CurrentRoom: char.CurrentRoomId,
			Send:        make(chan ServerMessage, 64),
			done:        make(chan struct{}),
		}

		// Register connection — replace old entry but don't kill it (let it die naturally)
		// Killing it creates a reconnect storm: each new connect → old close → reconnect → loop
		connMu.Lock()
		connections[userID] = wsc
		connMu.Unlock()

		// ADR-0012: subscribe the character to its DM and room chat topics
		// next to the connections entry; both clean up together below.
		chatRegister(wsc)

		// Cleanup on exit
		defer func() {
			chatUnregister(wsc)
			connMu.Lock()
			if connections[userID] == wsc {
				delete(connections, userID)
			}
			connMu.Unlock()
			close(wsc.done)
		}()

		// Welcome + room info
		wsc.send(ServerMessage{
			Type:      MsgSystem,
			Text:      fmt.Sprintf("Welcome, %s! You are in world \"%s\".", char.Name, char.CurrentWorld),
			Timestamp: time.Now().UnixMilli(),
		})

		// Send structured room screen
		roomScreen, err := buildRoomScreen(c.Request.Context(), char.CurrentRoomId, char.CurrentWorld, repos)
		if err == nil {
			sendScreen(wsc, roomScreen)
		} else {
			slog.Warn("failed to load room screen", "error", err, slog.String("service", "ws"))
			wsc.send(ServerMessage{
				Type:      MsgSystem,
				Text:      fmt.Sprintf("\nRoom %d\n(Unable to load room details)", char.CurrentRoomId),
				Timestamp: time.Now().UnixMilli(),
			})
		}

		// TASK-008: push current gold/XP/vitals up front so the client
		// header never starts desynced from the DB.
		SendPlayerStateToCharacter(repos, charID)

		// ADR-0012: flush the offline tell queue on login.
		deliverQueuedTellsOnConnect(c.Request.Context(), wsc, newWSChatService(repos))

		// Start goroutines
		go wsc.writePump()
		wsc.readPump(repos, client)
	}
}

// ─── Read pump ────────────────────────────────────────────────────────────────

func (wsc *WSConn) readPump(repos *repository.Container, client *db.Client) {
	wsc.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	wsc.Conn.SetPongHandler(func(string) error {
		wsc.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	for {
		_, msgBytes, err := wsc.Conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				slog.Warn("ws read error", "user", wsc.UserID, "error", err, slog.String("service", "ws"))
			}
			return
		}

		var msg ClientMessage
		if err := json.Unmarshal(msgBytes, &msg); err != nil {
			wsc.send(ServerMessage{Type: MsgError, Text: "Invalid JSON", Timestamp: time.Now().UnixMilli()})
			continue
		}

		switch msg.Type {
		case "heartbeat":
			wsc.send(ServerMessage{Type: MsgPing, Text: "pong", Timestamp: time.Now().UnixMilli()})

		case "command":
			response := handleChatCommand(msg.Payload, wsc, repos, client)
			// Empty responses (dialog opener, chat verbs whose only echo
			// arrives as a type:"chat" frame) produce no output frame.
			if response != "" {
				wsc.send(ServerMessage{Type: MsgOutput, Text: response, Timestamp: time.Now().UnixMilli()})
			}

		default:
			wsc.send(ServerMessage{Type: MsgError, Text: fmt.Sprintf("Unknown message type: %s", msg.Type), Timestamp: time.Now().UnixMilli()})
		}
	}
}

// ─── Write pump ───────────────────────────────────────────────────────────────

func (wsc *WSConn) writePump() {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case msg, ok := <-wsc.Send:
			if !ok {
				wsc.Conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			wsc.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := wsc.Conn.WriteJSON(msg); err != nil {
				return
			}

		case <-ticker.C:
			wsc.Conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := wsc.Conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}

		case <-wsc.done:
			return
		}
	}
}

func (wsc *WSConn) send(msg ServerMessage) {
	select {
	case wsc.Send <- msg:
	case <-wsc.done:
	}
}

// GetConnections returns a copy of the current connections map
func GetConnections() map[uint]*WSConn {
	connMu.RLock()
	defer connMu.RUnlock()

	// Create a copy to avoid race conditions
	connectionsCopy := make(map[uint]*WSConn)
	for k, v := range connections {
		connectionsCopy[k] = v
	}
	return connectionsCopy
}

// SendVitalsToCharacter sends vitals update to a specific character if connected
func SendVitalsToCharacter(characterID int, payload VitalsPayload) {
	connMu.RLock()
	defer connMu.RUnlock()

	// Find connection for this character
	for _, wsc := range connections {
		if wsc.CharacterID == characterID {
			sendVitals(wsc, payload)
			return
		}
	}
}

// ─── Examine helpers ─────────────────────────────────────────────────────────

// getExamineLevel calculates the player's examine skill level from the tech skill
func getExamineLevel(ctx context.Context, client *db.Client, charID int) int {
	// Query the character's tech skill level from character_skills join table
	cs, err := client.CharacterSkill.Query().
		Where(
			characterskill.HasCharacterWith(character.IDEQ(charID)),
			characterskill.HasSkillWith(skill.NameEQ("tech")),
		).
		Only(ctx)
	if err != nil || cs == nil {
		return 0
	}
	techLevel := cs.Level
	switch {
	case techLevel >= 91:
		return 75
	case techLevel >= 76:
		return 50
	case techLevel >= 51:
		return 25
	case techLevel >= 26:
		return 10
	default:
		return 0
	}
}

// examineItem finds an item in the room by name
func examineItem(ctx context.Context, roomID int, targetName string, repos *repository.Container) (*db.Equipment, string) {
	rmItems, err := repos.Equipment.ListByRoom(ctx, roomID)
	if err != nil {
		return nil, fmt.Sprintf("Error examining %s: could not load room items.", targetName)
	}
	for _, item := range rmItems {
		if strings.Contains(strings.ToLower(item.Name), strings.ToLower(targetName)) {
			return item, ""
		}
	}
	return nil, ""
}

// examineNPC finds an NPC in the room by name
func examineNPC(ctx context.Context, roomID int, targetName string, repos *repository.Container) (*db.Character, string) {
	roomChars, err := repos.Character.ListByRoom(ctx, roomID)
	if err != nil {
		return nil, fmt.Sprintf("Error examining %s: could not load room characters.", targetName)
	}
	for _, ch := range roomChars {
		if ch.IsNPC && strings.Contains(strings.ToLower(ch.Name), strings.ToLower(targetName)) {
			return ch, ""
		}
	}
	return nil, ""
}

// fireExamineTriggers fires examine triggers for the target and returns combined description
func fireExamineTriggers(ctx context.Context, targetName string, examineLevel int, targetID int, roomID int, repos *repository.Container) (string, error) {
	var results []string

	// Get examine triggers for the room
	var triggers []*db.Trigger
	var err error
	if roomID > 0 {
		triggers, err = repos.Trigger.ListByRoom(ctx, roomID)
		if err != nil {
			return "", err
		}
	}

	// Filter and fire triggers where examine_weight <= player level
	for _, t := range triggers {
		if t.TriggerType == "examine" && t.Enabled && t.ExamineWeight <= examineLevel {
			if t.TargetType == "dialog_node" {
				results = append(results, fmt.Sprintf("Dialog node: %d", t.TargetID))
			} else if t.TargetType == "effect" {
				results = append(results, fmt.Sprintf("Effect: %d", t.TargetID))
			} else if t.TargetType == "recipe" {
				results = append(results, fmt.Sprintf("Recipe: %d", t.TargetID))
			}
		}
	}

	if len(results) > 0 {
		return strings.Join(results, " "), nil
	}
	return "", nil
}

// ─── take ────────────────────────────────────────────────────────────────────

func tryTake(targetName string, wsc *WSConn, repos *repository.Container) string {
	ctx := context.Background()
	char, err := repos.Character.Get(ctx, wsc.CharacterID)
	if err != nil {
		dblog.Error("tryTake: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
		return "You try to take an item, but something is wrong with your character."
	}

	// Find item in current room by name
	roomItems, err := repos.Equipment.ListByRoom(ctx, char.CurrentRoomId)
	if err != nil {
		dblog.Error("tryTake: failed to list room items", err, slog.Int("room_id", char.CurrentRoomId))
		return "You look for items, but the room refuses to reveal its contents."
	}

	var targetItem *db.Equipment
	for _, item := range roomItems {
		if strings.Contains(strings.ToLower(item.Name), strings.ToLower(targetName)) {
			targetItem = item
			break
		}
	}

	if targetItem == nil {
		return fmt.Sprintf("You don't see any %s here.", targetName)
	}

	// Check if immovable
	if targetItem.IsImmovable {
		return fmt.Sprintf("You can't take the %s - it's immovable!", targetItem.Name)
	}

	// Check strength (weight comparison)
	strength := char.Strength
	if targetItem.Weight > strength {
		return fmt.Sprintf("The %s is too heavy for you to lift (requires %d strength, you have %d).", targetItem.Name, targetItem.Weight, strength)
	}

	// Move item from room to inventory
	isEquipped := false
	_, err = repos.Equipment.Update(ctx, targetItem.ID, repository.EquipmentUpdates{
		RoomID:     nil, // clears room association
		ClearRoom:  true,
		OwnerID:    &char.ID,
		IsEquipped: &isEquipped,
	})
	if err != nil {
		dblog.Error("tryTake: failed to update equipment", err, slog.Int("equipment_id", targetItem.ID))
		return fmt.Sprintf("Failed to pick up the %s.", targetItem.Name)
	}

	slog.Info("tryTake: item moved to inventory",
		slog.Int("equipment_id", targetItem.ID),
		slog.String("item_name", targetItem.Name),
		slog.Int("character_id", char.ID),
		slog.Int("room_id", char.CurrentRoomId))

	// Refresh room screen
	roomScreen, err := buildRoomScreen(ctx, char.CurrentRoomId, char.CurrentWorld, repos)
	if err != nil {
		dblog.Error("tryTake: failed to build room screen", err, slog.Int("room_id", char.CurrentRoomId))
	} else {
		sendScreen(wsc, roomScreen)
	}

	return fmt.Sprintf("You pick up the %s.", targetItem.Name)
}

// ─── drop ────────────────────────────────────────────────────────────────────

func tryDrop(targetName string, wsc *WSConn, repos *repository.Container) string {
	ctx := context.Background()
	char, err := repos.Character.Get(ctx, wsc.CharacterID)
	if err != nil {
		dblog.Error("tryDrop: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
		return "You try to drop an item, but something is wrong with your character."
	}

	// Find item in inventory by name (owned by character, not equipped)
	inventory, err := repos.Equipment.ListByOwner(ctx, char.ID)
	if err != nil {
		dblog.Error("tryDrop: failed to list inventory", err, slog.Int("character_id", char.ID))
		return "You check your inventory, but it's empty."
	}

	var targetItem *db.Equipment
	for _, item := range inventory {
		if !item.IsEquipped && strings.Contains(strings.ToLower(item.Name), strings.ToLower(targetName)) {
			targetItem = item
			break
		}
	}

	if targetItem == nil {
		return fmt.Sprintf("You don't have any %s in your inventory.", targetName)
	}

	// Check if immovable
	if targetItem.IsImmovable {
		return fmt.Sprintf("You can't drop the %s - it's magically bound to you!", targetItem.Name)
	}

	// Move item from inventory to room
	isEquipped := false
	_, err = repos.Equipment.Update(ctx, targetItem.ID, repository.EquipmentUpdates{
		RoomID:     &char.CurrentRoomId,
		OwnerID:    nil, // clears ownership
		IsEquipped: &isEquipped,
	})
	if err != nil {
		dblog.Error("tryDrop: failed to update equipment", err, slog.Int("equipment_id", targetItem.ID))
		return fmt.Sprintf("Failed to drop the %s.", targetItem.Name)
	}

	// Refresh room screen
	roomScreen, err := buildRoomScreen(ctx, char.CurrentRoomId, char.CurrentWorld, repos)
	if err != nil {
		dblog.Error("tryDrop: failed to build room screen", err, slog.Int("room_id", char.CurrentRoomId))
	} else {
		sendScreen(wsc, roomScreen)
	}

	return fmt.Sprintf("You drop the %s.", targetItem.Name)
}

// ─── Command handler ──────────────────────────────────────────────────────────

// maxStackedCommands caps how many ';'-separated commands one chat message
// may contain (TASK-010).
const maxStackedCommands = 10

// splitCommandStack splits a raw chat command on ';' into trimmed, non-empty
// segments (TASK-010). Stray or trailing semicolons ("e;e;n;") yield no
// empty entries — they are skipped.
func splitCommandStack(raw string) []string {
	parts := strings.Split(raw, ";")
	segments := make([]string, 0, len(parts))
	for _, part := range parts {
		part = strings.TrimSpace(part)
		if part != "" {
			segments = append(segments, part)
		}
	}
	return segments
}

// handleChatCommand is the entry point for every incoming chat command
// (TASK-010). A single command is delegated to handleCommand unchanged; a
// ';'-separated stack is executed sequentially with per-segment result
// lines; over the cap, the whole line is rejected before anything runs.
func handleChatCommand(raw string, wsc *WSConn, repos *repository.Container, client *db.Client) string {
	if strings.TrimSpace(raw) == "" {
		return handleCommand("", wsc, repos, client)
	}
	segments := splitCommandStack(raw)
	if len(segments) == 0 {
		return handleCommand("", wsc, repos, client)
	}
	if len(segments) == 1 {
		return handleCommand(segments[0], wsc, repos, client)
	}
	if len(segments) > maxStackedCommands {
		return fmt.Sprintf("Too many commands in one line (max %d). Send the rest as separate messages.", maxStackedCommands)
	}
	return handleStackedCommand(segments, wsc, repos, client)
}

// handleStackedCommand runs a ';'-separated command stack in order and
// returns one aggregated multi-line reply (TASK-010). Each segment logs its
// result on its own line so the player can trace the path; the chain stops
// at the first hard failure and names the failing segment. Soft output
// (look results, flavor lines, dialog screens) never stops the chain.
func handleStackedCommand(segments []string, wsc *WSConn, repos *repository.Container, client *db.Client) string {
	total := len(segments)
	lines := make([]string, 0, total+1)
	for i, segment := range segments {
		resp := strings.TrimSpace(handleCommand(segment, wsc, repos, client))
		if resp == "" {
			// tryTalk/handleDialogChoice return "" after pushing a
			// conversation screen to the client.
			resp = "(dialog opened)"
		}
		lines = append(lines, fmt.Sprintf("[%d/%d] %s: %s", i+1, total, segment, resp))
		if isHardCommandFailure(resp) {
			lines = append(lines, fmt.Sprintf("Chain stopped at segment %d of %d: %q.", i+1, total, segment))
			break
		}
	}
	return strings.Join(lines, "\n")
}

// chatFailurePrefixes are server-owned response markers for hard failures.
// They classify only text produced by the ws command handlers — never
// player-supplied input — so a room or item name cannot forge a stop.
var chatFailurePrefixes = []string{
	// movement / character lookups (tryMove, tryShop)
	"You can't go that way.",
	"Something prevents you from moving.",
	"You can't figure out where you are.",
	"Cannot find your character.",
	// missing targets (examine, take, drop, talk, attack, shop)
	"You don't see ",
	"You don't have any ",
	"There is no ",
	// unknown commands and usage prompts
	`You typed: "`,
	"Invalid dialog command.",
	"Attack whom?",
	"Examine what?",
	"Shop with whom?",
	"Usage: ",
	// per-handler character-load errors
	"You try to ",
	// inventory items
	"You can't take the ",
	"You can't drop the ",
	"Failed to ",
	"You look for items, but",
	"You check your inventory, but it's empty.",
	// attack
	"You swing at empty air",
	"You swing your weapon, but",
	"You cannot attack",
	// shop lookup errors
	"Something went wrong with",
}

// chatFailureContains marks hard failures whose subject (an NPC or item
// name) precedes the marker, so prefix matching cannot see them.
var chatFailureContains = []string{
	" is friendly.",                   // attack on a non-hostile NPC refused
	" is currently closed.",           // shop closed
	" doesn't have anything to sell.", // vendor without stock list
	" doesn't have a shop set up.",    // vendor without shop template
	" is too heavy for you to lift",   // take exceeds strength
}

// isHardCommandFailure reports whether a command reply should stop a stacked
// command chain (TASK-010).
func isHardCommandFailure(resp string) bool {
	for _, prefix := range chatFailurePrefixes {
		if strings.HasPrefix(resp, prefix) {
			return true
		}
	}
	for _, marker := range chatFailureContains {
		if strings.Contains(resp, marker) {
			return true
		}
	}
	return false
}

func handleCommand(cmd string, wsc *WSConn, repos *repository.Container, client *db.Client) string {
	if cmd == "" {
		return "Type a command and press Enter."
	}

	// examine <target>
	if len(cmd) > 8 && strings.HasPrefix(cmd, "examine ") {
		target := cmd[8:]
		ctx := context.Background()
		char, err := repos.Character.Get(ctx, wsc.CharacterID)
		if err != nil {
			dblog.Error("examine: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
			return "You try to examine, but something is wrong with your character."
		}

		examineLevel := getExamineLevel(ctx, client, char.ID)
		roomID := char.CurrentRoomId

		// Try to find the target as an item, NPC, or player character
		var targetDescription string

		// Check items first
		if item, err := repos.Equipment.ListByRoom(ctx, roomID); err == nil {
			for _, it := range item {
				if strings.Contains(strings.ToLower(it.Name), strings.ToLower(target)) {
					targetDescription = fmt.Sprintf("You examine %s. It's %s.", it.Name, it.Description)
					break
				}
			}
		}

		// Check room characters (both NPCs and players, but only connected PCs)
		if targetDescription == "" {
			connected := connectedCharacterIDs()
			chars, _ := repos.Character.ListByRoom(ctx, roomID)
			for _, ch := range chars {
				if !isCharacterConnected(ch, connected) {
					continue
				}
				if strings.Contains(strings.ToLower(ch.Name), strings.ToLower(target)) {
					// Get equipment for both NPCs and players
					equipment, _ := repos.Equipment.ListByOwner(ctx, ch.ID)
					var wearing []string
					var wielding []string
					for _, eq := range equipment {
						if eq.IsEquipped {
							if eq.Slot == "main_hand" || eq.Slot == "off_hand" {
								wielding = append(wielding, eq.Name)
							} else {
								wearing = append(wearing, eq.Name)
							}
						}
					}

					var desc string
					if ch.IsNPC {
						desc = fmt.Sprintf("[%s]", ch.Name)
						if ch.Description != "" {
							desc += fmt.Sprintf("\n%s", ch.Description)
						}
						desc += fmt.Sprintf("\n\nLevel: %d", ch.Level)
					} else {
						desc = fmt.Sprintf("[%s]\nA player adventurer.", ch.Name)
						desc += fmt.Sprintf("\nLevel: %d", ch.Level)
					}

					if ch.Race != "" {
						desc += fmt.Sprintf("\nRace: %s", ch.Race)
					}
					if ch.Class != "" {
						desc += fmt.Sprintf("\nClass: %s", ch.Class)
					}

					if len(wearing) > 0 {
						desc += fmt.Sprintf("\nWearing: %s", strings.Join(wearing, ", "))
					}
					if len(wielding) > 0 {
						if len(wielding) == 2 {
							desc += fmt.Sprintf("\nWielding: %s and %s", wielding[0], wielding[1])
						} else {
							desc += fmt.Sprintf("\nWielding: %s", wielding[0])
						}
					}

					targetDescription = desc
					break
				}
			}
		}

		if targetDescription == "" {
			return fmt.Sprintf("You don't see %s here.", target)
		}

		// Fire examine triggers
		examineResult, err := fireExamineTriggers(ctx, target, examineLevel, 0, roomID, repos)
		if err != nil {
			dblog.Error("examine: failed to fire triggers", err, slog.Int("room_id", roomID))
		}
		if examineResult != "" {
			targetDescription += " " + examineResult
		}

		return targetDescription
	}

	// talk to <target>
	if len(cmd) > 5 && strings.HasPrefix(cmd, "talk ") {
		target := cmd[5:]
		return tryTalk(target, wsc, repos, client)
	}

	// dialog <template_id> <node_id> [<choice_index>]
	// Sent by the ConversationOverlay when a player picks a response.
	if strings.HasPrefix(cmd, "dialog ") {
		parts := strings.Fields(cmd)
		if len(parts) < 3 {
			return "Invalid dialog command."
		}
		choiceStr := ""
		if len(parts) >= 4 {
			choiceStr = parts[3]
		}
		return handleDialogChoice(parts[1], parts[2], choiceStr, wsc, repos, client)
	}

	// bare attack/fight: explain usage instead of the generic stub
	if cmd == "attack" || cmd == "fight" {
		return "Attack whom? (attack <npc_name> — or click a hostile target)"
	}

	// attack <target> and fight <target>
	if strings.HasPrefix(cmd, "attack ") {
		target := strings.TrimPrefix(cmd, "attack ")
		return tryAttack(target, wsc, repos, client)
	}
	if strings.HasPrefix(cmd, "fight ") {
		target := strings.TrimPrefix(cmd, "fight ")
		return tryAttack(target, wsc, repos, client)
	}

	parts := strings.Fields(cmd)
	if len(parts) == 0 {
		return "Type a command and press Enter."
	}

	// Aliases
	base := strings.ToLower(parts[0])

	// Direction aliases → canonical names (must match room.Exits keys)
	directionMap := map[string]string{
		"n": "north", "north": "north",
		"s": "south", "south": "south",
		"e": "east", "east": "east",
		"w": "west", "west": "west",
		"ne": "northeast", "northeast": "northeast",
		"se": "southeast", "southeast": "southeast",
		"sw": "southwest", "southwest": "southwest",
		"nw": "northwest", "northwest": "northwest",
		"u": "up", "up": "up",
		"d": "down", "down": "down",
	}
	if dir, ok := directionMap[base]; ok {
		return tryMove(dir, wsc, repos, client)
	}

	switch base {
	case "l":
		base = "look"
	}

	switch base {
	case "look":
		// Refresh room screen
		ctx := context.Background()
		char, err := repos.Character.Get(ctx, wsc.CharacterID)
		if err != nil {
			dblog.Error("look command: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
			return "You look around, but your surroundings refuse to come into focus."
		}
		roomScreen, err := buildRoomScreen(ctx, char.CurrentRoomId, char.CurrentWorld, repos)
		if err != nil {
			dblog.Error("look command: failed to build room screen", err, slog.Int("room_id", char.CurrentRoomId))
		} else {
			sendScreen(wsc, roomScreen)
		}
		return "You look around."

	case "attack", "fight":
		return "Attack whom? (attack <npc_name> — or click a hostile target)"

	case "examine":
		return "Examine what? (examine <target>)"

	case "take", "get":
		target := strings.TrimPrefix(cmd, "take ")
		if target == cmd {
			target = strings.TrimPrefix(cmd, "get ")
		}
		return tryTake(target, wsc, repos)

	case "drop":
		target := strings.TrimPrefix(cmd, "drop ")
		return tryDrop(target, wsc, repos)

	case "quit", "exit":
		return "Disconnecting is not yet implemented. Use the browser UI."

	case "who":
		return "You are alone in the void. (Player list coming soon.)"

	case "help":
		return "Available commands: look, who, help, quit, examine <target>, directions (n/s/e/w/u/d), take <item>, drop <item>, shop <npc>, say <msg>, yell <msg>, emote <action>, tell <name|id> <msg>, whisper <name|id> <msg>."

	case "shop":
		target := strings.TrimPrefix(cmd, "shop ")
		if target == "" || target == "shop" {
			return "Shop with whom? (shop <npc_name>)"
		}
		return tryShop(target, wsc, repos)

	case "say", "yell", "emote", "tell", "whisper":
		return tryChatVerb(base, strings.TrimPrefix(strings.TrimSpace(cmd), parts[0]), wsc, repos)

	default:
		return fmt.Sprintf("You typed: \"%s\". (Command not yet implemented.)", cmd)
	}
}

func tryMove(dir string, wsc *WSConn, repos *repository.Container, client *db.Client) string {
	ctx := context.Background()

	char, err := repos.Character.Get(ctx, wsc.CharacterID)
	if err != nil {
		dblog.Error("tryMove: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
		return "Cannot find your character."
	}

	rm, err := repos.Room.Get(ctx, char.CurrentRoomId)
	if err != nil {
		dblog.Error("tryMove: failed to get room", err, slog.Int("room_id", char.CurrentRoomId))
		return "You can't figure out where you are."
	}

	// Check if exit exists in room.Exits map
	targetID, ok := rm.Exits[dir]
	if !ok {
		return "You can't go that way."
	}

	// Resolve zones of the DESTINATION room; block move if they require a faction not held.
	// (T-014 defect fix: code originally checked the CURRENT room's zones — that gates
	// LEAVING, never entering. The gate must evaluate the room being moved INTO.)
	if dest, derr := repos.Room.Get(ctx, targetID); derr == nil && len(dest.ZoneIds) > 0 && !char.IsAdmin {
		for _, zid := range dest.ZoneIds {
			z, err := repos.Zone.Get(ctx, zid)
			if err != nil || z == nil || z.RequiredFaction == nil || *z.RequiredFaction == 0 {
				continue
			}
			allowed := false
			memberships, err := client.CharacterFaction.Query().
				Where(characterfaction.HasCharacterWith(character.ID(char.ID))).
				WithFaction().All(ctx)
			if err == nil {
				for _, m := range memberships {
					if m.Edges.Faction != nil && m.Edges.Faction.ID == *z.RequiredFaction {
						allowed = true
					}
				}
			}
			// Defense in depth: a character whose class matches the required
			// faction's name in their world also passes (class-gated zones
			// like pizza_chef -> chefs_guild), even if the membership row is
			// missing.
			if !allowed && char.Class != "" {
				if fac, ferr := client.Faction.Query().
					Where(faction.ID(*z.RequiredFaction), faction.NameEQ(char.Class)).
					First(ctx); ferr == nil && fac != nil && fac.WorldID == char.CurrentWorld {
					allowed = true
				}
			}
			if !allowed {
				wsc.send(ServerMessage{Type: MsgRefusal, Kind: "refusal", Text: "You are not allowed in this area", Tone: "negative", Room: targetID, Timestamp: time.Now().UnixMilli()})
				return ""
			}
		}
	}
	// Move the character (only reached when the zone gate above passed).
	_, err = repos.Character.Update(ctx, char.ID, repository.CharacterUpdates{
		CurrentRoomID: &targetID,
	})
	if err != nil {
		dblog.Error("tryMove: failed to update character room", err, slog.Int("character_id", char.ID), slog.Int("target_room", targetID))
		return "Something prevents you from moving."
	}

	// Chat room-topic registration follows the character (ADR-0012).
	chatRoomMove(wsc, targetID)

	// Check explore quests and notify player
	questMsgs := advanceQuestObjective(ctx, client, repos, char.ID, "explore", fmt.Sprintf("%d", targetID), 1)
	for _, msg := range questMsgs {
		sendNotification(wsc, msg)
	}

	// Send new room screen
	roomScreen, err := buildRoomScreen(ctx, targetID, char.CurrentWorld, repos)
	if err != nil {
		dblog.Error("tryMove: failed to build new room screen", err, slog.Int("room_id", targetID))
		return fmt.Sprintf("You move %s, but the new room refuses to resolve.", dir)
	}

	sendScreen(wsc, roomScreen)
	return fmt.Sprintf("You move %s to %s.", dir, roomScreen.Title)
}

// ─── talk ────────────────────────────────────────────────────────────────────

func tryTalk(targetName string, wsc *WSConn, repos *repository.Container, client *db.Client) string {
	ctx := context.Background()
	char, err := repos.Character.Get(ctx, wsc.CharacterID)
	if err != nil {
		dblog.Error("tryTalk: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
		return "You try to talk, but something is wrong with your character."
	}

	// Find NPC by name in current room (case-insensitive contains match)
	roomChars, err := repos.Character.ListByRoom(ctx, char.CurrentRoomId)
	if err != nil {
		dblog.Error("tryTalk: failed to list room characters", err, slog.Int("room_id", char.CurrentRoomId))
		return fmt.Sprintf("You try to talk to %s, but can't see anyone here.", targetName)
	}

	var targetNPC *db.Character
	for _, ch := range roomChars {
		if ch.IsNPC && strings.Contains(strings.ToLower(ch.Name), strings.ToLower(targetName)) {
			targetNPC = ch
			break
		}
	}
	if targetNPC == nil {
		return fmt.Sprintf("There is no %s here to talk to.", targetName)
	}

	// Fetch NPC template for greeting and dialog nodes
	if targetNPC.NpcTemplateID == "" {
		return fmt.Sprintf("%s stares blankly and says nothing.", targetNPC.Name)
	}

	tmpl, err := repos.NPCTemplate.Get(ctx, targetNPC.NpcTemplateID)
	if err != nil {
		dblog.Error("tryTalk: failed to get NPC template", err, slog.String("template_id", targetNPC.NpcTemplateID))
		return fmt.Sprintf("%s seems unable to speak right now.", targetNPC.Name)
	}

	// TASK-006: a real NPC conversation credits talk objectives only against
	// the resolved NPC template; unresolvable refs log + skip inside
	// advanceQuestObjective (no phantom credit path).
	for _, m := range advanceQuestObjective(ctx, client, repos, char.ID, "talk", tmpl.ID, 1) {
		wsc.send(ServerMessage{Type: MsgOutput, Text: m, Timestamp: time.Now().UnixMilli()})
	}

	// If the NPC template has dialog nodes, open the conversation overlay
	// with the entry node (or the first node if no entry is marked).
	nodes, err := repos.DialogNode.ListByTemplateAndWorld(ctx, tmpl.ID, char.CurrentWorld)
	if err != nil {
		dblog.Error("tryTalk: failed to list dialog nodes", err, slog.String("template_id", tmpl.ID))
	} else if len(nodes) > 0 {
		entryID := ""
		for _, n := range nodes {
			if n.IsEntry {
				entryID = n.ID
				break
			}
		}
		if entryID == "" {
			entryID = nodes[0].ID
		}
		sendConversationScreen(wsc, tmpl.Name, tmpl.ID, nodes, entryID)
		return ""
	}

	// No dialog nodes — fall back to greeting text
	if tmpl.Greeting != "" {
		return fmt.Sprintf("%s says: \"%s\"", targetNPC.Name, tmpl.Greeting)
	}
	return fmt.Sprintf("%s greets you with a nod.", targetNPC.Name)
}

// ─── attack ────────────────────────────────────────────────────────────────────

func tryAttack(targetName string, wsc *WSConn, repos *repository.Container, client *db.Client) string {
	ctx := context.Background()
	char, err := repos.Character.Get(ctx, wsc.CharacterID)
	if err != nil {
		dblog.Error("tryAttack: failed to get character", err, slog.Int("character_id", wsc.CharacterID))
		return "You try to attack, but something is wrong with your character."
	}

	// ADR-0007 §2: no_combat zones refuse hostile actions at every combat
	// entry point — the ws attack/fight chat path included. The client only
	// renders what the server sends.
	if policy, zoneName, gateErr := service.CombatAllowedHere(ctx, repos.Room, repos.Zone, char); gateErr == nil && policy == service.CombatPolicyNoCombat {
		return service.CombatZoneRefusalMessage(zoneName)
	}

	// Find NPC by name in current room
	roomChars, err := repos.Character.ListByRoom(ctx, char.CurrentRoomId)
	if err != nil {
		dblog.Error("tryAttack: failed to list room characters", err, slog.Int("room_id", char.CurrentRoomId))
		return fmt.Sprintf("You swing at empty air — %s is not here.", targetName)
	}

	var targetNPC *db.Character
	for _, ch := range roomChars {
		if ch.IsNPC && strings.Contains(strings.ToLower(ch.Name), strings.ToLower(targetName)) {
			targetNPC = ch
			break
		}
	}
	if targetNPC == nil {
		return fmt.Sprintf("There is no %s here to attack.", targetName)
	}

	// Check if player is trying to attack themselves (by ID, not name)
	if targetNPC.ID == char.ID {
		return "You cannot attack yourself!"
	}

	// Check disposition via template
	hostile := true
	var tmpl *db.NPCTemplate
	if targetNPC.NpcTemplateID != "" {
		var tmplErr error
		tmpl, tmplErr = repos.NPCTemplate.Get(ctx, targetNPC.NpcTemplateID)
		if tmplErr == nil {
			hostile = tmpl.Disposition == "hostile"
		}
	}

	if !hostile {
		return fmt.Sprintf("%s is friendly. They recoil in surprise. (Type '/combat confirm' to attack neutral targets — Phase 6.)", targetNPC.Name)
	}

	// Simple damage roll (1d6 + str bonus)
	damage := 1 + (char.Strength / 5)
	if damage < 1 {
		damage = 1
	}

	// Apply damage respecting immortality
	newHP := targetNPC.Hitpoints - damage
	if newHP < 0 {
		newHP = 0
	}
	if targetNPC.IsImmortal && newHP < 1 {
		newHP = 1
	}
	_, err = repos.Character.Update(ctx, targetNPC.ID, repository.CharacterUpdates{
		Hitpoints: &newHP,
	})
	if err != nil {
		dblog.Error("tryAttack: failed to apply damage", err, slog.Int("npc_id", targetNPC.ID), slog.Int("damage", damage))
		return fmt.Sprintf("You swing your weapon, but your blow seems to pass through %s!", targetNPC.Name)
	}

	// Auto-heal immortal training dummy after 3s
	if targetNPC.IsImmortal && strings.Contains(strings.ToLower(targetNPC.Name), "dummy") {
		go func(npcID int, maxHP int) {
			time.Sleep(3 * time.Second)
			full := maxHP
			_, healErr := repos.Character.Update(context.Background(), npcID, repository.CharacterUpdates{Hitpoints: &full})
			if healErr != nil {
				dblog.Error("training dummy auto-heal failed", healErr, slog.Int("npc_id", npcID))
			}
		}(targetNPC.ID, targetNPC.MaxHitpoints)
	}

	// Build result message
	var msg string
	if newHP == 0 && !targetNPC.IsImmortal {
		msg = fmt.Sprintf("You strike %s with a mighty blow for %d damage! They crumple to the ground.", targetNPC.Name, damage)
	} else {
		msg = fmt.Sprintf("You attack %s for %d damage! (%d/%d HP)", targetNPC.Name, damage, newHP, targetNPC.MaxHitpoints)
	}

	// Training dummy counter-attack: always 0 damage
	if strings.Contains(strings.ToLower(targetNPC.Name), "dummy") {
		msg += "\nThe dummy swings harmlessly at you."
	}

	return msg
}

// tryShop handles the "shop <npc_name>" command. It finds the NPC in the room,
// looks up the ShopTemplate linked to its NPC template, and sends a shop screen
// event to the client with the shop's items.
func tryShop(targetName string, wsc *WSConn, repos *repository.Container) string {
	ctx := context.Background()

	char, err := repos.Character.Get(ctx, wsc.CharacterID)
	if err != nil {
		return "Cannot find your character."
	}

	// Find NPC in room matching the name
	roomChars, err := repos.Character.ListByRoom(ctx, char.CurrentRoomId)
	if err != nil {
		return fmt.Sprintf("There is no %s here to shop with.", targetName)
	}

	var targetNPC *db.Character
	for _, ch := range roomChars {
		if ch.IsNPC && strings.Contains(strings.ToLower(ch.Name), strings.ToLower(targetName)) {
			targetNPC = ch
			break
		}
	}
	if targetNPC == nil {
		return fmt.Sprintf("There is no %s here to shop with.", targetName)
	}
	if targetNPC.NpcTemplateID == "" {
		return fmt.Sprintf("%s doesn't have anything to sell.", targetNPC.Name)
	}

	// Look up the shop template for this NPC
	shop, err := repos.ShopTemplate.GetByNPCTemplateID(ctx, targetNPC.NpcTemplateID)
	if err != nil {
		return fmt.Sprintf("%s doesn't have a shop set up.", targetNPC.Name)
	}
	if !shop.IsActive {
		return fmt.Sprintf("%s's shop is currently closed.", targetNPC.Name)
	}

	// Get shop items
	shopItems, err := repos.ShopItem.ListByShop(ctx, shop.ID)
	if err != nil {
		dblog.Error("tryShop: failed to list shop items", err, slog.Int("shop_id", shop.ID))
		return fmt.Sprintf("Something went wrong with %s's shop.", targetNPC.Name)
	}

	// Enrich items with equipment template details
	type shopItemData struct {
		ID                  int    `json:"id"`
		ShopID              int    `json:"shop_id"`
		EquipmentTemplateID int    `json:"equipment_template_id"`
		Name                string `json:"name"`
		Description         string `json:"description"`
		Category            string `json:"category"`
		Price               int    `json:"price"`
		Quantity            int    `json:"quantity"`
		MaxStock            int    `json:"max_stock"`
		IsEnabled           bool   `json:"is_enabled"`
		Slot                string `json:"slot"`
		Rarity              string `json:"rarity"`
		DamageDiceCount     int    `json:"damage_dice_count"`
		DamageDiceSides     int    `json:"damage_dice_sides"`
		DamageBonus         int    `json:"damage_bonus"`
		DamageType          string `json:"damage_type"`
	}

	items := make([]shopItemData, 0, len(shopItems))
	for _, item := range shopItems {
		if !item.IsEnabled || item.Quantity <= 0 {
			continue
		}
		eq, err := repos.EquipmentTemplate.Get(ctx, item.EquipmentTemplateID)
		if err != nil {
			continue
		}
		items = append(items, shopItemData{
			ID:                  item.ID,
			ShopID:              item.ShopID,
			EquipmentTemplateID: item.EquipmentTemplateID,
			Name:                eq.Name,
			Description:         eq.Description,
			Category:            item.Category,
			Price:               item.Price,
			Quantity:            item.Quantity,
			MaxStock:            item.MaxStock,
			IsEnabled:           item.IsEnabled,
			Slot:                eq.Slot,
			Rarity:              eq.Rarity,
			DamageDiceCount:     eq.DamageDiceCount,
			DamageDiceSides:     eq.DamageDiceSides,
			DamageBonus:         eq.DamageBonus,
			DamageType:          eq.DamageType,
		})
	}

	// Send shop screen event to client
	// "gold" is the buying character's balance — the shop UI budgets
	// purchases against the player's gold, not the vendor's reserves.
	wsc.send(ServerMessage{
		Type: "shop",
		Text: shop.Name,
		Data: map[string]interface{}{
			"shop_id":         shop.ID,
			"name":            shop.Name,
			"vendor_name":     targetNPC.Name,
			"npc_template_id": targetNPC.NpcTemplateID,
			"currency_name":   "gold",
			"gold":            char.GoldCredits,
			"items":           items,
		},
		Timestamp: time.Now().UnixMilli(),
	})

	return fmt.Sprintf("You browse %s's wares.", targetNPC.Name)
}
