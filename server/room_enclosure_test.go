package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"herbst-server/db"
	"herbst-server/db/systemlog"
)

// enclosureContext is the ent context for the enclosure fixture helpers.
var enclosureContext = context.Background()

// interiorRoom mints a room already nested inside parentID (a direct write,
// bypassing service validation) and registers its deletion for cleanup.
func interiorRoom(t *testing.T, client *db.Client, suffix, name, worldID string, parentID int) *db.Room {
	t.Helper()
	room, err := client.Room.Create().
		SetName(name + " " + suffix).
		SetDescription("Enclosure fixture interior").
		SetWorldID(worldID).
		SetExits(map[string]int{}).
		SetParentRoomID(parentID).
		Save(enclosureContext)
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = client.Room.DeleteOneID(room.ID).Exec(enclosureContext)
	})
	return room
}

// postRoomBody POSTs a room-create payload to /api/rooms scoped to worldID.
func postRoomBody(t *testing.T, router http.Handler, token, worldID string, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	payload, err := json.Marshal(body)
	require.NoError(t, err)
	req, err := http.NewRequest("POST", "/api/rooms?world_id="+worldID, bytes.NewBuffer(payload))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)
	return resp
}

// putRoomBody PUTs a room-update payload to /api/rooms/:id.
func putRoomBody(t *testing.T, router http.Handler, token string, roomID int, body map[string]any) *httptest.ResponseRecorder {
	t.Helper()
	payload, err := json.Marshal(body)
	require.NoError(t, err)
	req, err := http.NewRequest(http.MethodPut, fmt.Sprintf("/api/rooms/%d", roomID), bytes.NewBuffer(payload))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)
	return resp
}

// enclosureAuditRows returns the room.enclosure audit rows whose details
// mention suffix.
func enclosureAuditRows(t *testing.T, client *db.Client, suffix string) []*db.SystemLog {
	t.Helper()
	rows, err := client.SystemLog.Query().
		Where(systemlog.Action("room.enclosure"), systemlog.DetailsContains(suffix)).
		All(enclosureContext)
	require.NoError(t, err)
	return rows
}

// deleteAuditRows removes audit rows created during a subtest.
func deleteAuditRows(client *db.Client, rows []*db.SystemLog) {
	for _, row := range rows {
		_ = client.SystemLog.DeleteOneID(row.ID).Exec(enclosureContext)
	}
}

// enclosureAuditDetails decodes one room.enclosure audit row's details.
type enclosureAuditDetails struct {
	Message              string `json:"message"`
	AdminEmail           string `json:"admin_email"`
	RoomID               int    `json:"room_id"`
	RoomName             string `json:"room_name"`
	Operation            string `json:"operation"`
	ParentRoomID         int    `json:"parent_room_id"`
	ParentRoomName       string `json:"parent_room_name"`
	PreviousParentRoomID int    `json:"previous_parent_room_id"`
}

// roomParentOf fetches a room's enclosure parent id (0 when outside plane).
func roomParentOf(t *testing.T, client *db.Client, roomID int) int {
	t.Helper()
	room, err := client.Room.Get(enclosureContext, roomID)
	require.NoError(t, err)
	if room.ParentRoomID == nil {
		return 0
	}
	return *room.ParentRoomID
}

// TestRoomEnclosures exercises the ADR-0008 enclosure API: create
// inside/outside, move-in/out/idempotent PUTs, depth/cycle/cross-world
// refusals (400 naming the rule), interior listing, cascade delete, the
// connect-tool boundary (409 naming the entry-room convention) and the
// room.enclosure audit rows.
func TestRoomEnclosures(t *testing.T) {
	client := openConnectTestDB(t)
	defer client.Close()
	router := setupTestRouter(client)

	admin := adminToken()
	suffix := fmt.Sprintf("encl%d", time.Now().UnixNano())

	t.Run("201 create inside an enclosure with room.enclosure audit", func(t *testing.T) {
		s := suffix + "crin"
		entry := connectRoom(t, client, s, "Enclosure Entry", "2", map[string]int{}, 0)
		resp := postRoomBody(t, router, admin, "2", map[string]any{
			"name":           "Enclosed Room " + s,
			"description":    "created inside an enclosure",
			"parent_room_id": entry.ID,
		})
		require.Equal(t, http.StatusCreated, resp.Code, resp.Body.String())

		var created struct {
			ID           int    `json:"id"`
			Name         string `json:"name"`
			ParentRoomID *int   `json:"parent_room_id"`
			WorldID      string `json:"world_id"`
		}
		require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &created))
		require.NotNil(t, created.ParentRoomID)
		require.Equal(t, entry.ID, *created.ParentRoomID)
		require.Equal(t, "2", created.WorldID)

		rows := enclosureAuditRows(t, client, s)
		require.Len(t, rows, 1)
		var audit enclosureAuditDetails
		require.NoError(t, json.Unmarshal([]byte(rows[0].Details), &audit))
		require.Equal(t, "set", audit.Operation)
		require.Equal(t, created.ID, audit.RoomID)
		require.Equal(t, entry.ID, audit.ParentRoomID)
		require.Equal(t, 0, audit.PreviousParentRoomID)
		require.Equal(t, "admin@example.com", audit.AdminEmail)
		require.Contains(t, audit.Message, fmt.Sprintf("set enclosure parent of room %d", created.ID))
		t.Cleanup(func() { deleteAuditRows(client, rows) })
	})

	t.Run("201 create outside leaves parent_room_id unset and audits nothing", func(t *testing.T) {
		s := suffix + "crout"
		resp := postRoomBody(t, router, admin, "2", map[string]any{
			"name":           "Outdoor Room " + s,
			"description":    "no enclosure",
			"parent_room_id": 0,
		})
		require.Equal(t, http.StatusCreated, resp.Code, resp.Body.String())
		var created struct {
			ID           int  `json:"id"`
			ParentRoomID *int `json:"parent_room_id"`
		}
		require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &created))
		require.Nil(t, created.ParentRoomID)
		t.Cleanup(func() {
			_ = client.Room.DeleteOneID(created.ID).Exec(enclosureContext)
		})
		require.Empty(t, enclosureAuditRows(t, client, s))
	})

	t.Run("400 unknown parent room", func(t *testing.T) {
		resp := postRoomBody(t, router, admin, "2", map[string]any{
			"name":           "Orphan Attempt " + suffix,
			"description":    "unknown parent",
			"parent_room_id": 99999999,
		})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "enclosure parent room not found")
	})

	t.Run("400 cross-world parent names the shared-world rule", func(t *testing.T) {
		parent := connectRoom(t, client, suffix, "World Two Parent", "2", map[string]int{}, 0)
		resp := postRoomBody(t, router, admin, "15", map[string]any{
			"name":           "World Fifteen Child " + suffix,
			"description":    "cross-world enclosure",
			"parent_room_id": parent.ID,
		})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "cannot cross worlds")
	})

	t.Run("400 parent beyond the 2-level chain exceeds the depth limit", func(t *testing.T) {
		s := suffix + "depth"
		entry := connectRoom(t, client, s, "Depth Entry", "2", map[string]int{}, 0)
		mid := interiorRoom(t, client, s, "Depth Mid", "2", entry.ID)
		deep := interiorRoom(t, client, s, "Depth Deep", "2", mid.ID)
		resp := postRoomBody(t, router, admin, "2", map[string]any{
			"name":           "Deeper-than Allowed " + s,
			"description":    "third nesting level",
			"parent_room_id": deep.ID,
		})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "enclosure nesting exceeds 2 levels")
	})

	t.Run("200 move into an enclosure persists parent and audits set", func(t *testing.T) {
		s := suffix + "set"
		entry := connectRoom(t, client, s, "Set Entry", "2", map[string]int{}, 0)
		room := connectRoom(t, client, s, "Set Room", "2", map[string]int{}, 0)
		resp := putRoomBody(t, router, admin, room.ID, map[string]any{"parent_room_id": entry.ID})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, entry.ID, roomParentOf(t, client, room.ID))

		rows := enclosureAuditRows(t, client, s)
		require.Len(t, rows, 1)
		var audit enclosureAuditDetails
		require.NoError(t, json.Unmarshal([]byte(rows[0].Details), &audit))
		require.Equal(t, "set", audit.Operation)
		require.Equal(t, entry.ID, audit.ParentRoomID)
		require.Equal(t, 0, audit.PreviousParentRoomID)
		t.Cleanup(func() { deleteAuditRows(client, rows) })
	})

	t.Run("200 parent_room_id 0 clears the enclosure and audits unset", func(t *testing.T) {
		s := suffix + "unset"
		entry := connectRoom(t, client, s, "Unset Entry", "2", map[string]int{}, 0)
		room := interiorRoom(t, client, s, "Unset Room", "2", entry.ID)
		resp := putRoomBody(t, router, admin, room.ID, map[string]any{"parent_room_id": 0})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, 0, roomParentOf(t, client, room.ID))

		rows := enclosureAuditRows(t, client, s)
		require.Len(t, rows, 1)
		var audit enclosureAuditDetails
		require.NoError(t, json.Unmarshal([]byte(rows[0].Details), &audit))
		require.Equal(t, "unset", audit.Operation)
		require.Equal(t, entry.ID, audit.PreviousParentRoomID)
		t.Cleanup(func() { deleteAuditRows(client, rows) })
	})

	t.Run("200 re-sending the current parent audits nothing new", func(t *testing.T) {
		s := suffix + "idem"
		entry := connectRoom(t, client, s, "Idem Entry", "2", map[string]int{}, 0)
		room := interiorRoom(t, client, s, "Idem Room", "2", entry.ID)
		resp := putRoomBody(t, router, admin, room.ID, map[string]any{"parent_room_id": entry.ID})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, entry.ID, roomParentOf(t, client, room.ID))
		require.Empty(t, enclosureAuditRows(t, client, s))
	})

	t.Run("400 a room cannot be its own enclosure entry", func(t *testing.T) {
		room := connectRoom(t, client, suffix, "Self Entry", "2", map[string]int{}, 0)
		resp := putRoomBody(t, router, admin, room.ID, map[string]any{"parent_room_id": room.ID})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "its own enclosure parent")
	})

	t.Run("400 nesting a room inside its own interior is a cycle", func(t *testing.T) {
		s := suffix + "cyc"
		entry := connectRoom(t, client, s, "Cycle Entry", "2", map[string]int{}, 0)
		mid := interiorRoom(t, client, s, "Cycle Mid", "2", entry.ID)
		deep := interiorRoom(t, client, s, "Cycle Deep", "2", mid.ID)
		resp := putRoomBody(t, router, admin, entry.ID, map[string]any{"parent_room_id": deep.ID})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "its own interior")
	})

	t.Run("400 moving inside a deeper enclosure exceeds the 2-level limit", func(t *testing.T) {
		s := suffix + "mvdep"
		outer := connectRoom(t, client, s, "Move Outer", "2", map[string]int{}, 0)
		west := interiorRoom(t, client, s, "Move West", "2", outer.ID)     // sits 1 link deep
		anchor := interiorRoom(t, client, s, "Move Anchor", "2", outer.ID) // chain: outer → anchor
		south := interiorRoom(t, client, s, "Move South", "2", anchor.ID)  // 2 links deep
		_ = interiorRoom(t, client, s, "Move SouthKid", "2", south.ID)     // gives south a sub-tree
		// Moving the 2-link-deep room under a 1-link-deep room would push its
		// sub-tree past the 2-level limit: 1 + 1 + 1 = 3 links.
		resp := putRoomBody(t, router, admin, south.ID, map[string]any{"parent_room_id": west.ID})
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "enclosure nesting exceeds 2 levels")
		require.Equal(t, anchor.ID, roomParentOf(t, client, south.ID), "refused move must not persist")
	})

	t.Run("200 moving between enclosures audits moved", func(t *testing.T) {
		s := suffix + "mov"
		entryA := connectRoom(t, client, s, "Moved From", "2", map[string]int{}, 0)
		entryB := connectRoom(t, client, s, "Moved To", "2", map[string]int{}, 0)
		room := interiorRoom(t, client, s, "Moved Room", "2", entryA.ID)
		resp := putRoomBody(t, router, admin, room.ID, map[string]any{"parent_room_id": entryB.ID})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, entryB.ID, roomParentOf(t, client, room.ID))

		rows := enclosureAuditRows(t, client, s)
		require.Len(t, rows, 1)
		var audit enclosureAuditDetails
		require.NoError(t, json.Unmarshal([]byte(rows[0].Details), &audit))
		require.Equal(t, "moved", audit.Operation)
		require.Equal(t, entryA.ID, audit.PreviousParentRoomID)
		require.Equal(t, entryB.ID, audit.ParentRoomID)
		t.Cleanup(func() { deleteAuditRows(client, rows) })
	})

	t.Run("200 interior listing returns only the enclosure's children", func(t *testing.T) {
		s := suffix + "list"
		entry := connectRoom(t, client, s, "List Entry", "2", map[string]int{}, 0)
		kitchen := interiorRoom(t, client, s, "List Kitchen", "2", entry.ID)
		pantry := interiorRoom(t, client, s, "List Pantry", "2", entry.ID)
		stranger := connectRoom(t, client, s, "List Stranger", "2", map[string]int{}, 0)

		req, err := http.NewRequest(http.MethodGet, fmt.Sprintf("/api/rooms/%d/interior", entry.ID), nil)
		require.NoError(t, err)
		req.Header.Set("Authorization", "Bearer "+admin)
		resp := httptest.NewRecorder()
		router.ServeHTTP(resp, req)
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())

		var rooms []struct {
			ID           int    `json:"id"`
			Name         string `json:"name"`
			ParentRoomID *int   `json:"parent_room_id"`
		}
		require.NoError(t, json.Unmarshal(resp.Body.Bytes(), &rooms))
		require.Len(t, rooms, 2)
		ids := map[int]bool{rooms[0].ID: true, rooms[1].ID: true}
		require.True(t, ids[kitchen.ID], "kitchen must be listed")
		require.True(t, ids[pantry.ID], "pantry must be listed")
		require.NotContains(t, ids, stranger.ID, "outside rooms must not leak into the interior list")
		require.NotNil(t, rooms[0].ParentRoomID)
		require.Equal(t, entry.ID, *rooms[0].ParentRoomID)
	})

	t.Run("400 and 404 interior listing edge cases", func(t *testing.T) {
		req, _ := http.NewRequest(http.MethodGet, "/api/rooms/banana/interior", nil)
		req.Header.Set("Authorization", "Bearer "+admin)
		resp := httptest.NewRecorder()
		router.ServeHTTP(resp, req)
		require.Equal(t, http.StatusBadRequest, resp.Code)
		require.Contains(t, resp.Body.String(), "invalid room id")

		req, _ = http.NewRequest(http.MethodGet, "/api/rooms/99999999/interior", nil)
		req.Header.Set("Authorization", "Bearer "+admin)
		resp = httptest.NewRecorder()
		router.ServeHTTP(resp, req)
		require.Equal(t, http.StatusNotFound, resp.Code)
		require.Contains(t, resp.Body.String(), "room not found")
	})

	t.Run("204 deleting an enclosure cascades to its interior rooms", func(t *testing.T) {
		s := suffix + "cascade"
		entry := connectRoom(t, client, s, "Cascade Entry", "2", map[string]int{}, 0)
		inner := interiorRoom(t, client, s, "Cascade Inner", "2", entry.ID)

		req, _ := http.NewRequest(http.MethodDelete, fmt.Sprintf("/api/rooms/%d", entry.ID), nil)
		req.Header.Set("Authorization", "Bearer "+admin)
		resp := httptest.NewRecorder()
		router.ServeHTTP(resp, req)
		require.Equal(t, http.StatusNoContent, resp.Code, resp.Body.String())

		_, err := client.Room.Get(enclosureContext, inner.ID)
		require.Error(t, err, "interior room must be cascade-deleted with its enclosure")
	})

	// Connect-tool door-room convention (ADR-0008).
	connectSuffix := suffix + "conn"
	t.Run("409 linking an interior room to a foreign outside room", func(t *testing.T) {
		s := connectSuffix + "by"
		entry := connectRoom(t, client, s, "Door Entry A", "2", map[string]int{}, 0)
		inner := interiorRoom(t, client, s, "Door Inner A", "2", entry.ID)
		foreign := connectRoom(t, client, s, "Door Foreign", "2", map[string]int{}, 0)
		for _, oneWay := range []bool{false, true} {
			resp := postConnectBody(t, router, admin, map[string]any{
				"sourceRoomId": inner.ID, "direction": "north", "targetRoomId": foreign.ID,
				"oneWay": oneWay,
			})
			require.Equal(t, http.StatusConflict, resp.Code, resp.Body.String())
			require.Contains(t, resp.Body.String(), "only allowed from the enclosure entry room")
		}
		require.Empty(t, roomExits(t, client, inner.ID), "a refused boundary link must not write exits")
		require.Empty(t, roomExits(t, client, foreign.ID))
	})

	t.Run("409 connecting into an enclosure from a foreign outside room", func(t *testing.T) {
		s := connectSuffix + "in"
		entry := connectRoom(t, client, s, "Door Entry B", "2", map[string]int{}, 0)
		inner := interiorRoom(t, client, s, "Door Inner B", "2", entry.ID)
		foreign := connectRoom(t, client, s, "Door Foreign B", "2", map[string]int{}, 0)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": foreign.ID, "direction": "north", "targetRoomId": inner.ID,
		})
		require.Equal(t, http.StatusConflict, resp.Code, resp.Body.String())
		require.Contains(t, resp.Body.String(), "must originate from the enclosure entry room")
		require.Empty(t, roomExits(t, client, inner.ID))
	})

	t.Run("409 linking interiors of different enclosures", func(t *testing.T) {
		s := connectSuffix + "cross"
		entryA := connectRoom(t, client, s, "Cross Entry A", "2", map[string]int{}, 0)
		innerA := interiorRoom(t, client, s, "Cross Inner A", "2", entryA.ID)
		entryB := connectRoom(t, client, s, "Cross Entry B", "2", map[string]int{}, 0)
		innerB := interiorRoom(t, client, s, "Cross Inner B", "2", entryB.ID)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": innerA.ID, "direction": "east", "targetRoomId": innerB.ID,
		})
		require.Equal(t, http.StatusConflict, resp.Code, resp.Body.String())
		require.Contains(t, resp.Body.String(), "only allowed from the enclosure entry room")
		require.Empty(t, roomExits(t, client, innerA.ID))
	})

	t.Run("200 interior room links through its enclosure entry room", func(t *testing.T) {
		s := connectSuffix + "door"
		entry := connectRoom(t, client, s, "Door C", "2", map[string]int{}, 0)
		inner := interiorRoom(t, client, s, "Inner Door C", "2", entry.ID)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": inner.ID, "direction": "north", "targetRoomId": entry.ID,
		})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, entry.ID, roomExits(t, client, inner.ID)["north"])
		require.Equal(t, inner.ID, roomExits(t, client, entry.ID)["south"])
		// Cleanup the room.linked audit while the client is still open.
		t.Cleanup(func() { deleteAuditRows(client, linkedRoomsFor(t, client, s)) })
	})

	t.Run("200 interior to interior sibling inside the same enclosure", func(t *testing.T) {
		s := connectSuffix + "sib"
		entry := connectRoom(t, client, s, "Sibling Entry", "2", map[string]int{}, 0)
		kitchen := interiorRoom(t, client, s, "Sibling Kitchen", "2", entry.ID)
		pantry := interiorRoom(t, client, s, "Sibling Pantry", "2", entry.ID)
		resp := postConnectBody(t, router, admin, map[string]any{
			"sourceRoomId": kitchen.ID, "direction": "east", "targetRoomId": pantry.ID,
		})
		require.Equal(t, http.StatusOK, resp.Code, resp.Body.String())
		require.Equal(t, pantry.ID, roomExits(t, client, kitchen.ID)["east"])
		require.Equal(t, kitchen.ID, roomExits(t, client, pantry.ID)["west"])
		// Cleanup the room.linked audit while the client is still open.
		t.Cleanup(func() { deleteAuditRows(client, linkedRoomsFor(t, client, s)) })
	})

	// Cleanup room.linked audits minted by the successful boundary connects.
	// Runs after deferred client.Close() may already have closed the pool, so
	// the query tolerates a connection error and only deletes when it reads.
	t.Cleanup(func() {
		rows, err := client.SystemLog.Query().
			Where(systemlog.Action("room.linked"), systemlog.DetailsContains(connectSuffix)).
			All(connectContext)
		if err != nil {
			return
		}
		deleteAuditRows(client, rows)
	})
}
