package routes

import (
	"context"
	"fmt"
	"testing"
	"time"

	_ "github.com/lib/pq"
	"github.com/stretchr/testify/require"
	"herbst-server/db"
	"herbst-server/repository"
)

// openZoneGateTestDB connects to the shared integration-test postgres or
// skips the test when it is unavailable (same contract as the main-package
// integration fixtures).
func openZoneGateTestDB(t *testing.T) *db.Client {
	t.Helper()
	client, err := db.Open("postgres", "host=localhost port=5432 user=herbst password=herbst_password dbname=herbst_mud sslmode=disable")
	if err != nil {
		t.Skipf("Skipping test - no database available: %v", err)
	}
	return client
}

// TestTryAttackZoneGate proves the ws chat attack/fight path refuses hostiles
// inside no_combat zones with the zone-named refusal line (ADR-0007 §2), and
// still resolves targets normally in free rooms (regression).
func TestTryAttackZoneGate(t *testing.T) {
	client := openZoneGateTestDB(t)
	defer client.Close()
	ctx := context.Background()
	repos := repository.NewContainer(client)
	suffix := fmt.Sprintf("wsgate%d", time.Now().UnixNano())

	zone, err := client.Zone.Create().
		SetID("wsgate_nc_" + suffix).
		SetName("Peaceful Hall " + suffix).
		SetWorldID("2").
		SetMinLevel(1).
		SetCombatPolicy("no_combat").
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.Zone.DeleteOneID(zone.ID).Exec(ctx) })

	room, err := client.Room.Create().
		SetName("Peaceful Room " + suffix).
		SetDescription("ws gate fixture room").
		SetWorldID("2").
		SetExits(map[string]int{}).
		SetPosZ(0).
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.Room.DeleteOneID(room.ID).Exec(ctx) })

	roomFree, err := client.Room.Create().
		SetName("Free Room " + suffix).
		SetDescription("ws gate fixture room").
		SetWorldID("2").
		SetExits(map[string]int{}).
		SetPosZ(0).
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.Room.DeleteOneID(roomFree.ID).Exec(ctx) })

	attacker, err := client.Character.Create().
		SetName("Gate Tester " + suffix).
		SetCurrentRoomId(room.ID).
		SetStartingRoomId(room.ID).
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.Character.DeleteOneID(attacker.ID).Exec(ctx) })

	// Link the peaceful zone into the room's zone_ids membership.
	_, err = client.Room.UpdateOneID(room.ID).SetZoneIds([]string{zone.ID}).Save(ctx)
	require.NoError(t, err)

	t.Run("refused in no_combat zone", func(t *testing.T) {
		// The gate fires before target lookup, so any target name is
		// refused with the zone-named line.
		refusal := tryAttack("anything", &WSConn{CharacterID: attacker.ID}, repos, client)
		require.Contains(t, refusal, "Combat is forbidden in")
		require.Contains(t, refusal, zone.Name)
	})

	t.Run("free zone still resolves the attack", func(t *testing.T) {
		rat, err := client.Character.Create().
			SetName("Rat " + suffix).
			SetIsNPC(true).
			SetCurrentRoomId(roomFree.ID).
			SetStartingRoomId(roomFree.ID).
			Save(ctx)
		require.NoError(t, err)
		t.Cleanup(func() { _ = client.Character.DeleteOneID(rat.ID).Exec(ctx) })

		_, err = client.Character.UpdateOneID(attacker.ID).
			SetCurrentRoomId(roomFree.ID).
			Save(ctx)
		require.NoError(t, err)

		result := tryAttack("rat", &WSConn{CharacterID: attacker.ID}, repos, client)
		require.Contains(t, result, "You attack")
		require.NotContains(t, result, "Combat is forbidden")

		after, getErr := client.Character.Get(ctx, rat.ID)
		require.NoError(t, getErr)
		require.Less(t, after.Hitpoints, 100)
	})
}
