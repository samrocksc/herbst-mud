package main

import (
	"fmt"
	"os"
	"time"

	"github.com/charmbracelet/bubbles/spinner"
	"github.com/charmbracelet/bubbles/textinput"
	"github.com/charmbracelet/bubbles/viewport"
	"github.com/charmbracelet/ssh"
	"herbst/combat"
	"herbst/db"
	"herbst/debuglog"
	"herbst/effects"
	"herbst/questservice"
)

type model struct {
	connectedAt time.Time
	session     ssh.Session
	client      *db.Client
	width       int
	height      int
	err         error

	// Screen state
	screen string

	// World state
	currentWorld string

	// World selection cursor
	worldCursor int // Cursor for j/k navigation on world selection screen

	// Auth state
	currentUserID   int
	currentUserName string
	characterToken  string // Token for character-specific API access

	// Input handling
	textInput textinput.Model

	// Login/Register input state
	inputField    string // "username" or "password"
	loginUsername string
	loginPassword string

	// Player state
	currentRoom int
	respawnRoom int // bind point room ID
	roomName    string
	roomDesc    string
	exits       map[string]int
	inputBuffer string
	message     string
	messageType string // "success", "error", "info"

	// Menu navigation state
	menuCursor int
	menuItems  []string

	// Character state
	currentCharacterID   int
	currentCharacterName string
	characterRace        string
	characterClass       string
	characterGender      string
	characterDescription string
	characterHP          int
	characterMaxHP       int
	characterStamina     int
	characterMaxStamina  int
	characterMana        int
	characterMaxMana     int
	characterLevel       int
	characterExperience  int
	characterSkillTech   int

	// Profile editing state
	editField string // "gender" or "description"

	// Loading state
	spinner        spinner.Model
	isLoading      bool
	loadingMessage string

	// Scrollable viewport
	viewport viewport.Model

	// Room tracking
	visitedRooms map[int]bool
	knownExits   map[string]bool

	// Room items & characters
	roomItems      []RoomItem
	roomCharacters []RoomCharacter

	// Debug mode
	debugMode bool
	isTest    bool
	debugLog  *debuglog.Logger

	// Message history
	messageHistory []string
	messageTypes   []string
	historyOffset  int
	maxHistory     int
	isScrolling    bool

	// Command history (for up/down arrow navigation)
	commandHistory []string
	historyIndex   int

	// Combat state
	inCombat           bool
	combatTarget       *RoomCharacter
	combatManager      *combat.CombatManager
	combatID           int
	combatLog          []string // Combat messages for display
	combatQueuedAction string   // Action queued for next tick
	combatJustStarted  bool     // Flag to start tick timer

	// Classless combat skills (slots 1-5)
	combatSkills *CombatSkillState

	// Command registry
	commands *CommandRegistry

	// Effects service (data-driven hooks and effects)
	effectsService *effects.Service

	// Quest service (data-driven quest tracking)
	questService *questservice.Service

	// NPC skill cooldown (for enemy skills)
	npcSkillCooldown int

	// Skill selection state
	skillSelectSlot   int // Which slot we're selecting for (1-5)
	skillSelectCursor int // Cursor position in the list

	// Equipped potion (R slot)
	equippedPotion *EquippedPotion

	// Conversation state (dialog tree)
	conversation *ConversationState

	// Chat state (cooldowns, ignores, channels)
	yellCooldown   *time.Time // Cooldown for yell command
	shoutCooldown  *time.Time // Cooldown for shout command
	lastTeller     string     // Last player who sent a tell (for reply)
	ignoredPlayers []string   // List of ignored player names
	activeChannels []string   // List of subscribed channel names

	// Character selection state
	selectedWorldCharacters []CharacterInfo // Characters in selected world
	isCreatingCharacter     bool            // Flag for character creation flow

	// Character selection cursor (j/k navigation)
	characterCursor int // Cursor for character selection list

	// Character creation cursor (j/k navigation for race/class)
	createCursor int // Cursor for race or class selection during creation
}

// CharacterInfo holds basic character info for selection screen
type CharacterInfo struct {
	ID           int
	Name         string
	Race         string
	Class        string
	Level        int
	Gender       string
	Hitpoints    int
	MaxHitpoints int
}

// EquippedPotion represents a potion equipped in the R slot
type EquippedPotion struct {
	ID             int    `json:"id"`
	Name           string `json:"name"`
	Description    string `json:"description"`
	EffectType     string `json:"effectType"`
	EffectValue    int    `json:"effectValue"`
	EffectDuration int    `json:"effectDuration"`
}

// combatTickMsg is sent on each combat tick interval
type combatTickMsg time.Time

// regenTickMsg is sent on each regeneration tick interval
type regenTickMsg time.Time

// RoomItem represents an item in a room for display
type RoomItem struct {
	ID              int            `json:"id"`
	Name            string         `json:"name"`
	Description     string         `json:"description"`
	ExamineDesc     string         `json:"examineDesc"`
	HiddenDetails   []HiddenDetail `json:"hiddenDetails"`
	HiddenThreshold int            `json:"hiddenThreshold"`
	IsImmovable     bool           `json:"isImmovable"`
	Color           string         `json:"color"`
	IsVisible       bool           `json:"isVisible"`
	ItemType        string         `json:"itemType"`
	Weight          int            `json:"weight"`
	ItemDamage      int            `json:"itemDamage"`
	ItemDurability  int            `json:"itemDurability"`
	RevealCondition map[string]any `json:"revealCondition"`
}

// RoomCharacter represents a character in a room
type RoomCharacter struct {
	ID            int    `json:"id"`
	Name          string `json:"name"`
	IsNPC         bool   `json:"isNPC"`
	Level         int    `json:"level"`
	Class         string `json:"class"`
	Race          string `json:"race"`
	UserID        int    `json:"userId"`
	HP            int    `json:"hp"`
	MaxHP         int    `json:"maxHp"`
	XpValue       int    `json:"xpValue"`
	NpcTemplateID string `json:"npcTemplateId"`
	LastSeenAt    string `json:"lastSeenAt,omitempty"`
}

// Note: HiddenDetail is defined separately in examine_skill.go for that system
type InventoryItem struct {
	ID          int    `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	ItemType    string `json:"itemType"`
	IsEquipped  bool   `json:"isEquipped"`
	Rarity      string `json:"rarity"`
}

// auditLogf emits an audit log entry to the admin log viewer.
// Unlike debugLogf, this fires unconditionally (always-on audit trail).
// Uses user name when no character is loaded (login/logout events).
func (m *model) auditLogf(format string, args ...any) {
	if m.debugLog == nil {
		return
	}
	msg := fmt.Sprintf(format, args...)
	charID := m.currentCharacterID
	roomID := m.currentRoom
	// If no character is loaded yet, tag with user ID (negative = user-level event)
	if charID == 0 {
		charID = -m.currentUserID
		roomID = 0
	}
	m.debugLog.Log(charID, roomID, "%s", msg)
}

// debugLogf emits a structured debug log entry to the admin log viewer.
// Only emits when debugMode is enabled. The message is prefixed with [char:Name]
// and tagged with the character's ID and current room for filtering.
func (m *model) debugLogf(format string, args ...any) {
	if !m.debugMode || m.debugLog == nil {
		return
	}
	m.debugLog.Log(m.currentCharacterID, m.currentRoom, "[char:%s] "+format, append([]any{m.currentCharacterName}, args...)...)
}

// RESTAPIBase is the base URL of the herbst server's HTTP API; init() reads
// it from the API_BASE_URL environment variable, defaulting to
// http://localhost:8080.
var RESTAPIBase string

func init() {
	RESTAPIBase = os.Getenv("API_BASE_URL")
	if RESTAPIBase == "" {
		RESTAPIBase = "http://localhost:8080"
	}
}

// StartingRoomID is the ID of the room players start in.
// This is a fallback constant — the server queries for the actual
// root/starting room at login time.
var StartingRoomID = 5

// Screen states
const (
	ScreenWelcome         = "welcome"
	ScreenLogin           = "login"
	ScreenRegister        = "register"
	ScreenPlaying         = "playing"
	ScreenProfile         = "profile"
	ScreenEditField       = "edit_field"
	ScreenCombat          = "combat"
	ScreenSkillSelect     = "skill_select"
	ScreenWorldSelect     = "world_select"
	ScreenCharacterSelect = "character_select"
)
