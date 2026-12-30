package routes

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"herbst-server/db"
	"herbst-server/db/character"
	"herbst-server/db/quest"
	"herbst-server/db/questprogress"
	"herbst-server/db/schema"
	"herbst-server/dblog"
	"herbst-server/repository"
	"herbst-server/service"
)

// advanceQuestObjective increments active quests matching the given objective
// and returns player-facing completion/reward messages.
// For repeatable quests (repeat_mode = "always"), it will also reset completed quests.
func advanceQuestObjective(ctx context.Context, client *db.Client, repos *repository.Container, charID int, objectiveType, targetID string, count int) []string {
	if count <= 0 {
		count = 1
	}
	// ADR-0006: resolve credit targets per world — unresolvable objective
	// targets are loud and non-creditable, and matched credits land under the
	// quest's canonical objective key.
	resolver := buildQuestTargetResolver(repos)

	// First, try to find an active quest progress
	progresses, err := client.QuestProgress.Query().
		Where(
			questprogress.HasCharacterWith(character.IDEQ(charID)),
			questprogress.StatusEQ(questprogress.StatusActive),
		).
		WithQuest().
		All(ctx)
	if err != nil {
		return nil
	}

	// If no active quest found, check for completed repeatable quests to reset
	if len(progresses) == 0 {
		completed, resetErr := client.QuestProgress.Query().
			Where(
				questprogress.HasCharacterWith(character.IDEQ(charID)),
				questprogress.StatusEQ(questprogress.StatusCompleted),
			).
			WithQuest().
			All(ctx)
		if resetErr == nil {
			for _, p := range completed {
				q := p.Edges.Quest
				if q == nil {
					continue
				}
				// Check if this quest matches the objective and is repeatable
				for i, obj := range q.Objectives {
					if questObjectiveMatches(ctx, resolver, client, q, charID, i, obj, objectiveType, targetID, "repeatable_reset") && q.RepeatMode == quest.RepeatModeAlways {
						// Reset completed quest to active
						mut := client.QuestProgress.UpdateOneID(p.ID).
							SetStatus(questprogress.StatusActive).
							SetStartedAt(time.Now()).
							SetObjectiveCounts(map[string]int{})
						if _, err := mut.Save(ctx); err == nil {
							// Refresh from DB for the reset progress
							refreshed, refreshErr := client.QuestProgress.Query().Where(questprogress.IDEQ(p.ID)).WithQuest().Only(ctx)
							if refreshErr == nil && refreshed.Edges.Quest != nil {
								progresses = append(progresses, refreshed)
							}
						}
						break
					}
				}
			}
		}
	}

	messages := []string{}
	for _, p := range progresses {
		q := p.Edges.Quest
		if q == nil {
			continue
		}
		creditKey, ok := objectiveCreditKeyFor(ctx, client, resolver, q, charID, objectiveType+":"+targetID, "progress_check")
		if !ok {
			continue
		}

		counts := p.ObjectiveCounts
		if counts == nil {
			counts = map[string]int{}
		}
		counts[creditKey] += count
		mut := client.QuestProgress.UpdateOneID(p.ID).
			SetObjectiveCounts(counts)
		if allObjectivesComplete(q, p, counts) {
			mut = mut.SetStatus(questprogress.StatusCompleted).SetCompletedAt(time.Now())
		}
		updated, err := mut.Save(ctx)
		if err != nil {
			continue
		}
		if updated.Status == questprogress.StatusCompleted {
			messages = append(messages, fmt.Sprintf("Quest completed: %s!", q.Name))
			messages = append(messages, formatQuestRewards(ctx, q.Rewards, repos))
		}
	}
	return messages
}

// acceptQuestIfNotActive creates an active quest progress record for a character if none exists.
func acceptQuestIfNotActive(ctx context.Context, client *db.Client, repos *repository.Container, charID, questID int) error {
	exists, err := repos.QuestProgress.CountActiveByCharacter(ctx, charID, questID)
	if err != nil {
		return err
	}
	if exists > 0 {
		return nil
	}
	_, err = client.QuestProgress.Create().
		SetCharacterID(charID).
		SetQuestID(questID).
		SetStatus(questprogress.StatusActive).
		SetStartedAt(time.Now()).
		SetObjectiveCounts(map[string]int{}).
		Save(ctx)
	return err
}

// activeQuestsMatchingObjective returns active quests that match an objective type/target.
func activeQuestsMatchingObjective(ctx context.Context, client *db.Client, charID int, objectiveType, targetID string) ([]*db.Quest, error) {
	progresses, err := client.QuestProgress.Query().
		Where(
			questprogress.HasCharacterWith(character.IDEQ(charID)),
			questprogress.StatusEQ(questprogress.StatusActive),
		).
		WithQuest().
		All(ctx)
	if err != nil {
		return nil, err
	}
	var matched []*db.Quest
	for _, p := range progresses {
		q := p.Edges.Quest
		if q == nil {
			continue
		}
		for _, obj := range q.Objectives {
			if obj.Type == objectiveType && obj.TargetID == targetID {
				matched = append(matched, q)
				break
			}
		}
	}
	return matched, nil
}

// buildQuestTargetResolver constructs the ADR-0006 quest target resolver from
// the container's repositories. A nil container yields a nil resolver so
// DB-free call paths fall back to literal objective matching.
func buildQuestTargetResolver(repos *repository.Container) *service.QuestTargetResolver {
	if repos == nil {
		return nil
	}
	return service.NewQuestTargetResolver(repos.NPCTemplate, repos.EquipmentTemplate, repos.Room)
}

// questCreditableObjectiveType reports whether an objective type references a
// world entity the resolver must resolve before credit. Trigger-style
// objectives (reach_level, gain_xp, skill_level, ...) are event thresholds,
// not world entity references.
func questCreditableObjectiveType(objectiveType string) bool {
	switch objectiveType {
	case "kill", "talk", "collect", "explore":
		return true
	default:
		return false
	}
}

// questObjectiveMatches reports whether a quest objective is creditable for an
// incoming progress event of the given type and target reference. Per
// ADR-0006, kill/talk/collect/explore objectives with a target resolve that
// target in the quest's world and credit only when the incoming reference
// resolves to the same entity; an unresolvable objective target logs a loud
// quest.target_unresolvable event and is non-creditable. Trigger-style
// objectives and tag-filter-only objectives (empty target) match their target
// literally, as before.
func questObjectiveMatches(ctx context.Context, resolver *service.QuestTargetResolver, client *db.Client, q *db.Quest, charID int, objectiveIndex int, obj schema.QuestObjective, objectiveType, targetID, source string) bool {
	if obj.Type != objectiveType {
		return false
	}
	if !questCreditableObjectiveType(obj.Type) || obj.TargetID == "" || resolver == nil {
		return obj.TargetID == targetID
	}
	resolved, ok := resolver.ResolveObjectiveTarget(ctx, q.WorldID, obj.Type, obj.TargetID)
	if !ok {
		logUnresolvableQuestTarget(ctx, client, q, charID, objectiveIndex, obj, source)
		return false
	}
	incoming, ok := resolver.ResolveObjectiveTarget(ctx, q.WorldID, obj.Type, targetID)
	if !ok || incoming != resolved {
		return false
	}
	return true
}

// objectiveCreditKeyFor maps an incoming objective key ("type:target") to the
// quest's own canonical objective key it credits. ok is false when the quest
// carries no matching creditable objective — which includes unresolvable
// ADR-0006 targets (a loud quest.target_unresolvable event is recorded).
func objectiveCreditKeyFor(ctx context.Context, client *db.Client, resolver *service.QuestTargetResolver, q *db.Quest, charID int, objectiveKey, source string) (string, bool) {
	parts := strings.SplitN(objectiveKey, ":", 2)
	if len(parts) != 2 || q == nil {
		return "", false
	}
	objType, targetRef := parts[0], parts[1]
	for i, obj := range q.Objectives {
		if questObjectiveMatches(ctx, resolver, client, q, charID, i, obj, objType, targetRef, source) {
			return obj.Type + ":" + obj.TargetID, true
		}
	}
	return "", false
}

// logUnresolvableQuestTarget records the loud runtime event for a quest
// objective whose target cannot be resolved in the quest's world: a slog
// error line plus a persistent `quest.target_unresolvable` system log row.
func logUnresolvableQuestTarget(ctx context.Context, client *db.Client, q *db.Quest, charID int, objectiveIndex int, obj schema.QuestObjective, source string) {
	details := map[string]any{
		"message":         fmt.Sprintf("quest %d (%s) objective %d (%s) target %q does not resolve in world %s — credit blocked via %s", q.ID, q.Name, objectiveIndex, obj.Type, obj.TargetID, q.WorldID, source),
		"quest_id":        q.ID,
		"quest_name":      q.Name,
		"world_id":        q.WorldID,
		"objective_index": objectiveIndex,
		"objective_type":  obj.Type,
		"target_id":       obj.TargetID,
		"credit_source":   source,
	}
	detailsJSON, err := json.Marshal(details)
	if err != nil {
		detailsJSON = []byte(fmt.Sprintf(`{"message":%q}`, details["message"]))
	}
	slog.Error("quest objective target unresolvable — non-creditable",
		slog.String("service", "quests"),
		slog.Int("quest_id", q.ID),
		slog.String("quest_name", q.Name),
		slog.String("world_id", q.WorldID),
		slog.Int("objective_index", objectiveIndex),
		slog.String("objective_type", obj.Type),
		slog.String("target_id", obj.TargetID),
		slog.String("credit_source", source),
		slog.Int("character_id", charID),
	)
	if client == nil {
		return
	}
	if _, err := client.SystemLog.Create().
		SetAction("quest.target_unresolvable").
		SetCharacterID(charID).
		SetDetails(string(detailsJSON)).
		SetTimestamp(time.Now()).
		Save(ctx); err != nil {
		dblog.Error("failed to record quest.target_unresolvable event", err, slog.String("service", "quests"))
	}
}
