package main

import (
	"strings"
	"testing"

	"herbst/db"
)

// TestSkillCommands verifies the classless combat-skills command works without
// a live server/DB (current architecture: `skills` renders equipped abilities
// from local state; the legacy `/swap-skill` slash command no longer exists).
func TestSkillCommands(t *testing.T) {
	t.Run("skills command initializes combat skill state and renders abilities", func(t *testing.T) {
		m := &model{
			client:     nil,
			maxHistory: 100,
		}
		m.initCommands()

		if m.combatSkills != nil {
			t.Fatal("expected combatSkills to be nil before the command runs")
		}

		m.processCommand("skills")

		if m.combatSkills == nil {
			t.Error("expected the skills command to initialize combatSkills")
		}
		if len(m.messageHistory) == 0 {
			t.Fatal("expected a message to be appended by the skills command")
		}
		if !strings.Contains(m.messageHistory[0], "Combat Abilities") {
			t.Errorf("processCommand(\"skills\") = %q, want to contain %q", m.messageHistory[0], "Combat Abilities")
		}
	})

	t.Run("unknown command reports unknown command", func(t *testing.T) {
		m := &model{
			client:     nil,
			maxHistory: 100,
		}
		m.initCommands()

		m.processCommand("/swap-skill slash fireball")

		if len(m.messageHistory) == 0 || !strings.Contains(m.messageHistory[len(m.messageHistory)-1], "Unknown command") {
			t.Errorf("expected 'Unknown command' for legacy slash command, got %v", m.messageHistory)
		}
	})
}

// TestAbilityDbTypes verifies the db package has the Ability type
func TestAbilityDbTypes(t *testing.T) {
	var _ *db.Ability
	var _ *db.AbilityCreate
	var _ *db.AbilityQuery
}
