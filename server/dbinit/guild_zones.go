package dbinit

import (
	"context"
	"log"
	"slices"

	"herbst-server/db"
)

// guildZoneSpec describes one seeded guild zone (ADR-0007) and its room
// membership.
type guildZoneSpec struct {
	ID     string
	Name   string
	World  string
	Policy string
	Color  string
	Rooms  []int
}

// guildZoneSpecs are the Denrique's Pizzeria zones in world "2" (ADR-0007).
// 2026-12-06 regroup (Mikey, Sam's "these are rooms, not zones" finding):
// denriques_pizzeria covers the whole pizzeria floor area (1418–1421) so the
// map highlight reads as an area, while pizzeria_kitchen/freezer stay as
// single-room no_combat sub-zones — zones intersect and the engine's
// most-restrictive-wins rule preserves the combat behavior exactly.
// Policy literals mirror the service constants in combat_zones.go — dbinit
// cannot import service (cycle).
var guildZoneSpecs = []guildZoneSpec{
	{ID: "denriques_pizzeria", Name: "Denriques Pizzeria", World: "2", Policy: "free", Color: "#d97706", Rooms: []int{1418, 1419, 1420, 1421}},
	{ID: "pizzeria_kitchen", Name: "The Kitchen", World: "2", Policy: "no_combat", Color: "#b91c1c", Rooms: []int{1419}},
	{ID: "pizzeria_freezer", Name: "The Freezer", World: "2", Policy: "no_combat", Color: "#0ea5e9", Rooms: []int{1420}},
}

// SeedGuildZones creates the guild zones (idempotent by zone ID) and links
// their room_zones membership: the zone id is unioned into each room's
// zone_ids and each room id into zone.room_ids. Rooms that no longer exist
// are skipped. Runs on server startup after InitWorlds.
func SeedGuildZones(client *db.Client) error {
	ctx := context.Background()
	for _, spec := range guildZoneSpecs {
		if err := ensureGuildZone(ctx, client, spec); err != nil {
			return err
		}
		for _, roomID := range spec.Rooms {
			if err := linkGuildZoneRoom(ctx, client, spec, roomID); err != nil {
				return err
			}
		}
	}
	log.Printf("SeedGuildZones: %d guild zones ensured", len(guildZoneSpecs))
	return nil
}

// ensureGuildZone creates the zone when missing and reconciles its policy.
func ensureGuildZone(ctx context.Context, client *db.Client, spec guildZoneSpec) error {
	existing, err := client.Zone.Get(ctx, spec.ID)
	switch {
	case db.IsNotFound(err):
		if _, createErr := client.Zone.Create().
			SetID(spec.ID).
			SetName(spec.Name).
			SetWorldID(spec.World).
			SetMinLevel(1).
			SetColor(spec.Color).
			SetCombatPolicy(spec.Policy).
			Save(ctx); createErr != nil {
			return createErr
		}
	case err != nil:
		return err
	case existing.CombatPolicy != spec.Policy:
		if _, updateErr := client.Zone.UpdateOneID(spec.ID).
			SetCombatPolicy(spec.Policy).
			Save(ctx); updateErr != nil {
			return updateErr
		}
	}
	return nil
}

// linkGuildZoneRoom unions the zone id into the room's zone_ids and the room
// id into the zone's room_ids. Missing rooms (removed content) are skipped.
func linkGuildZoneRoom(ctx context.Context, client *db.Client, spec guildZoneSpec, roomID int) error {
	room, err := client.Room.Get(ctx, roomID)
	if db.IsNotFound(err) {
		log.Printf("SeedGuildZones: room %d (zone %s) not present — skipping link", roomID, spec.ID)
		return nil
	}
	if err != nil {
		return err
	}
	if !slices.Contains(room.ZoneIds, spec.ID) {
		if _, err := client.Room.UpdateOneID(roomID).
			SetZoneIds(slices.Concat(room.ZoneIds, []string{spec.ID})).
			Save(ctx); err != nil {
			return err
		}
	}
	zone, err := client.Zone.Get(ctx, spec.ID)
	if err != nil {
		return err
	}
	if !slices.Contains(zone.RoomIds, roomID) {
		if _, err := client.Zone.UpdateOneID(spec.ID).
			SetRoomIds(slices.Concat(zone.RoomIds, []int{roomID})).
			Save(ctx); err != nil {
			return err
		}
	}
	return nil
}
