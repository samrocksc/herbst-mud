package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"herbst-server/db"
	"herbst-server/db/systemlog"
)

// connectJWTSecret matches the JWT secret setupTestRouter configures, so
// tokens signed with it validate inside the router.
const connectJWTSecret = "test-secret-key-for-integration-tests"

// connectContext is the ent context for the fixture's direct DB helpers.
var connectContext = context.Background()

// openConnectTestDB connects to the shared integration-test postgres or skips
// the test when it is unavailable.
func openConnectTestDB(t *testing.T) *db.Client {
	t.Helper()
	client, err := db.Open("postgres", "host=localhost port=5432 user=herbst password=herbst_password dbname=herbst_mud sslmode=disable")
	if err != nil {
		t.Skipf("Skipping test - no database available: %v", err)
	}
	return client
}

// connectRoom mints a fixture room and registers its deletion for cleanup.
func connectRoom(t *testing.T, client *db.Client, suffix, name, worldID string, exits map[string]int, posZ int) *db.Room {
	t.Helper()
	room, err := client.Room.Create().
		SetName(name + " " + suffix).
		SetDescription("Connect fixture room " + suffix).
		SetWorldID(worldID).
		SetExits(exits).
		SetPosZ(posZ).
		Save(connectContext)
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = client.Room.DeleteOneID(room.ID).Exec(connectContext)
	})
	return room
}

// postConnect issues an authenticated POST /api/exits/connect request.
func postConnect(t *testing.T, router http.Handler, token string, payload []byte) *httptest.ResponseRecorder {
	t.Helper()
	req, err := http.NewRequest("POST", "/api/exits/connect", bytes.NewBuffer(payload))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)
	return resp
}

// postConnectBody marshals a JSON body and connects.
func postConnectBody(t *testing.T, router http.Handler, token string, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	payload, err := json.Marshal(body)
	require.NoError(t, err)
	return postConnect(t, router, token, payload)
}

// roomExits fetches a room's current exits for direct-DB assertions.
func roomExits(t *testing.T, client *db.Client, roomID int) map[string]int {
	t.Helper()
	room, err := client.Room.Get(connectContext, roomID)
	require.NoError(t, err)
	return room.Exits
}

// linkedRoomsFor returns the room.linked audit rows recorded for a fixture.
func linkedRoomsFor(t *testing.T, client *db.Client, suffix string) []*db.SystemLog {
	t.Helper()
	rows, err := client.SystemLog.Query().
		Where(systemlog.Action("room.linked"), systemlog.DetailsContains(suffix)).
		All(connectContext)
	require.NoError(t, err)
	return rows
}

// TestExitsConnect exercises POST /api/exits/connect guard rails and the
// connect happy paths: auth (401/403), validation (400), missing rooms
// (404), slot conflicts (409, one-way escape hatch), and the bidirectional
// write with its room.linked audit row.
func TestExitsConnect(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	router := setupTestRouter(client)

	admin := adminToken()
	playerToken, err := generateTokenWithSecret(999, "connect_player@example.com", false, connectJWTSecret)
	require.NoError(t, err)
	// Signing secret must match what AuthMiddleware will validate with.
	os.Setenv("JWT_SECRET", connectJWTSecret)

	suffix := fmt.Sprintf("exits%d", time.Now().UnixNano())

	t.Run("401 without a bearer token", func(t *testing.T) {
		resp := postConnectBody(t, router, "", map[string]any{
			"sourceRoomId": 1, "direction": "north", "targetRoomId": 2,
		})
		require.Equal(t, http.StatusUnauthorized, resp.Code, resp.Body.String())
	})

	t.Run("403 for a non-admin token", func(t *testing.T) {
		resp := postConnectBody(t, router, playerToken, map[string]any{
			"sourceRoomId": 1, "direction": "north", "targetRoomId": 2,
		})
		require.Equal(t, http.StatusForbidden, resp.Code, resp.Body.String())
	})

	t.Run("400 malformed body", func(t *testing.T) {
		resp := postConnect(t, router, admin, []byte("{not json"))
		require.Equal(t, http.StatusBadRequest, resp.Code, resp.Body.String())
	})

	t.Run("400 missing required fields", func(t *testing.T) {
		resp := postConnect(t, router, admin, []byte("{}"))
		require.Equal(t, http.StatusBadRequest, resp.Code, resp.Body.String())
	})

	t.Run("400 invalid direction", func(t *testing.T) {
		source := connectRoom(t, client, suffix, "Direction Room", "2", map[string]int{}, 0)
		target := connectRoom(t, client, suffix, "Target Room", "2", map[string]int{}, 0)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "banana", "targetRoomId": target.ID,
		})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "invalid direction")
		require.Empty(t, roomExits(t, client, source.ID))
	})

	t.Run("400 self connect", func(t *testing.T) {
		source := connectRoom(t, client, suffix, "Self Loop", "2", map[string]int{}, 0)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "north", "targetRoomId": source.ID,
		})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "same room")
	})

	t.Run("400 cross-world target", func(t *testing.T) {
		source := connectRoom(t, client, suffix, "World Two Room", "2", map[string]int{}, 0)
		target := connectRoom(t, client, suffix, "World Fifteen Room", "15", map[string]int{}, 0)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "east", "targetRoomId": target.ID,
		})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "different worlds")
		require.Empty(t, roomExits(t, client, source.ID))
	})

	t.Run("404 unknown source and target", func(t *testing.T) {
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": 99999999, "direction": "north", "targetRoomId": 1,
		})
		require.Equal(t, http.StatusNotFound, resp.Code)
		require.Contains(t, resp.Body.String(), "source room")

		known := connectRoom(t, client, suffix, "Known Room", "2", map[string]int{}, 0)
		resp = postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": known.ID, "direction": "north", "targetRoomId": 99999999,
		})
		require.Equal(t, http.StatusNotFound, resp.Code)
		require.Contains(t, resp.Body.String(), "target room")
	})

	t.Run("409 occupied source slot names the current target", func(t *testing.T) {
		current := connectRoom(t, client, suffix, "Current Occupant", "2", map[string]int{}, 0)
		source := connectRoom(t, client, suffix, "Blocked Source", "2", map[string]int{"north": current.ID}, 0)
		target := connectRoom(t, client, suffix, "Blocked Target", "2", map[string]int{}, 0)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "north", "targetRoomId": target.ID,
		})
		require.Equal(t, http.StatusConflict, resp.Code)
		require.Contains(t, resp.Body.String(), fmt.Sprintf("exits north to room %d", current.ID))
		// No silent overwrite: the source slot still points at the original.
		require.Equal(t, current.ID, roomExits(t, client, source.ID)["north"])
		require.Empty(t, roomExits(t, client, target.ID))
	})

	t.Run("409 occupied reciprocal slot unless one-way", func(t *testing.T) {
		recipSuffix := suffix + "recip"
		other := connectRoom(t, client, recipSuffix, "Reciprocal Occupant", "2", map[string]int{}, 0)
		source := connectRoom(t, client, recipSuffix, "Reciprocal Source", "2", map[string]int{}, 0)
		target := connectRoom(t, client, recipSuffix, "Reciprocal Target", "2", map[string]int{"south": other.ID}, 0)

		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "north", "targetRoomId": target.ID,
		})
		require.Equal(t, http.StatusConflict, resp.Code)
		require.Contains(t, resp.Body.String(), fmt.Sprintf("already exits %s to room %d", "south", other.ID))
		require.Empty(t, roomExits(t, client, source.ID))

		// One-way mode skips the reciprocal check and writes only the source.
		resp = postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "north", "targetRoomId": target.ID, "oneWay": true,
		})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, target.ID, roomExits(t, client, source.ID)["north"])
		require.Equal(t, other.ID, roomExits(t, client, target.ID)["south"])
		// The one-way link is audited too; remove its rows so later subtests
		// counting the shared prefix are not polluted.
		t.Cleanup(func() {
			for _, row := range linkedRoomsFor(t, client, recipSuffix) {
				_ = client.SystemLog.DeleteOneID(row.ID).Exec(connectContext)
			}
		})
	})

	t.Run("200 bidirectional happy path with audit row", func(t *testing.T) {
		bidiSuffix := suffix + "bidi"
		source := connectRoom(t, client, bidiSuffix, "Happy Source", "2", map[string]int{}, 0)
		target := connectRoom(t, client, bidiSuffix, "Happy Target", "2", map[string]int{}, 0)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "east", "targetRoomId": target.ID,
		})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())

		var parsed struct {
			Source struct {
				ID    int            `json:"id"`
				Exits map[string]int `json:"exits"`
			} `json:"source"`
			Target struct {
				ID    int            `json:"id"`
				Exits map[string]int `json:"exits"`
			} `json:"target"`
		}
		require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &parsed))
		require.Equal(t, target.ID, parsed.Source.Exits["east"])
		require.Equal(t, source.ID, parsed.Target.Exits["west"])
		// Both writes persisted.
		require.Equal(t, target.ID, roomExits(t, client, source.ID)["east"])
		require.Equal(t, source.ID, roomExits(t, client, target.ID)["west"])

		rows := linkedRoomsFor(t, client, bidiSuffix)
		require.Len(t, rows, 1)
		var audit struct {
			Message      string `json:"message"`
			AdminEmail   string `json:"admin_email"`
			SourceRoomID int    `json:"source_room_id"`
			Direction    string `json:"direction"`
			TargetRoomID int    `json:"target_room_id"`
		}
		require.NoError(t, json.Unmarshal([]byte(rows[0].Details), &audit))
		require.Equal(t, source.ID, audit.SourceRoomID)
		require.Equal(t, target.ID, audit.TargetRoomID)
		require.Equal(t, "east", audit.Direction)
		require.Equal(t, "admin@example.com", audit.AdminEmail)
		require.Contains(t, audit.Message,
			fmt.Sprintf("admin admin@example.com linked room %d (Happy Source %s) dir east → room %d (Happy Target %s)", source.ID, bidiSuffix, target.ID, bidiSuffix))
		t.Cleanup(func() {
			for _, row := range rows {
				_ = client.SystemLog.DeleteOneID(row.ID).Exec(connectContext)
			}
		})
	})

	t.Run("200 one-way leaves the target slot untouched", func(t *testing.T) {
		source := connectRoom(t, client, suffix, "OneWay Source", "2", map[string]int{}, 0)
		target := connectRoom(t, client, suffix, "OneWay Target", "2", map[string]int{}, 1)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": source.ID, "direction": "up", "targetRoomId": target.ID, "oneWay": true,
		})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, target.ID, roomExits(t, client, source.ID)["up"])
		require.Empty(t, roomExits(t, client, target.ID))
	})

	t.Run("200 completes a half-link without conflict", func(t *testing.T) {
		source := connectRoom(t, client, suffix, "HalfLink Source", "2", map[string]int{}, 0)
		target := connectRoom(t, client, suffix, "HalfLink Target", "2", map[string]int{"west": source.ID}, 0)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": target.ID, "direction": "east", "targetRoomId": source.ID,
		})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		// The half-written east side is a compatible no-op; the missing
		// reciprocal west on the other room gets written.
		require.Equal(t, source.ID, roomExits(t, client, target.ID)["east"])
		require.Equal(t, source.ID, roomExits(t, client, target.ID)["west"])
		require.Equal(t, target.ID, roomExits(t, client, source.ID)["west"])
	})
}
