package routes

import (
	"encoding/json"
	"testing"
)

// TestScreenSerializers is part of the Herbst Mud implementation.
func TestScreenSerializers(t *testing.T) {
	cases := []interface{}{
		RoomScreenPayload{ViewType: "room", ID: 1, Title: "Hall"},
		CombatScreenPayload{ViewType: "combat", CombatID: 2, Round: 1, Status: "active"},
		InventoryScreenPayload{ViewType: "inventory", Capacity: 10, Used: 1},
		ChatScreenPayload{ViewType: "chat"},
		StatusScreenPayload{ViewType: "status", Name: "hero", Level: 1},
	}
	for _, c := range cases {
		b, err := serializeScreen(c)
		if err != nil {
			t.Fatal(err)
		}
		var m map[string]interface{}
		if err := json.Unmarshal(b, &m); err != nil {
			t.Fatal(err)
		}
		if m["view_type"] == nil {
			t.Fatalf("missing view_type: %s", string(b))
		}
	}
}
