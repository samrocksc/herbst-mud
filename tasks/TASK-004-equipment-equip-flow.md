# TASK-004 — Secure + slot-aware equipment equip flow

**Parent:** STORY-001 · **Priority:** high · **Status:** In Review (uncommitted, awaiting Sam diff review + Raphael QA) · **ADR:** docs/adr/0005-equipment-equip-flow.md

## Problem
1. Equip/unequip routes are **public** (no JWT, no ownership check) — any caller can equip any item.
2. Equip is a bare boolean; no slot enforcement — two items can occupy the same implied slot.

## Scope (per ADR-0005)
- Move `RegisterEquipmentEquipRoutes` under the protected `/api` group; enforce owner match (`character_id` query param must own `equipment/:id`), structured errors 400/401/403/404.
- Slot-aware equip: slot derived from equipment template; equipping auto-unequips the current occupant of that slot (atomic tx + rollback, test-backed like `server/shop_buy_test.go`); unequip always allowed; no level/class gating in v1; no stat aggregation in v1.
- Client: **feed live character inventory into the CharacterPanel** — replace the `INITIAL_INVENTORY` empty placeholder in `GameScreen.tsx` with real item data so purchased/bought items appear in the panel (verify against `getCharacterEquipment` / inventory API). No signature changes to `equipItem`/`unequipItem`.

## DoD
- Go build/tests green incl. new equip tests (owner mismatch, slot swap, unequip, unauthenticated 401).
- Web tsc + vite + vitest green.
- Raphael: buy item → equip → auto-unequip previous slot occupant → unequip, all as smack in the live UI, per `features/player-equipment-equip.feature`.
