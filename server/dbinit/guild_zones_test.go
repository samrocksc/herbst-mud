package dbinit

import (
	"context"
	"slices"
	"testing"

	"herbst-server/db"

	_ "github.com/mattn/go-sqlite3"
	_ "herbst-server/db/runtime"
)

func openGuildZoneDB(t *testing.T, name string) *db.Client {
	t.Helper()
	client, err := db.Open("sqlite3", "file:"+name+"?mode=memory&_foreign_keys=on")
	if err != nil {
		t.Fatalf("failed to open database: %v", err)
	}
	if err := client.Schema.Create(context.Background()); err != nil {
		t.Fatalf("failed to create schema: %v", err)
	}

	return client
}

func createGuildTestRoom(t *testing.T, client *db.Client, name string) *db.Room {
	t.Helper()
	room, err := client.Room.Create().
		SetName(name).
		SetDescription("test room for guild zone linking").
		SetWorldID("2").
		SetExits(map[string]int{}).
		Save(context.Background())
	if err != nil {
		t.Fatalf("failed to create test room: %v", err)
	}
	return room
}

// TestSeedGuildZonesCreatesPolicies verifies the three Denrique's Pizzeria
// zones are seeded with the ADR-0007 combat policies, and that absent rooms
// are tolerated: the seeder creates no rooms and leaves ghost membership
// empty (rooms 1418/1419/1420 link on the next run in a populated world).
func TestSeedGuildZonesCreatesPolicies(t *testing.T) {
	client := openGuildZoneDB(t, "guild_zones_seed")
	defer client.Close()

	if err := SeedGuildZones(client); err != nil {
		t.Fatalf("failed to seed guild zones: %v", err)
	}

	ctx := context.Background()
	for _, spec := range guildZoneSpecs {
		zone, err := client.Zone.Get(ctx, spec.ID)
		if err != nil {
			t.Fatalf("zone %s not seeded: %v", spec.ID, err)
		}
		if zone.CombatPolicy != spec.Policy {
			t.Errorf("zone %s policy = %q, want %q", spec.ID, zone.CombatPolicy, spec.Policy)
		}
		if zone.WorldID != spec.World {
			t.Errorf("zone %s world = %q, want %q", spec.ID, zone.WorldID, spec.World)
		}
		if len(zone.RoomIds) != 0 {
			t.Errorf("zone %s must keep empty room_ids when its rooms are absent, got %v", spec.ID, zone.RoomIds)
		}
	}

	rooms, err := client.Room.Query().All(ctx)
	if err != nil {
		t.Fatalf("failed to list rooms: %v", err)
	}
	if len(rooms) != 0 {
		t.Errorf("seeding must not create rooms, found %d", len(rooms))
	}
}

// TestLinkGuildZoneRoom verifies the two-way membership union — the zone id
// lands in room.zone_ids and the room id in zone.room_ids — that unrelated
// rooms stay untouched, and that re-linking does not grow either list.
func TestLinkGuildZoneRoom(t *testing.T) {
	client := openGuildZoneDB(t, "guild_zones_link")
	defer client.Close()
	ctx := context.Background()

	spec := guildZoneSpec{
		ID:     "denriques_pizzeria",
		Name:   "Denriques Pizzeria",
		World:  "2",
		Policy: "free",
		Color:  "#d97706",
	}
	if err := ensureGuildZone(ctx, client, spec); err != nil {
		t.Fatalf("ensureGuildZone failed: %v", err)
	}

	dining := createGuildTestRoom(t, client, "Dining Floor")
	office := createGuildTestRoom(t, client, "Back Office")

	if err := linkGuildZoneRoom(ctx, client, spec, dining.ID); err != nil {
		t.Fatalf("linkGuildZoneRoom failed: %v", err)
	}

	linked, err := client.Room.Get(ctx, dining.ID)
	if err != nil {
		t.Fatalf("failed to load linked room: %v", err)
	}
	if !slices.Contains(linked.ZoneIds, spec.ID) {
		t.Errorf("room %d zone_ids = %v, want %q", dining.ID, linked.ZoneIds, spec.ID)
	}
	zone, err := client.Zone.Get(ctx, spec.ID)
	if err != nil {
		t.Fatalf("failed to load zone: %v", err)
	}
	if !slices.Contains(zone.RoomIds, dining.ID) {
		t.Errorf("zone %s room_ids = %v, want %d", spec.ID, zone.RoomIds, dining.ID)
	}

	unlinked, err := client.Room.Get(ctx, office.ID)
	if err != nil {
		t.Fatalf("failed to load unrelated room: %v", err)
	}
	if len(unlinked.ZoneIds) != 0 {
		t.Errorf("unrelated room zone_ids = %v, want empty", unlinked.ZoneIds)
	}

	// Re-link is a no-op on both membership lists.
	if err := linkGuildZoneRoom(ctx, client, spec, dining.ID); err != nil {
		t.Fatalf("re-link failed: %v", err)
	}
	relRoom, _ := client.Room.Get(ctx, dining.ID)
	if len(relRoom.ZoneIds) != 1 {
		t.Errorf("re-link grew room.zone_ids: %v", relRoom.ZoneIds)
	}
	relZone, _ := client.Zone.Get(ctx, spec.ID)
	if len(relZone.RoomIds) != 1 {
		t.Errorf("re-link grew zone.room_ids: %v", relZone.RoomIds)
	}
}

// TestSeedGuildZonesIdempotentAndConverges runs the seeder twice — with a
// pre-existing zone whose policy drifted to "free" — and verifies the zone
// table neither grows nor keeps the drift.
func TestSeedGuildZonesIdempotentAndConverges(t *testing.T) {
	client := openGuildZoneDB(t, "guild_zones_idempotent")
	defer client.Close()
	ctx := context.Background()

	if _, err := client.Zone.Create().
		SetID("pizzeria_freezer").
		SetName("The Freezer").
		SetWorldID("2").
		SetMinLevel(1).
		SetCombatPolicy("free").
		Save(ctx); err != nil {
		t.Fatalf("failed to pre-create drifted zone: %v", err)
	}

	if err := SeedGuildZones(client); err != nil {
		t.Fatalf("first seed failed: %v", err)
	}
	if err := SeedGuildZones(client); err != nil {
		t.Fatalf("second seed failed: %v", err)
	}

	zones, err := client.Zone.Query().All(ctx)
	if err != nil {
		t.Fatalf("failed to list zones: %v", err)
	}
	if len(zones) != len(guildZoneSpecs) {
		t.Errorf("zone count = %d, want %d (seeder must be idempotent)", len(zones), len(guildZoneSpecs))
	}

	freezer, err := client.Zone.Get(ctx, "pizzeria_freezer")
	if err != nil {
		t.Fatalf("failed to load freezer zone: %v", err)
	}
	if freezer.CombatPolicy != "no_combat" {
		t.Errorf("freezer policy = %q, want no_combat (drift must converge)", freezer.CombatPolicy)
	}
}
