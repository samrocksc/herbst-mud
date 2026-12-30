package events

// XPChangedHook, when set, is invoked after a successful kill XP award so
// the routes layer can push fresh player state (gold/XP/vitals) to the
// WebSocket client. The bus publishes subscribers asynchronously, so the
// hook lets us react to XP changes without a routes→events import cycle.
var XPChangedHook func(characterID, newXP, delta int)
