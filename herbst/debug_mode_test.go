package main

import (
	"strings"
	"testing"
)

// TestDebugModeCommand tests the debug command handler (test-character gate).
func TestDebugModeCommand(t *testing.T) {
	m := &model{
		isTest:     true,
		debugMode:  false,
		maxHistory: 100,
	}

	// Test debug on
	m.handleDebugCommand("debug on")
	if !m.debugMode {
		t.Error("Expected debugMode to be true after 'debug on' for a test character")
	}

	// Test debug off
	m.handleDebugCommand("debug off")
	if m.debugMode {
		t.Error("Expected debugMode to be false after 'debug off'")
	}

	// Test debug toggle with different variations
	m.handleDebugCommand("debug true")
	if !m.debugMode {
		t.Error("Expected debugMode to be true after 'debug true'")
	}

	m.handleDebugCommand("debug false")
	if m.debugMode {
		t.Error("Expected debugMode to be false after 'debug false'")
	}

	// Test invalid subcommand
	m.handleDebugCommand("debug invalid")
	if m.debugMode {
		t.Error("Expected debugMode to remain false after invalid command")
	}
}

// TestDebugModeGateNonTestCharacter: non-test characters must not be able to
// enable debug mode.
func TestDebugModeGateNonTestCharacter(t *testing.T) {
	m := &model{isTest: false, debugMode: false, maxHistory: 100}
	m.handleDebugCommand("debug on")
	if m.debugMode {
		t.Error("Expected debugMode to stay false for a non-test character")
	}
	if m.messageHistory[0] != "Debug mode is only available to test characters." {
		t.Errorf("Unexpected gate message: %q", m.messageHistory)
	}
}

// TestDebugModeView tests that the room id appears in View when debug is on.
func TestDebugModeView(t *testing.T) {
	m := &model{
		screen:              ScreenPlaying,
		isTest:              true,
		debugMode:           true,
		currentRoom:         42,
		roomName:            "Test Room",
		roomDesc:            "A test room",
		exits:               map[string]int{"north": 2},
		knownExits:          map[string]bool{},
		visitedRooms:        map[int]bool{},
		characterHP:         100,
		characterMaxHP:      100,
		characterStamina:    50,
		characterMaxStamina: 50,
		characterMana:       25,
		characterMaxMana:    25,
		width:               100,
		height:              30,
	}

	view := m.View()
	if !strings.Contains(view, "Room: 42") {
		t.Errorf("Expected View to contain 'Room: 42' when debugMode is true, got: %s", view)
	}

	// Debug off: the bracketed room id must not appear.
	m.debugMode = false
	view = m.View()
	if strings.Contains(view, "[Room: 42]") {
		t.Errorf("Expected View NOT to contain '[Room: 42]' when debugMode is false, got: %s", view)
	}
}

// TestDebugModeStatus tests the status/usage messages for debug commands.
func TestDebugModeStatus(t *testing.T) {
	m := &model{isTest: true, debugMode: true, maxHistory: 100}

	m.handleDebugCommand("debug on")
	if m.messageHistory[0] != "Debug mode: ON (Room ID will show in status bar)" {
		t.Errorf("Unexpected message: %s", m.messageHistory)
	}

	m.handleDebugCommand("debug off")
	if m.messageHistory[1] != "Debug mode: OFF" {
		t.Errorf("Unexpected message: %s", m.messageHistory)
	}

	m.debugMode = true
	m.handleDebugCommand("debug")
	if m.messageHistory[2] != "Debug mode: ON (Room ID visible in status bar)" {
		t.Errorf("Unexpected message for status check: %s", m.messageHistory)
	}

	m.debugMode = false
	m.handleDebugCommand("debug")
	expectedMsg := "Debug mode: OFF\nUsage: debug on | debug off | debug info"
	if m.messageHistory[3] != expectedMsg {
		t.Errorf("Expected message %q, got: %s", expectedMsg, m.messageHistory)
	}
}
