package service

import (
	"context"
	"fmt"

	"herbst-server/db"
	"herbst-server/repository"
)

// Zone combat policy values (ADR-0007 §1).
const (
	CombatPolicyFree     = "free"
	CombatPolicyNoCombat = "no_combat"
	CombatPolicyPractice = "practice"
)

// CombatNotAllowedError is returned at every combat entry point when the
// acting character's room sits in a no_combat zone. The message names the
// zone so the refusal is actionable (ADR-0007 §2).
type CombatNotAllowedError struct {
	Zone string
}

// Error returns the player-facing refusal message naming the no_combat zone
// where combat was attempted.
func (e *CombatNotAllowedError) Error() string {
	return CombatZoneRefusalMessage(e.Zone)
}

// CombatZoneRefusalMessage is the player-facing refusal surfaced by the ws
// attack path and the damage REST route alike; the client only renders what
// the server sends (ADR-0006).
func CombatZoneRefusalMessage(zone string) string {
	return fmt.Sprintf("⚔ Combat is forbidden in %s — this is a peaceful zone.", zone)
}

// combatPolicyRank orders policies most-restrictive-wins: no_combat > practice > free
// (ADR-0007 §1 — a room belonging to several zones resolves to its toughest zone).
func combatPolicyRank(policy string) int {
	switch policy {
	case CombatPolicyNoCombat:
		return 2
	case CombatPolicyPractice:
		return 1
	default:
		return 0
	}
}

// CombatAllowedHere resolves the combat policy for a character's current room:
// room → zone ids → zones, most restrictive policy wins (ADR-0007 §1). A room
// with no zone membership — or with ghost zone ids whose zone rows are gone —
// is free. Reason names the zone that decided, for use in the refusal message.
// Lookup failures are infrastructure problems, not policy: they fail open.
func CombatAllowedHere(ctx context.Context, roomRepo repository.RoomRepo, zoneRepo repository.ZoneRepository, character *db.Character) (policy string, reason string, err error) {
	room, err := roomRepo.Get(ctx, character.CurrentRoomId)
	if err != nil {
		return CombatPolicyFree, "", nil
	}
	policy = CombatPolicyFree
	for _, zoneID := range room.ZoneIds {
		zone, zerr := zoneRepo.Get(ctx, zoneID)
		if zerr != nil {
			continue
		}
		if combatPolicyRank(zone.CombatPolicy) > combatPolicyRank(policy) {
			policy = zone.CombatPolicy
			reason = zone.Name
		}
	}
	return policy, reason, nil
}
