package routes

import (
	"context"
	"strings"
	"testing"

	"herbst-server/db/schema"
)

// TASK-010 command stacking + quest reward formatting tests.
// All executed segments here are DB-free ("help", "quit", unknown commands),
// so wsc/repos/client can stay nil.

func TestSplitCommandStack(t *testing.T) {
	cases := []struct {
		raw  string
		want []string
	}{
		{"e;e;n", []string{"e", "e", "n"}},
		{"e;e;n;", []string{"e", "e", "n"}}, // trailing semicolon = skipped empty
		{" ; e ; ; n ", []string{"e", "n"}},
		{"", []string{}},
		{";", []string{}},
		{"   ", []string{}},
		{"look", []string{"look"}},
		{"take sword; drop sword", []string{"take sword", "drop sword"}},
		{"a;;b", []string{"a", "b"}},
	}
	for _, c := range cases {
		got := splitCommandStack(c.raw)
		if len(got) != len(c.want) {
			t.Fatalf("splitCommandStack(%q) = %#v, want %#v", c.raw, got, c.want)
		}
		for i := range got {
			if got[i] != c.want[i] {
				t.Fatalf("splitCommandStack(%q)[%d] = %q, want %q", c.raw, i, got[i], c.want[i])
			}
		}
	}
}

// TestHandleChatCommandRejectsOverCap is part of the Herbst Mud implementation.
func TestHandleChatCommandRejectsOverCap(t *testing.T) {
	over := strings.Repeat("banana;", 10) + "banana" // 11 non-empty segments
	got := handleChatCommand(over, nil, nil, nil)
	if !strings.HasPrefix(got, "Too many commands in one line (max 10)") {
		t.Fatalf("11-segment stack not rejected with cap message: %q", got)
	}
	if strings.Contains(got, "You typed:") {
		t.Fatalf("stack ran commands despite cap: %q", got)
	}
}

// TestHandleChatCommandAllowsAtCap is part of the Herbst Mud implementation.
func TestHandleChatCommandAllowsAtCap(t *testing.T) {
	atCap := strings.Repeat("banana;", 9) + "banana" // exactly 10 segments
	got := handleChatCommand(atCap, nil, nil, nil)
	if strings.HasPrefix(got, "Too many commands") {
		t.Fatalf("10-segment stack wrongly rejected: %q", got)
	}
	if !strings.Contains(got, "[1/10]") {
		t.Fatalf("10-segment stack did not execute as a chain: %q", got)
	}
}

// TestStackedCommandStopsOnFirstFailure is part of the Herbst Mud implementation.
func TestStackedCommandStopsOnFirstFailure(t *testing.T) {
	got := handleChatCommand("help;banana;pear", nil, nil, nil)
	if !strings.Contains(got, "[1/3] help: Available commands") {
		t.Fatalf("missing segment 1 line: %q", got)
	}
	if !strings.Contains(got, "[2/3] banana: You typed:") {
		t.Fatalf("missing failing segment line: %q", got)
	}
	if !strings.Contains(got, `Chain stopped at segment 2 of 3: "banana".`) {
		t.Fatalf("chain did not stop at failing segment: %q", got)
	}
	if strings.Contains(got, "pear") {
		t.Fatalf("chain continued past failure: %q", got)
	}
}

// TestStackedCommandFailingFirstStopsImmediately is part of the Herbst Mud implementation.
func TestStackedCommandFailingFirstStopsImmediately(t *testing.T) {
	got := handleChatCommand("banana;help", nil, nil, nil)
	if !strings.Contains(got, `Chain stopped at segment 1 of 2: "banana".`) {
		t.Fatalf("chain did not stop at first failure: %q", got)
	}
	if strings.Contains(got, "Available commands") {
		t.Fatalf("chain executed help after failure: %q", got)
	}
}

// TestStackedCommandRunsSoftSegmentsFully is part of the Herbst Mud implementation.
func TestStackedCommandRunsSoftSegmentsFully(t *testing.T) {
	got := handleChatCommand("help;quit", nil, nil, nil)
	if !strings.Contains(got, "[1/2] help: Available commands") ||
		!strings.Contains(got, "[2/2] quit: Disconnecting") {
		t.Fatalf("soft chain lines missing: %q", got)
	}
	if strings.Contains(got, "Chain stopped") {
		t.Fatalf("soft chain wrongly stopped: %q", got)
	}
}

// Single commands must keep their exact pre-TASK-010 behavior (no chain framing).
func TestHandleChatCommandSingleCommandUnchanged(t *testing.T) {
	got := handleChatCommand("help", nil, nil, nil)
	if strings.HasPrefix(got, "[1/1]") {
		t.Fatalf("single command got chain framing: %q", got)
	}
	if !strings.Contains(got, "Available commands") {
		t.Fatalf("single command broken: %q", got)
	}
}

// TestIsHardCommandFailure is part of the Herbst Mud implementation.
func TestIsHardCommandFailure(t *testing.T) {
	hardFailures := []string{
		"You can't go that way.",
		"Something prevents you from moving.",
		"You can't figure out where you are.",
		"Cannot find your character.",
		`You typed: "frobnicate". (Command not yet implemented.)`,
		"You don't see any potion here.",
		"You don't see junk here.",
		"You don't have any rusty spoon in your inventory.",
		"There is no grue here to attack.",
		"There is no vendor here to shop with.",
		"There is no ghost here to talk to.",
		"You try to examine, but something is wrong with your character.",
		"You try to talk to ghost, but can't see anyone here.",
		"You can't take the anvil - it's immovable!",
		"You can't drop the anchor - it's magically bound to you!",
		"Failed to drop the anvil.",
		"Failed to pick up the statue.",
		"The anvil is too heavy for you to lift (requires 10 strength, you have 5).",
		"You swing at empty air — wisp is not here.",
		"You swing your weapon, but your blow seems to pass through wisp!",
		"You cannot attack yourself!",
		"Guard is friendly. They recoil in surprise.",
		"Milo's shop is currently closed.",
		"Milo doesn't have anything to sell.",
		"Milo doesn't have a shop set up.",
		"Something went wrong with Milo's shop.",
		"Invalid dialog command.",
		"Attack whom? (attack <npc_name> — or click a hostile target)",
		"Examine what? (examine <target>)",
		"Shop with whom? (shop <npc_name>)",
		"You look for items, but the room refuses to reveal its contents.",
		"You check your inventory, but it's empty.",
	}
	softResults := []string{
		"You look around.",
		"You move east to A T-Junction.",
		"You move east, but the new room refuses to resolve.",
		"You pick up the old boots.",
		"You drop the rusty key.",
		"You examine the junk. It's a pile of assorted parts.",
		"Milo says: \"Welcome!\"",
		"Milo greets you with a nod.",
		"Milo stares blankly and says nothing.",
		"Milo seems unable to speak right now.",
		"You browse Milo's wares.",
		"You attack wisp for 2 damage! (3/5 HP)",
		"You attack wisp with a mighty blow for 3 damage! They crumple to the ground.",
		"You attack dummy for 1 damage! (9/10 HP)\nThe dummy swings harmlessly at you.",
		"Disconnecting is not yet implemented. Use the browser UI.",
		"You are alone in the void. (Player list coming soon.)",
		"",
	}
	for _, resp := range hardFailures {
		if !isHardCommandFailure(resp) {
			t.Errorf("expected hard failure for %q", resp)
		}
	}
	for _, resp := range softResults {
		if isHardCommandFailure(resp) {
			t.Errorf("expected soft result for %q", resp)
		}
	}
}

// TestFormatQuestRewards is part of the Herbst Mud implementation.
func TestFormatQuestRewards(t *testing.T) {
	cases := []struct {
		name    string
		rewards schema.QuestRewards
		want    string
	}{
		{"xp only", schema.QuestRewards{XP: 500}, "Rewards: 500 XP"},
		{"xp + named item", schema.QuestRewards{XP: 500, ItemIDs: []string{"magic stone"}}, "Rewards: 500 XP · magic stone ×1"},
		{"numeric id fallback (no repo)", schema.QuestRewards{XP: 500, ItemIDs: []string{"8"}}, "Rewards: 500 XP · item 8 ×1"},
		{"duplicates grouped", schema.QuestRewards{ItemIDs: []string{"8", "8", "sock"}}, "Rewards: item 8 ×2 · sock ×1"},
		{"all kinds", schema.QuestRewards{
			XP: 100, ItemIDs: []string{"a"}, EffectIDs: []int{1, 2},
			TagAdds: []string{"sneaky"}, TagRemoves: []string{"cursed"}, AchievementIDs: []int{7},
		}, "Rewards: 100 XP · a ×1 · 2 effects · +sneaky -cursed · 1 achievement"},
		{"singular achievement", schema.QuestRewards{AchievementIDs: []int{7}}, "Rewards: 1 achievement"},
		{"empty", schema.QuestRewards{}, "Rewards: (none)"},
	}
	for _, c := range cases {
		got := formatQuestRewards(context.Background(), c.rewards, nil)
		if got != c.want {
			t.Errorf("formatQuestRewards(%v) = %q, want %q", c.rewards, got, c.want)
		}
	}
}
