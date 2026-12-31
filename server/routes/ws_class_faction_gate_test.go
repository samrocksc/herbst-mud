package routes

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"herbst-server/db/character"
	"herbst-server/db/characterfaction"
	"herbst-server/repository"
)

// TestTryMoveClassFactionGate proves the movement gate opens for a class
// whose name matches the zone's required_faction (defense-in-depth for #470,
// e.g. class pizza_chef -> faction pizza_chef), and still refuses a
// non-matching class without a membership row.
func TestTryMoveClassFactionGate(t *testing.T) {
	client := openZoneGateTestDB(t)
	// Registered first so it runs LAST, after the fixture cleanup below.
	t.Cleanup(func() { client.Close() })
	ctx := context.Background()
	repos := repository.NewContainer(client)
	suffix := fmt.Sprintf("t470%d", time.Now().UnixNano())
	class := "chefclass" + suffix

	faction, err := client.Faction.Create().
		SetName(class).
		SetDisplayName("Chef Class " + suffix).
		SetWorldID("2").
		Save(ctx)
	require.NoError(t, err)

	zone, err := client.Zone.Create().
		SetID("t470_gate_" + suffix).
		SetName("Guild Hall " + suffix).
		SetWorldID("2").
		SetMinLevel(1).
		SetRequiredFaction(faction.ID).
		Save(ctx)
	require.NoError(t, err)

	startRoom, err := client.Room.Create().
		SetName("Outside " + suffix).
		SetDescription("gate fixture room").
		SetWorldID("2").
		SetExits(map[string]int{}).
		SetPosZ(0).
		Save(ctx)
	require.NoError(t, err)

	destRoom, err := client.Room.Create().
		SetName("Guild Inside " + suffix).
		SetDescription("gate fixture room").
		SetWorldID("2").
		SetExits(map[string]int{}).
		SetPosZ(0).
		Save(ctx)
	require.NoError(t, err)
	_, err = client.Room.UpdateOneID(destRoom.ID).SetZoneIds([]string{zone.ID}).Save(ctx)
	require.NoError(t, err)
	_, err = client.Room.UpdateOneID(startRoom.ID).SetExits(map[string]int{"north": destRoom.ID}).Save(ctx)
	require.NoError(t, err)

	charIDs := make([]int, 0, 3)
	mkChar := func(t *testing.T, name, charClass string) int {
		t.Helper()
		ch, err := client.Character.Create().
			SetName(name + " " + suffix).
			SetClass(charClass).
			SetCurrentWorld("2").
			SetCurrentRoomId(startRoom.ID).
			SetStartingRoomId(startRoom.ID).
			Save(ctx)
		require.NoError(t, err)
		charIDs = append(charIDs, ch.ID)
		return ch.ID
	}
	wsFor := func(charID int) *WSConn {
		return &WSConn{CharacterID: charID, Send: make(chan ServerMessage, 32), done: make(chan struct{})}
	}
	roomOf := func(t *testing.T, charID int) int {
		t.Helper()
		ch, err := client.Character.Get(ctx, charID)
		require.NoError(t, err)
		return ch.CurrentRoomId
	}

	t.Run("class matching faction name moves without a membership row", func(t *testing.T) {
		charID := mkChar(t, "ClassChef", class)
		out := tryMove("north", wsFor(charID), repos, client)
		require.NotContains(t, out, "not allowed")
		require.Equal(t, destRoom.ID, roomOf(t, charID))
	})

	t.Run("non-matching class without membership is refused", func(t *testing.T) {
		charID := mkChar(t, "ClassOther", "someoneelse"+suffix)
		wsc := wsFor(charID)
		out := tryMove("north", wsc, repos, client)
		// tryMove returns "" after sending the refusal event.
		require.Equal(t, "", out)
		require.Equal(t, startRoom.ID, roomOf(t, charID))
		refused := false
		for len(wsc.Send) > 0 {
			msg := <-wsc.Send
			if msg.Type == MsgRefusal && msg.Kind == "refusal" && msg.Text == "You are not allowed in this area" && msg.Room == destRoom.ID {
				refused = true
			}
		}
		require.True(t, refused, "expected a refusal event for the gated room")
	})

	t.Run("membership row still authorises any class", func(t *testing.T) {
		charID := mkChar(t, "ClassMember", "someoneelse"+suffix)
		cf, err := repos.CharacterFaction.Create(ctx, charID, faction.ID, 0)
		require.NoError(t, err)
		t.Cleanup(func() { _ = client.CharacterFaction.DeleteOneID(cf.ID).Exec(ctx) })
		out := tryMove("north", wsFor(charID), repos, client)
		require.NotContains(t, out, "not allowed")
		require.Equal(t, destRoom.ID, roomOf(t, charID))
	})

	t.Cleanup(func() {
		for _, id := range charIDs {
			_, _ = client.CharacterFaction.Delete().
				Where(characterfaction.HasCharacterWith(character.ID(id))).Exec(ctx)
			_ = client.Character.DeleteOneID(id).Exec(ctx)
		}
		_, _ = client.Room.UpdateOneID(startRoom.ID).SetExits(map[string]int{}).Save(ctx)
		_, _ = client.Room.UpdateOneID(destRoom.ID).SetZoneIds([]string{}).Save(ctx)
		_ = client.Room.DeleteOneID(destRoom.ID).Exec(ctx)
		_ = client.Room.DeleteOneID(startRoom.ID).Exec(ctx)
		_ = client.Zone.DeleteOneID(zone.ID).Exec(ctx)
		_ = client.Faction.DeleteOneID(faction.ID).Exec(ctx)
	})
}
