package routes

import "encoding/json"

// TUI-friendly screen payload schema (Phase 1, ADR-0002).
// Server-driven; no world data hardcoded here. Values are serialized
// via ServerMessage{Type: MsgScreen, Data: payload}.

// ScreenEnvelope wraps a server-driven screen view with its view type, title,
// timestamp, and data payload for TUI clients.
type ScreenEnvelope struct {
	ViewType  string      `json:"view_type"`
	Title     string      `json:"title,omitempty"`
	Timestamp int64       `json:"timestamp"`
	Data      interface{} `json:"data,omitempty"`
}

// CombatScreenPayload renders the server-driven combat screen, listing actor
// name and HP state for the current combat round.
type CombatScreenPayload struct {
	ViewType string `json:"view_type"`
	CombatID int    `json:"combat_id"`
	Round    int    `json:"round"`
	Status   string `json:"status"`
	Actors   []struct {
		ID       int    `json:"id"`
		Name     string `json:"name"`
		HP       int    `json:"hp"`
		MaxHP    int    `json:"max_hp"`
		IsPlayer bool   `json:"is_player"`
	} `json:"actors"`
}

// InventoryItem is a single inventory entry shown in the inventory screen payload.
type InventoryItem struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Count int    `json:"count"`
	Slot  string `json:"slot,omitempty"`
}

// InventoryScreenPayload renders the server-driven inventory screen, listing
// items along with capacity and used counts.
type InventoryScreenPayload struct {
	ViewType string          `json:"view_type"`
	Items    []InventoryItem `json:"items"`
	Capacity int             `json:"capacity"`
	Used     int             `json:"used"`
}

// ChatLine is a single chat message with sender, text, and channel.
type ChatLine struct {
	From    string `json:"from"`
	Text    string `json:"text"`
	Channel string `json:"channel"`
}

// ChatScreenPayload renders the server-driven chat screen from a list of chat lines.
type ChatScreenPayload struct {
	ViewType string     `json:"view_type"`
	Lines    []ChatLine `json:"lines"`
}

// StatusScreenPayload renders the server-driven status screen with the
// character's name, level, and current vitals.
type StatusScreenPayload struct {
	ViewType   string `json:"view_type"`
	Name       string `json:"name"`
	Level      int    `json:"level"`
	HP         int    `json:"hp"`
	MaxHP      int    `json:"max_hp"`
	Stamina    int    `json:"stamina"`
	MaxStamina int    `json:"max_stamina"`
	Mana       int    `json:"mana"`
	MaxMana    int    `json:"max_mana"`
}

func serializeScreen(payload interface{}) ([]byte, error) {
	return json.Marshal(payload)
}
