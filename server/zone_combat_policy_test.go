package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"herbst-server/db"
	"herbst-server/repository"
	"herbst-server/service"
)

// policyContext is the ent context for this file's fixture helpers.
var policyContext = context.Background()

// policyFixtureID mints a unique id/suffix for fixture rows so repeated runs
// and parallel packages cannot collide on globally unique zone ids.
func policyFixtureID(prefix string) string {
	return fmt.Sprintf("%s_%d", prefix, time.Now().UnixNano())
}

// policyZone creates a zone fixture with a combat policy and registers cleanup.
func policyZone(t *testing.T, client *db.Client, id, name, worldID, policy string) *db.Zone {
	t.Helper()
	z, err := client.Zone.Create().
		SetID(id).
		SetName(name).
		SetWorldID(worldID).
		SetMinLevel(1).
		SetCombatPolicy(policy).
		Save(policyContext)
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = client.Zone.DeleteOneID(id).Exec(policyContext)
	})
	return z
}

// attachZoneToRoom unions a zone id into a room's zone_ids membership list.
func attachZoneToRoom(t *testing.T, client *db.Client, roomID int, zoneID string) {
	t.Helper()
	room, err := client.Room.Get(policyContext, roomID)
	require.NoError(t, err)
	for _, existing := range room.ZoneIds {
		if existing == zoneID {
			return
		}
	}
	_, err = client.Room.UpdateOneID(roomID).
		SetZoneIds(append(room.ZoneIds, zoneID)).
		Save(policyContext)
	require.NoError(t, err)
}

// policyChar creates a character fixture (player or NPC) and registers cleanup.
// No user id is set: these characters are driven by service calls and stub
// ws connections, not by HTTP identity flows.
func policyChar(t *testing.T, client *db.Client, name string, roomID int, isNPC bool) *db.Character {
	t.Helper()
	ch, err := client.Character.Create().
		SetName(name).
		SetIsNPC(isNPC).
		SetCurrentRoomId(roomID).
		SetStartingRoomId(roomID).
		Save(policyContext)
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = client.Character.DeleteOneID(ch.ID).Exec(policyContext)
	})
	return ch
}

// TestCombatAllowedHereResolution covers the ADR-0007 §1 policy resolution:
// most restrictive wins across a room's zone memberships; rooms without
// zones — or with zones whose rows are gone — resolve to free.
func TestCombatAllowedHereResolution(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	suffix := policyFixtureID("gate")
	world := "2"

	freeZone := policyZone(t, client, policyFixtureID("free_zone"), "Free Hall "+suffix, world, "free")
	practiceZone := policyZone(t, client, policyFixtureID("practice_zone"), "Sparring Hall "+suffix, world, "practice")
	noCombatZone := policyZone(t, client, policyFixtureID("no_combat_zone"), "Peaceful Hall "+suffix, world, "no_combat")

	roomFreeOnly := connectRoom(t, client, suffix, "Free Only", world, map[string]int{}, 0)
	roomFreeAndNoCombat := connectRoom(t, client, suffix, "Free And Peaceful", world, map[string]int{}, 0)
	roomPracticeAndFree := connectRoom(t, client, suffix, "Practice And Free", world, map[string]int{}, 0)

	attachZoneToRoom(t, client, roomFreeOnly.ID, freeZone.ID)
	attachZoneToRoom(t, client, roomFreeAndNoCombat.ID, freeZone.ID)
	attachZoneToRoom(t, client, roomFreeAndNoCombat.ID, noCombatZone.ID)
	attachZoneToRoom(t, client, roomPracticeAndFree.ID, practiceZone.ID)
	attachZoneToRoom(t, client, roomPracticeAndFree.ID, freeZone.ID)

	resident := policyChar(t, client, "Zone Visitor "+suffix, roomFreeAndNoCombat.ID, false)
	zonesRepo := repository.NewEntZoneRepo(client)
	roomsRepo := repository.NewEntRoomRepo(client)

	visitor := func() *db.Character {
		ch, err := client.Character.Get(policyContext, resident.ID)
		require.NoError(t, err)
		return ch
	}

	t.Run("most restrictive wins across zones", func(t *testing.T) {
		policy, reason, err := service.CombatAllowedHere(policyContext, roomsRepo, zonesRepo, visitor())
		require.NoError(t, err)
		// The room belongs to a free zone and a no_combat zone:
		// the peaceful zone decides; reason names the deciding zone and
		// callers render the refusal via CombatZoneRefusalMessage.
		require.Equal(t, service.CombatPolicyNoCombat, policy)
		require.Equal(t, noCombatZone.Name, reason)
		require.Contains(t, service.CombatZoneRefusalMessage(reason), "Combat is forbidden in")
	})

	t.Run("practice beats free", func(t *testing.T) {
		_, err := client.Character.UpdateOneID(resident.ID).
			SetCurrentRoomId(roomPracticeAndFree.ID).
			Save(policyContext)
		require.NoError(t, err)
		policy, reason, err := service.CombatAllowedHere(policyContext, roomsRepo, zonesRepo, visitor())
		require.NoError(t, err)
		require.Equal(t, service.CombatPolicyPractice, policy)
		// The winning zone's name is returned as the deciding reason.
		require.Equal(t, practiceZone.Name, reason)
	})

	t.Run("free when only a free zone applies", func(t *testing.T) {
		_, err := client.Character.UpdateOneID(resident.ID).
			SetCurrentRoomId(roomFreeOnly.ID).
			Save(policyContext)
		require.NoError(t, err)
		policy, reason, err := service.CombatAllowedHere(policyContext, roomsRepo, zonesRepo, visitor())
		require.NoError(t, err)
		require.Equal(t, service.CombatPolicyFree, policy)
		require.Equal(t, "", reason)
	})

	t.Run("no zones means free", func(t *testing.T) {
		roomNoZones := connectRoom(t, client, suffix, "Unzoned", world, map[string]int{}, 0)
		_, err := client.Character.UpdateOneID(resident.ID).
			SetCurrentRoomId(roomNoZones.ID).
			Save(policyContext)
		require.NoError(t, err)
		policy, reason, err := service.CombatAllowedHere(policyContext, roomsRepo, zonesRepo, visitor())
		require.NoError(t, err)
		require.Equal(t, service.CombatPolicyFree, policy)
		require.Equal(t, "", reason)
	})
}

// TestCombatApplyDamageZoneRefusal proves the damage chokepoint refuses
// player-inflicted combat (chip, ability, and enemy-turn all land there)
// inside no_combat zones while free zones behave as before.
func TestCombatApplyDamageZoneRefusal(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	suffix := policyFixtureID("dmg")
	world := "2"

	noCombatZone := policyZone(t, client, policyFixtureID("no_combat_zone"), "Peaceful Hall "+suffix, world, "no_combat")
	roomNoCombat := connectRoom(t, client, suffix, "Peaceful Room", world, map[string]int{}, 0)
	attachZoneToRoom(t, client, roomNoCombat.ID, noCombatZone.ID)
	roomFree := connectRoom(t, client, suffix, "Free Room", world, map[string]int{}, 0)

	attacker := policyChar(t, client, "Zone Brawler "+suffix, roomNoCombat.ID, false)
	victimNPC := policyChar(t, client, "Peaceful Ooze "+suffix, roomNoCombat.ID, true)

	repos := repository.NewContainer(client)
	svc := service.NewContainer(client, repos, slog.Default())

	t.Run("refused with zone-named error in no_combat zone", func(t *testing.T) {
		_, err := svc.Combat.ApplyDamage(policyContext, attacker.ID, victimNPC.ID, 10)
		require.Error(t, err)
		var zoneErr *service.CombatNotAllowedError
		require.True(t, errors.As(err, &zoneErr))
		require.Contains(t, err.Error(), "Combat is forbidden in")
		require.Contains(t, err.Error(), noCombatZone.Name)
		// The victim is untouched.
		after, getErr := client.Character.Get(policyContext, victimNPC.ID)
		require.NoError(t, getErr)
		require.Equal(t, 100, after.Hitpoints)
	})

	t.Run("free zone still applies damage", func(t *testing.T) {
		_, err := client.Character.UpdateOneID(attacker.ID).
			SetCurrentRoomId(roomFree.ID).
			Save(policyContext)
		require.NoError(t, err)
		_, err = client.Character.UpdateOneID(victimNPC.ID).
			SetCurrentRoomId(roomFree.ID).
			Save(policyContext)
		require.NoError(t, err)
		result, err := svc.Combat.ApplyDamage(policyContext, attacker.ID, victimNPC.ID, 10)
		require.NoError(t, err)
		require.Equal(t, 90, result.HP)
		require.False(t, result.Defeated)
	})
}

// TestDamageRouteZoneConflictHTTP verifies the REST damage endpoint maps
// zone-policy refusals to 409 with the zone-named message, and stays 200 in
// free rooms (regression).
func TestDamageRouteZoneConflictHTTP(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	router := setupTestRouter(client)
	token := adminToken()
	suffix := policyFixtureID("http")
	world := "2"

	noCombatZone := policyZone(t, client, policyFixtureID("no_combat_zone"), "Peaceful Hall "+suffix, world, "no_combat")
	roomNoCombat := connectRoom(t, client, suffix, "Peaceful Room", world, map[string]int{}, 0)
	attachZoneToRoom(t, client, roomNoCombat.ID, noCombatZone.ID)
	roomFree := connectRoom(t, client, suffix, "Free Room", world, map[string]int{}, 0)

	attacker := policyChar(t, client, "HTTP Brawler "+suffix, roomNoCombat.ID, false)
	target := policyChar(t, client, "HTTP Ooze "+suffix, roomNoCombat.ID, true)

	damagePost := func(t *testing.T, targetID int, damage int) *httptest.ResponseRecorder {
		t.Helper()
		body, err := json.Marshal(map[string]any{
			"damage":      damage,
			"attacker_id": attacker.ID,
		})
		require.NoError(t, err)
		req, err := http.NewRequest(http.MethodPost,
			fmt.Sprintf("/characters/%d/damage", targetID), bytes.NewBuffer(body))
		require.NoError(t, err)
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp := httptest.NewRecorder()
		router.ServeHTTP(resp, req)
		return resp
	}

	t.Run("409 conflict names the zone", func(t *testing.T) {
		resp := damagePost(t, target.ID, 1)
		require.Equal(t, http.StatusConflict, resp.Code, resp.Body.String())
		require.Contains(t, resp.Body.String(), "Combat is forbidden in")
		require.Contains(t, resp.Body.String(), noCombatZone.Name)
	})

	t.Run("200 in a free zone (regression)", func(t *testing.T) {
		// The ApplyDamage gate reads the attacker's room: move both
		// fighters out of the peaceful zone.
		_, err := client.Character.UpdateOneID(attacker.ID).
			SetCurrentRoomId(roomFree.ID).
			Save(policyContext)
		require.NoError(t, err)
		_, err = client.Character.UpdateOneID(target.ID).
			SetCurrentRoomId(roomFree.ID).
			Save(policyContext)
		require.NoError(t, err)
		resp := damagePost(t, target.ID, 1)
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
	})
}

// TestZonePolicyFieldsRoundtrip covers combat_policy validation and the
// required_faction set/clear roundtrip through the repo.
func TestZonePolicyFieldsRoundtrip(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	zonesRepo := repository.NewEntZoneRepo(client)
	id := policyFixtureID("policy_zone")

	faction := 80
	created, err := zonesRepo.Create(policyContext, repository.CreateZoneInput{
		ID:              id,
		WorldID:         "2",
		Name:            "Policy Roundtrip " + fmt.Sprint(time.Now().UnixNano()),
		MinLevel:        1,
		CombatPolicy:    "no_combat",
		RequiredFaction: &faction,
	})
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = client.Zone.DeleteOneID(id).Exec(policyContext)
	})
	require.Equal(t, "no_combat", created.CombatPolicy)
	require.NotNil(t, created.RequiredFaction)
	require.Equal(t, 80, *created.RequiredFaction)

	// Policy update roundtrip.
	updatedPolicy := "practice"
	_, err = zonesRepo.Update(policyContext, id, repository.ZoneUpdates{CombatPolicy: &updatedPolicy})
	require.NoError(t, err)
	after, err := zonesRepo.Get(policyContext, id)
	require.NoError(t, err)
	require.Equal(t, "practice", after.CombatPolicy)

	// required_faction 0 clears the gate.
	cleared := 0
	_, err = zonesRepo.Update(policyContext, id, repository.ZoneUpdates{RequiredFaction: &cleared})
	require.NoError(t, err)
	after, err = zonesRepo.Get(policyContext, id)
	require.NoError(t, err)
	require.Nil(t, after.RequiredFaction)
}

// TestZonePolicyValidation covers the service-level validation of the new
// zone fields on create and update.
func TestZonePolicyValidation(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	svc := service.NewZoneService(repository.NewEntZoneRepo(client), nil)
	id := policyFixtureID("invalid_policy")

	t.Run("invalid combat_policy rejected on create", func(t *testing.T) {
		_, err := svc.CreateZone(policyContext, repository.CreateZoneInput{
			ID:           id,
			WorldID:      "2",
			Name:         "Bad Policy " + fmt.Sprint(time.Now().UnixNano()),
			CombatPolicy: "chaos",
		})
		require.Error(t, err)
		require.Contains(t, err.Error(), "combat_policy must be one of")
	})

	t.Run("invalid combat_policy rejected on update", func(t *testing.T) {
		id := policyFixtureID("update_policy")
		_, err := svc.CreateZone(policyContext, repository.CreateZoneInput{
			ID:      id,
			WorldID: "2",
			Name:    "Update Policy " + fmt.Sprint(time.Now().UnixNano()),
		})
		require.NoError(t, err)
		t.Cleanup(func() {
			_ = client.Zone.DeleteOneID(id).Exec(policyContext)
		})
		bad := "chaos"
		_, err = svc.UpdateZone(policyContext, id, repository.ZoneUpdates{CombatPolicy: &bad})
		require.Error(t, err)
		good := "no_combat"
		_, err = svc.UpdateZone(policyContext, id, repository.ZoneUpdates{CombatPolicy: &good})
		require.NoError(t, err)
		after, getErr := client.Zone.Get(policyContext, id)
		require.NoError(t, getErr)
		require.Equal(t, "no_combat", after.CombatPolicy)
	})
}
