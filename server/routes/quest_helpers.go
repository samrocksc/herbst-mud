package routes

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"herbst-server/db"
	"herbst-server/db/schema"
	"herbst-server/repository"
)

// questToView converts a db.Quest entity to a questView.
func questToView(q *db.Quest) questView {
	prereqs := q.PrerequisiteQuestIds
	if prereqs == nil {
		prereqs = []string{}
	}
	objs := make([]questObjectiveInput, len(q.Objectives))
	for i, o := range q.Objectives {
		labels := []string{}
		if o.Labels != nil && len(o.Labels) > 0 {
			labels = o.Labels
		}
		objs[i] = questObjectiveInput{
			Type: o.Type, TargetID: o.TargetID,
			TagFilter: o.TagFilter, Count: o.Count, Labels: labels, Hint: o.Hint,
		}
	}
	r := q.Rewards
	itemIDs := r.ItemIDs
	if itemIDs == nil {
		itemIDs = []string{}
	}
	tagAdds := r.TagAdds
	if tagAdds == nil {
		tagAdds = []string{}
	}
	tagRemoves := r.TagRemoves
	if tagRemoves == nil {
		tagRemoves = []string{}
	}
	effIDs := r.EffectIDs
	if effIDs == nil {
		effIDs = []int{}
	}
	achIDs := r.AchievementIDs
	if achIDs == nil {
		achIDs = []int{}
	}
	return questView{
		ID: q.ID, Name: q.Name, WorldID: q.WorldID, Description: q.Description,
		PrerequisiteQuestIDs: prereqs, Objectives: objs,
		Rewards: questRewardsInput{
			XP: r.XP, ItemIDs: itemIDs, EffectIDs: effIDs,
			TagAdds: tagAdds, TagRemoves: tagRemoves,
			AchievementIDs: achIDs,
		},
		RepeatMode:    string(q.RepeatMode),
		CooldownHours: q.CooldownHours, IsActive: q.IsActive,
	}
}

// applyQuestRewards returns a summary of rewards that would be applied.
// Actual reward application is handled by the game engine events system.
func applyQuestRewards(rewards interface{}) map[string]interface{} {
	// Handle both schema.QuestRewards and a simple map
	return map[string]interface{}{
		"xp":              rewards,
		"item_ids":        []string{},
		"effect_ids":      []int{},
		"tag_adds":        []string{},
		"tag_removes":     []string{},
		"achievement_ids": []int{},
	}
}

// formatQuestRewards renders quest-completion rewards as human-readable text
// (TASK-010), e.g. "Rewards: 500 XP · old boots ×1". It replaces the former
// fmt.Sprintf("Rewards: XP=%d, Items=%v", ...) that formatted the whole
// schema.QuestRewards struct with %d and leaked "%!d(string=8)" garbage into
// the completion notification. Numeric item IDs resolve against equipment
// templates; unresolvable IDs fall back to a neutral label. Reward kinds the
// quest didn't grant are omitted; an empty set renders as "(none)".
func formatQuestRewards(ctx context.Context, rewards schema.QuestRewards, repos *repository.Container) string {
	parts := make([]string, 0, 5)
	if rewards.XP > 0 {
		parts = append(parts, fmt.Sprintf("%d XP", rewards.XP))
	}
	parts = append(parts, rewardItemNames(ctx, rewards.ItemIDs, repos)...)
	if len(rewards.EffectIDs) > 0 {
		parts = append(parts, fmt.Sprintf("%d effect%s", len(rewards.EffectIDs), pluralSuffix(len(rewards.EffectIDs))))
	}
	tags := make([]string, 0, len(rewards.TagAdds)+len(rewards.TagRemoves))
	for _, tag := range rewards.TagAdds {
		tags = append(tags, "+"+tag)
	}
	for _, tag := range rewards.TagRemoves {
		tags = append(tags, "-"+tag)
	}
	if len(tags) > 0 {
		parts = append(parts, strings.Join(tags, " "))
	}
	if len(rewards.AchievementIDs) > 0 {
		parts = append(parts, fmt.Sprintf("%d achievement%s", len(rewards.AchievementIDs), pluralSuffix(len(rewards.AchievementIDs))))
	}
	if len(parts) == 0 {
		return "Rewards: (none)"
	}
	return "Rewards: " + strings.Join(parts, " · ")
}

// rewardItemNames resolves each reward item ID to a display name and groups
// duplicates into "name ×N" parts, preserving first-seen order. Numeric IDs
// look up equipment templates; when the template is gone (or no repo is
// given) a numeric ID falls back to "item N", and a non-numeric ID is shown
// as-is.
func rewardItemNames(ctx context.Context, itemIDs []string, repos *repository.Container) []string {
	if len(itemIDs) == 0 {
		return nil
	}
	counts := make(map[string]int, len(itemIDs))
	order := make([]string, 0, len(itemIDs))
	for _, itemID := range itemIDs {
		name := strings.TrimSpace(itemID)
		if n, err := strconv.Atoi(name); err == nil {
			name = fmt.Sprintf("item %d", n)
			if repos != nil {
				if tmpl, err := repos.EquipmentTemplate.Get(ctx, n); err == nil {
					name = tmpl.Name
				}
			}
		}
		if counts[name] == 0 {
			order = append(order, name)
		}
		counts[name]++
	}
	parts := make([]string, 0, len(order))
	for _, name := range order {
		parts = append(parts, fmt.Sprintf("%s ×%d", name, counts[name]))
	}
	return parts
}

// pluralSuffix returns "" for a singular count and "s" otherwise.
func pluralSuffix(n int) string {
	if n == 1 {
		return ""
	}
	return "s"
}
