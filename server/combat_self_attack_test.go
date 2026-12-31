package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/require"
	"herbst-server/repository"
	"herbst-server/service"
)

// Self-attack regression (issue #468): a character must never be able to
// damage themselves — neither through the service layer nor the REST damage
// endpoint. No HP change, no defeat side effects.

func TestApplyDamageSelfAttackRefused(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	suffix := policyFixtureID("selfdmg")
	world := "2"

	room := connectRoom(t, client, suffix, "Self Attack Room", world, map[string]int{}, 0)
	attacker := policyChar(t, client, "Self Striker "+suffix, room.ID, false)

	repos := repository.NewContainer(client)
	svc := service.NewContainer(client, repos, slog.Default())

	_, err := svc.Combat.ApplyDamage(policyContext, attacker.ID, attacker.ID, 10)
	require.Error(t, err)
	require.True(t, errors.Is(err, service.ErrSelfAttack), "expected ErrSelfAttack, got %v", err)

	after, getErr := client.Character.Get(policyContext, attacker.ID)
	require.NoError(t, getErr)
	require.Equal(t, 100, after.Hitpoints, "self attack must not change HP")
}

func TestDamageRouteSelfAttackHTTP(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	router := setupTestRouter(client)
	token := adminToken()
	suffix := policyFixtureID("selfhttp")
	world := "2"

	room := connectRoom(t, client, suffix, "Self Attack HTTP Room", world, map[string]int{}, 0)
	attacker := policyChar(t, client, "HTTP Self Striker "+suffix, room.ID, false)

	body, err := json.Marshal(map[string]any{
		"damage":      5,
		"attacker_id": attacker.ID,
	})
	require.NoError(t, err)
	req, err := http.NewRequest(http.MethodPost,
		fmt.Sprintf("/characters/%d/damage", attacker.ID), bytes.NewBuffer(body))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)

	require.Equal(t, http.StatusBadRequest, resp.Code, resp.Body.String())
	require.Contains(t, resp.Body.String(), "you cannot attack yourself")

	after, getErr := client.Character.Get(policyContext, attacker.ID)
	require.NoError(t, getErr)
	require.Equal(t, 100, after.Hitpoints, "self attack must not change HP")
}
