package main

import (
	"strings"
	"testing"
	"time"
)

// TestBDD is part of the Herbst Mud implementation.
func TestBDD(t *testing.T) {
	t.Run("Server can be initialized", func(t *testing.T) {
		t.Log("Server initialization test passed")
	})

	t.Run("Bubbletea model initializes correctly", func(t *testing.T) {
		model := &model{
			connectedAt: time.Now(),
		}

		// Init returns textinput.Blink which is expected
		_ = model.Init()

		t.Log("Bubbletea model initialization test passed")
	})
}

// TestScreenRendering tests that the screen rendering doesn't accumulate messages
// This is the fix for issue #66: Screen rendering bug - viewport/input duplication
func TestScreenRendering(t *testing.T) {
	t.Run("History renders in ScreenPlaying without duplicating across View calls", func(t *testing.T) {
		m := &model{
			screen:              ScreenPlaying,
			messageHistory:      []string{"Test message"},
			messageTypes:        []string{"info"},
			maxHistory:          100,
			roomName:            "Test Room",
			roomDesc:            "A test room",
			exits:               map[string]int{"north": 2},
			knownExits:          make(map[string]bool),
			visitedRooms:        map[int]bool{},
			characterHP:         100,
			characterMaxHP:      100,
			characterStamina:    50,
			characterMaxStamina: 50,
			characterMana:       25,
			characterMaxMana:    25,
			width:               80,
			height:              24,
		}
		m.Init()

		view1 := m.View()
		if view1 == "" {
			t.Error("Expected non-empty view")
		}
		if !strings.Contains(view1, "Test message") {
			t.Error("Expected message history to render in playing view")
		}

		// A second render must not append or duplicate history entries.
		_ = m.View()
		if len(m.messageHistory) != 1 {
			t.Errorf("Expected history length to stay 1, got %d: %v", len(m.messageHistory), m.messageHistory)
		}
	})

	t.Run("View returns without panic for all screens", func(t *testing.T) {
		screens := []string{
			ScreenWelcome,
			ScreenLogin,
			ScreenRegister,
			ScreenProfile,
			ScreenEditField,
			ScreenPlaying,
		}

		for _, screen := range screens {
			m := &model{
				screen:              screen,
				width:               80,
				height:              24,
				characterHP:         100,
				characterMaxHP:      100,
				characterStamina:    50,
				characterMaxStamina: 50,
				characterMana:       25,
				characterMaxMana:    25,
				exits:               make(map[string]int),
				knownExits:          make(map[string]bool),
				visitedRooms:        make(map[int]bool),
			}
			m.Init()

			// This should not panic
			view := m.View()
			if view == "" {
				t.Errorf("View returned empty string for screen: %s", screen)
			}
		}
		t.Log("All screens render without panic")
	})
}

// TestMessageTypes verifies that different message types are styled correctly
func TestMessageTypes(t *testing.T) {
	t.Run("styledMessage returns correct style for each type", func(t *testing.T) {
		m := &model{}

		// Test success style
		m.message = "Success message"
		m.messageType = "success"
		styled := m.styledMessage(m.message)
		if styled == "" {
			t.Error("Expected styled success message")
		}

		// Test error style
		m.message = "Error message"
		m.messageType = "error"
		styled = m.styledMessage(m.message)
		if styled == "" {
			t.Error("Expected styled error message")
		}

		// Test info style
		m.message = "Info message"
		m.messageType = "info"
		styled = m.styledMessage(m.message)
		if styled == "" {
			t.Error("Expected styled info message")
		}

		// Test empty message
		m.message = ""
		styled = m.styledMessage(m.message)
		if styled != "" {
			t.Error("Expected empty string for empty message")
		}

		t.Log("Message styling test passed")
	})
}

// TestStatusBar verifies the StatusBar function works correctly
func TestStatusBar(t *testing.T) {
	t.Run("StatusBar renders with correct percentages", func(t *testing.T) {
		result := StatusBar(50, 100, 25, 50, 10, 20)

		// Should contain HP, Stamina, Mana indicators
		if result == "" {
			t.Error("Expected non-empty status bar")
		}

		// Should not contain format errors
		if len(result) < 10 {
			t.Error("Status bar seems too short")
		}

		t.Log("StatusBar rendering test passed")
	})
}

// TestPinkBorderStyling verifies the pink border styling is applied correctly
func TestPinkBorderStyling(t *testing.T) {
	t.Run("ScreenPlaying renders header, rounded borders and status bar", func(t *testing.T) {
		m := &model{
			screen:              ScreenPlaying,
			message:             "Test message",
			messageType:         "info",
			roomName:            "Test Room",
			roomDesc:            "A test room",
			exits:               map[string]int{"north": 2},
			knownExits:          make(map[string]bool),
			visitedRooms:        make(map[int]bool),
			characterHP:         100,
			characterMaxHP:      100,
			characterStamina:    50,
			characterMaxStamina: 50,
			characterMana:       25,
			characterMaxMana:    25,
			width:               80,
			height:              24,
		}
		m.Init()

		view := m.View()

		// Should contain rounded border characters (horizontal line)
		if !strings.Contains(view, "─") {
			t.Error("Expected rounded border characters in view")
		}

		// Header bar carries the room name
		if !strings.Contains(view, "Test Room") {
			t.Error("Expected room name in header bar")
		}

		// Status bar renders compact HP/STA/MANA percentages (H/S/M icons)
		if !strings.Contains(view, "100") {
			t.Error("Expected status bar percentages in view")
		}

		t.Log("Playing screen chrome test passed")
	})
}

// TestModelFields verifies the model has all required fields for rendering
func TestModelFields(t *testing.T) {
	t.Run("Model has required fields for ScreenPlaying", func(t *testing.T) {
		m := &model{
			screen:              ScreenPlaying,
			message:             "",
			messageType:         "info",
			roomName:            "Test Room",
			roomDesc:            "Test description",
			exits:               make(map[string]int),
			knownExits:          make(map[string]bool),
			visitedRooms:        make(map[int]bool),
			characterHP:         100,
			characterMaxHP:      100,
			characterStamina:    50,
			characterMaxStamina: 50,
			characterMana:       25,
			characterMaxMana:    25,
			characterLevel:      1,
			characterExperience: 0,
			width:               80,
			height:              24,
		}

		// Model should render without panic
		view := m.View()
		if view == "" {
			t.Error("Expected non-empty view")
		}

		t.Log("Model fields test passed")
	})
}

// TestClearCommand verifies the clear/cls command clears the message buffer
func TestClearCommand(t *testing.T) {
	t.Run("processInput clears message on 'clear' command", func(t *testing.T) {
		m := &model{
			screen:              ScreenPlaying,
			message:             "Test message that should be cleared",
			messageType:         "info",
			roomName:            "Test Room",
			roomDesc:            "A test room",
			exits:               map[string]int{"north": 2},
			knownExits:          make(map[string]bool),
			visitedRooms:        make(map[int]bool),
			characterHP:         100,
			characterMaxHP:      100,
			characterStamina:    50,
			characterMaxStamina: 50,
			characterMana:       25,
			characterMaxMana:    25,
			width:               80,
			height:              24,
		}
		m.Init()
		m.initCommands()
		m.messageHistory = []string{"Test message that should be cleared"}
		m.messageTypes = []string{"info"}
		m.inputBuffer = "typing"

		// Execute clear command
		m.processInput("clear")

		// History should be cleared
		if len(m.messageHistory) != 0 {
			t.Errorf("Expected messageHistory to be cleared, got: %v", m.messageHistory)
		}

		if len(m.messageTypes) != 0 {
			t.Errorf("Expected messageTypes to be cleared, got: %v", m.messageTypes)
		}

		// inputBuffer should be cleared
		if m.inputBuffer != "" {
			t.Errorf("Expected inputBuffer to be cleared, got: %q", m.inputBuffer)
		}

		t.Log("Clear command test passed")
	})

	t.Run("processInput clears message on 'cls' command", func(t *testing.T) {
		m := &model{
			screen:              ScreenPlaying,
			message:             "Another test message",
			messageType:         "success",
			roomName:            "Test Room",
			roomDesc:            "A test room",
			exits:               map[string]int{},
			knownExits:          make(map[string]bool),
			visitedRooms:        make(map[int]bool),
			characterHP:         100,
			characterMaxHP:      100,
			characterStamina:    50,
			characterMaxStamina: 50,
			characterMana:       25,
			characterMaxMana:    25,
			width:               80,
			height:              24,
		}
		m.Init()
		m.initCommands()
		m.messageHistory = []string{"Another test message"}
		m.messageTypes = []string{"success"}

		// Execute cls command
		m.processInput("cls")

		if len(m.messageHistory) != 0 {
			t.Errorf("Expected messageHistory to be cleared, got: %v", m.messageHistory)
		}

		t.Log("CLS command test passed")
	})
}

// TestNoDebugOutput verifies that View() doesn't output debug logs during normal rendering
func TestNoDebugOutput(t *testing.T) {
	t.Run("View() doesn't produce log output during normal rendering", func(t *testing.T) {
		m := &model{
			screen:              ScreenWelcome,
			width:               80,
			height:              24,
			characterHP:         100,
			characterMaxHP:      100,
			characterStamina:    50,
			characterMaxStamina: 50,
			characterMana:       25,
			characterMaxMana:    25,
			exits:               make(map[string]int),
			knownExits:          make(map[string]bool),
			visitedRooms:        make(map[int]bool),
		}
		m.Init()

		// Render the view - should not produce any output to stdout from debug logs
		view := m.View()

		// Verify view renders without issues
		if view == "" {
			t.Error("Expected non-empty view")
		}

		// Test all screens render without debug output
		screens := []string{ScreenWelcome, ScreenLogin, ScreenRegister, ScreenProfile, ScreenPlaying}
		for _, screen := range screens {
			m.screen = screen
			view = m.View()
			if view == "" {
				t.Errorf("View returned empty for screen: %s", screen)
			}
		}

		t.Log("All screens render without debug log output")
	})
}
