package service

import (
	"context"
	"fmt"
	"strconv"

	"herbst-server/db/schema"
	"herbst-server/repository"
)

// QuestObjectiveRefError reports a quest objective whose target reference does
// not resolve to a concrete entity in the quest's world. Index is the
// zero-based position of the offending objective in the quest's objectives
// list; routes surface it as `objective_index` in the 400 response body.
type QuestObjectiveRefError struct {
	Index         int
	ObjectiveType string
	Target        string
	Reason        string
}

// Error renders the structured message surfaced to quest create/update callers.
func (e *QuestObjectiveRefError) Error() string {
	return fmt.Sprintf("objective %d (%s): target %q does not resolve in this world: %s",
		e.Index, e.ObjectiveType, e.Target, e.Reason)
}

// Creditable objective types the resolver validates at write time and gate at
// runtime. Trigger-style objectives (reach_level, gain_xp, skill_level, ...)
// are event-threshold objectives and are out of scope for target resolution.
var questCreditableObjectiveTypes = map[string]bool{
	"kill":    true,
	"talk":    true,
	"collect": true,
	"explore": true,
}

// QuestTargetResolver resolves quest objective target references to canonical
// entity ids within a world, per ADR-0006 (template-slug convention).
type QuestTargetResolver struct {
	npc  repository.NPCTemplateRepo
	eq   repository.EquipmentTemplateRepo
	room repository.RoomRepo
}

// NewQuestTargetResolver builds a resolver over the NPC template, equipment
// template, and room repositories.
func NewQuestTargetResolver(npc repository.NPCTemplateRepo, eq repository.EquipmentTemplateRepo, room repository.RoomRepo) *QuestTargetResolver {
	return &QuestTargetResolver{npc: npc, eq: eq, room: room}
}

// ResolveNPCTarget resolves an NPC template reference (template id or slug) to
// the template's canonical id within a world. ok is false when no template in
// the world matches the reference.
func (r *QuestTargetResolver) ResolveNPCTarget(ctx context.Context, worldID, ref string) (string, bool) {
	if r == nil || r.npc == nil {
		return "", false
	}
	templates, err := r.npc.List(ctx, worldID)
	if err != nil {
		return "", false
	}
	for _, tmpl := range templates {
		if tmpl.ID == ref {
			return tmpl.ID, true
		}
		if tmpl.Slug != "" && tmpl.Slug == ref {
			return tmpl.ID, true
		}
	}
	return "", false
}

// ResolveItemTarget resolves an item (equipment template) reference (slug or
// numeric template id) to the template's canonical id within a world.
func (r *QuestTargetResolver) ResolveItemTarget(ctx context.Context, worldID, ref string) (string, bool) {
	if r == nil || r.eq == nil {
		return "", false
	}
	if tmpl, err := r.eq.GetBySlug(ctx, ref, worldID); err == nil && tmpl != nil {
		return strconv.Itoa(tmpl.ID), true
	}
	n, err := strconv.Atoi(ref)
	if err != nil || n <= 0 {
		return "", false
	}
	tmpl, err := r.eq.Get(ctx, n)
	if err != nil || tmpl == nil || tmpl.WorldID != worldID {
		return "", false
	}
	return strconv.Itoa(tmpl.ID), true
}

// ResolveRoomTarget resolves an explore target (room number string) to the
// canonical room id within a world. ok is false when the room is missing or
// belongs to a different world.
func (r *QuestTargetResolver) ResolveRoomTarget(ctx context.Context, worldID, ref string) (string, bool) {
	if r == nil || r.room == nil {
		return "", false
	}
	n, err := strconv.Atoi(ref)
	if err != nil || n <= 0 {
		return "", false
	}
	room, err := r.room.Get(ctx, n)
	if err != nil || room == nil || room.WorldID != worldID {
		return "", false
	}
	return strconv.Itoa(room.ID), true
}

// ResolveObjectiveTarget dispatches to the per-type resolver. ok is false when
// the objective type is not creditable or the reference is unresolvable.
func (r *QuestTargetResolver) ResolveObjectiveTarget(ctx context.Context, worldID, objectiveType, targetID string) (string, bool) {
	switch objectiveType {
	case "kill", "talk":
		return r.ResolveNPCTarget(ctx, worldID, targetID)
	case "collect":
		return r.ResolveItemTarget(ctx, worldID, targetID)
	case "explore":
		return r.ResolveRoomTarget(ctx, worldID, targetID)
	default:
		return "", false
	}
}

// ValidateQuestObjectives validates quest objectives against a world at quest
// create/update time. Objectives that use a tag filter instead of a target,
// and trigger-style objectives whose targets are not world references, are
// skipped. The returned error is a *QuestObjectiveRefError naming the first
// offending objective index when any kill/talk/collect/explore target fails to
// resolve.
func (r *QuestTargetResolver) ValidateQuestObjectives(ctx context.Context, worldID string, objectives []schema.QuestObjective) error {
	if r == nil {
		return nil
	}
	for i, obj := range objectives {
		if !questCreditableObjectiveTypes[obj.Type] {
			continue
		}
		if obj.TargetID == "" && obj.TagFilter != "" {
			continue
		}
		if _, ok := r.ResolveObjectiveTarget(ctx, worldID, obj.Type, obj.TargetID); !ok {
			return &QuestObjectiveRefError{
				Index:         i,
				ObjectiveType: obj.Type,
				Target:        obj.TargetID,
				Reason:        "no matching entity in world " + worldID,
			}
		}
	}
	return nil
}
