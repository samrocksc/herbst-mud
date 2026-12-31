package routes

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"

	"herbst-server/db"
	"herbst-server/repository"
)

// stubCharacterRepo satisfies repository.CharacterRepo with in-memory rows so
// the GET /characters room filter is exercised DB-free; unstubbed methods are
// never called by listCharacters under these scenarios.
type stubCharacterRepo struct {
	repository.CharacterRepo
	byRoom map[int][]*db.Character
	all    []*db.Character
}

func (s *stubCharacterRepo) ListByRoom(_ context.Context, roomID int) ([]*db.Character, error) {
	return s.byRoom[roomID], nil
}

func (s *stubCharacterRepo) ListAll(_ context.Context) ([]*db.Character, error) {
	return s.all, nil
}

// TestListCharactersRoomFilter covers ticket #467: GET /characters accepts
// ?room_id= (or ?room=) to list only characters whose current_room_id matches,
// guards non-numeric ids with a 400, and composes with the world_id filter.
func TestListCharactersRoomFilter(t *testing.T) {
	gin.SetMode(gin.TestMode)

	sam := &db.Character{ID: 9, Name: "Sam", IsNPC: false, CurrentRoomId: 5, CurrentWorld: "2"}
	recruiter := &db.Character{ID: 12, Name: "Guild Recruiter", IsNPC: true, IsInstance: true, CurrentRoomId: 5, CurrentWorld: "2"}
	elsewhere := &db.Character{ID: 14, Name: "Elsewhere", IsNPC: false, CurrentRoomId: 6, CurrentWorld: "2"}

	container := &repository.Container{
		Character: &stubCharacterRepo{
			byRoom: map[int][]*db.Character{5: {sam, recruiter}},
			all:    []*db.Character{sam, recruiter, elsewhere},
		},
	}

	newRouter := func() *gin.Engine {
		r := gin.New()
		r.GET("/characters", listCharacters(container))
		return r
	}

	get := func(t *testing.T, query string) (int, string) {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/characters"+query, nil)
		w := httptest.NewRecorder()
		newRouter().ServeHTTP(w, req)
		return w.Code, w.Body.String()
	}

	t.Run("room_id returns only characters whose room matches", func(t *testing.T) {
		code, body := get(t, "?room_id=5")
		require.Equal(t, http.StatusOK, code)
		var rows []map[string]any
		require.NoError(t, json.Unmarshal([]byte(body), &rows))
		require.Len(t, rows, 2)
		require.ElementsMatch(t, []any{"Sam", "Guild Recruiter"}, []any{rows[0]["name"], rows[1]["name"]})
	})

	t.Run("room is an accepted alias of room_id", func(t *testing.T) {
		code, body := get(t, "?room=5")
		require.Equal(t, http.StatusOK, code)
		var rows []map[string]any
		require.NoError(t, json.Unmarshal([]byte(body), &rows))
		require.Len(t, rows, 2)
	})

	t.Run("non-numeric room id is rejected with 400", func(t *testing.T) {
		code, body := get(t, "?room_id=banana")
		require.Equal(t, http.StatusBadRequest, code)
		var errBody map[string]any
		require.NoError(t, json.Unmarshal([]byte(body), &errBody))
		require.Equal(t, "Invalid room ID", errBody["error"])
	})

	t.Run("without a room filter all characters are listed", func(t *testing.T) {
		code, body := get(t, "")
		require.Equal(t, http.StatusOK, code)
		var rows []map[string]any
		require.NoError(t, json.Unmarshal([]byte(body), &rows))
		require.Len(t, rows, 3)
	})

	t.Run("room filter composes with the world filter", func(t *testing.T) {
		code, body := get(t, "?room_id=5&world_id=1")
		require.Equal(t, http.StatusOK, code)
		var rows []map[string]any
		require.NoError(t, json.Unmarshal([]byte(body), &rows))
		require.Empty(t, rows)
	})
}
