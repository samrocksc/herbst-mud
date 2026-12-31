package routes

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

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"herbst-server/db"
	"herbst-server/db/character"
	"herbst-server/db/quest"
	"herbst-server/db/questprogress"
	"herbst-server/db/schema"
	"herbst-server/repository"
)

// openQuestHonestyDB connects to the shared integration-test postgres or skips
// the test when it is unavailable.
func openQuestHonestyDB(t *testing.T) *db.Client {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_DSN")
	if dsn == "" {
		dsn = "host=localhost port=5432 user=herbst password=herbst_password dbname=herbst_mud sslmode=disable"
	}
	client, err := db.Open("postgres", dsn)
	if err != nil {
		t.Skipf("Skipping test - no database available: %v", err)
	}
	return client
}

// setupQuestHonestyFixture creates a hermetic world-2 fixture: one NPC template
// (unique slug), one quest with a single talk objective, and an active quest
// progress for a fresh character. Everything is removed via t.Cleanup.
func setupQuestHonestyFixture(t *testing.T, client *db.Client, worldID string) (int, *db.Quest, *db.NPCTemplate, string) {
	t.Helper()
	ctx := context.Background()
	suffix := fmt.Sprintf("%d", time.Now().UnixNano())
	slug := "qh-test-" + suffix

	tmpl, err := client.NPCTemplate.Create().
		SetID(slug).
		SetName("QuestHonestyNPC " + suffix).
		SetDescription("Quest honesty fixture NPC " + suffix).
		SetSkills(map[string]int{}).
		SetTradesWith([]string{}).
		SetGreeting("Hello, traveler.").
		SetSlug(slug).
		SetWorldID(worldID).
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.NPCTemplate.DeleteOneID(tmpl.ID).Exec(ctx) })

	ch, err := client.Character.Create().
		SetName("QuestHonestyHero " + suffix).
		SetIsNPC(false).
		SetCurrentRoomId(1).
		SetStartingRoomId(1).
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.Character.DeleteOneID(ch.ID).Exec(ctx) })

	q, err := client.Quest.Create().
		SetName("QuestHonestyQuest " + suffix).
		SetDescription("Quest honesty fixture quest " + suffix).
		SetWorldID(worldID).
		SetObjectives([]schema.QuestObjective{{Type: "talk", TargetID: slug, Count: 1}}).
		SetRewards(schema.QuestRewards{}).
		SetRepeatMode(quest.RepeatModeNone).
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.Quest.DeleteOneID(q.ID).Exec(ctx) })

	prog, err := client.QuestProgress.Create().
		SetStatus(questprogress.StatusActive).
		SetStartedAt(time.Now()).
		SetObjectiveCounts(map[string]int{}).
		SetCharacterID(ch.ID).
		SetQuestID(q.ID).
		Save(ctx)
	require.NoError(t, err)
	t.Cleanup(func() { _ = client.QuestProgress.DeleteOneID(prog.ID).Exec(ctx) })

	return ch.ID, q, tmpl, slug
}

// TestCheckAllRejectsTalkCredit proves the HTTP bulk-check path can never mint
// talk credit (TASK-006): the request is rejected with 400 and the character's
// quest progress is untouched.
func TestCheckAllRejectsTalkCredit(t *testing.T) {
	client := openQuestHonestyDB(t)
	defer client.Close()
	repos := repository.NewContainer(client)
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/api/characters/:id/quests/check-all", checkAllQuests(repos, client))

	charID, q, _, slug := setupQuestHonestyFixture(t, client, "2")

	payload, err := json.Marshal(map[string]any{
		"objective_type": "talk",
		"target_id":      slug,
		"count":          1,
	})
	require.NoError(t, err)
	req, err := http.NewRequest(http.MethodPost, fmt.Sprintf("/api/characters/%d/quests/check-all", charID), bytes.NewBuffer(payload))
	require.NoError(t, err)
	req.Header.Set("Content-Type", "application/json")
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)

	require.Equal(t, http.StatusBadRequest, resp.Code, resp.Body.String())
	require.Contains(t, resp.Body.String(), "talk objectives may only be credited during NPC conversation")

	prog, err := client.QuestProgress.Query().
		Where(questprogress.HasCharacterWith(character.IDEQ(charID))).
		WithQuest().
		Only(context.Background())
	require.NoError(t, err)
	require.Equal(t, questprogress.StatusActive, prog.Status)
	require.Empty(t, prog.ObjectiveCounts)
	require.NotNil(t, prog.Edges.Quest)
	require.Equal(t, q.ID, prog.Edges.Quest.ID)
}

// TestAdvanceQuestObjectiveCreditsTalkFromResolvedNPC proves the server-side
// credit path still works when the target resolves through the world resolver:
// a talk credit against the resolved template slug completes the quest.
func TestAdvanceQuestObjectiveCreditsTalkFromResolvedNPC(t *testing.T) {
	client := openQuestHonestyDB(t)
	defer client.Close()
	repos := repository.NewContainer(client)
	ctx := context.Background()

	charID, q, _, slug := setupQuestHonestyFixture(t, client, "2")

	msgs := advanceQuestObjective(ctx, client, repos, charID, "talk", slug, 1)
	require.NotEmpty(t, msgs)

	prog, err := client.QuestProgress.Query().
		Where(questprogress.HasQuestWith(quest.IDEQ(q.ID))).
		Only(ctx)
	require.NoError(t, err)
	require.Equal(t, questprogress.StatusCompleted, prog.Status)
	require.Equal(t, 1, prog.ObjectiveCounts["talk:"+slug])
}
