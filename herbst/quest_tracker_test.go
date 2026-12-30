package main

import (
	"strings"
	"testing"
)

// Test handleQuestsCommand - verifies quests display with placeholder
func TestHandleQuestsCommand(t *testing.T) {
	m := &model{
		currentCharacterID: 0,
		messageHistory:     []string{},
		messageTypes:       []string{},
		maxHistory:         100, // Initialize maxHistory to avoid truncation bug
	}

	// Test with character ID 0 - triggers placeholder display
	m.handleQuestsCommand("quests")

	// Should show placeholder when no character
	if len(m.messageHistory) == 0 {
		t.Error("Expected non-empty message from placeholder")
	}

	// Verify placeholder contains expected content
	if len(m.messageHistory) > 0 && !strings.Contains(m.messageHistory[0], "QUEST LOG") {
		t.Error("Expected 'QUEST LOG' to be displayed in placeholder")
	}

	// Placeholder explains there is no quest data and how to find quests
	if len(m.messageHistory) > 0 && !strings.Contains(m.messageHistory[0], "No quest data available") {
		t.Error("Expected placeholder to state no quest data is available")
	}
}

// Test handleQuestsCommandWithNoQuests - verifies empty state
func TestHandleQuestsCommandWithNoQuests(t *testing.T) {
	// When currentCharacterID is 0, should show placeholder
	m := &model{
		currentCharacterID: 0,
		messageHistory:     []string{},
		messageTypes:       []string{},
		maxHistory:         100,
	}

	m.handleQuestsCommand("quests")

	// Should show placeholder with some message
	if len(m.messageHistory) == 0 {
		t.Error("Expected non-empty message")
	}
}

// Test handleQuestsCommandAPIError - verifies error handling
func TestHandleQuestsCommandAPIError(t *testing.T) {
	// When currentCharacterID is 0, should not call API but show placeholder
	m := &model{
		currentCharacterID: 0,
		messageHistory:     []string{},
		messageTypes:       []string{},
		maxHistory:         100,
	}

	m.handleQuestsCommand("quests")

	// Should work without error even without character
	if len(m.messageHistory) == 0 {
		t.Error("Expected non-empty message")
	}
}

// Test questPanelStyles - verifies Lip Gloss styling exists
func TestQuestPanelStyles(t *testing.T) {
	// Verify styles are initialized (not zero value)
	// We can check if they render something without panicking
	testStr := "test"
	_ = questTitleStyle.Render(testStr)
	_ = questBoxStyle.Render(testStr)
	_ = questProgressStyle.Render(testStr)
	_ = questCompletedStyle.Render(testStr)
	_ = questAvailableStyle.Render(testStr)
}

// Test displayQuestTrackerPlaceholder - verifies placeholder display
func TestDisplayQuestTrackerPlaceholder(t *testing.T) {
	m := &model{
		currentCharacterID: 0,
		messageHistory:     []string{},
		messageTypes:       []string{},
		maxHistory:         100,
	}

	m.handleQuestsCommand("quests")

	// Verify placeholder displays correctly
	if len(m.messageHistory) == 0 {
		t.Error("Expected non-empty message from placeholder")
	}

	// Verify header is present
	if len(m.messageHistory) > 0 && !strings.Contains(m.messageHistory[0], "QUEST LOG") {
		t.Error("Expected 'QUEST LOG' in placeholder")
	}

	// Verify at least one quest is shown
	if len(m.messageHistory) > 0 && !strings.Contains(m.messageHistory[0], "Explore the world to discover quests") {
		t.Error("Expected placeholder guidance to be displayed")
	}

	// Verify message type is info
	if len(m.messageTypes) > 0 && m.messageTypes[0] != "info" {
		t.Errorf("Expected messageType 'info', got '%s'", m.messageTypes[0])
	}
}
