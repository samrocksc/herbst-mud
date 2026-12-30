# ADR-0005 — Equipment equip flow: JWT protection + slot model

**Date:** 2026-11-29 · **Status:** Accepted (Sam: "make the most logical recommended choice and implement it")
**Related:** TASK-004, ADR-0004 (vendor purchase mints owned, unequipped instances)

## Context
Equip/unequip already exist (`PUT /equipment/:id/equip`, `PUT /equipment/:id/unequip`, `server/routes/equipment_routes.go`, client `equipItem`/`unequipItem` in `EquipmentScreen.tsx`). Two gaps:

1. **Security — medium:** `RegisterEquipmentEquipRoutes` is mounted on the **public router** (server/main.go ~line 303). No JWT, no owner check: any unauthenticated caller can equip/unequip any item instance by ID.
2. **Feature completeness:** equip is a bare `IsEquipped` boolean with no slot semantics. Sam wants boots purchasable and equippable end-to-end; without slots, two boots or two weapons can both be "equipped" simultaneously.

## Decision
1. **JWT + ownership (mandatory):** move equip/unequip under the protected `/api` group (`AuthMiddleware`), and enforce `equipment.character_id == authenticated character` (path-derived, same convention as the buy endpoint: buyer via `?character_id=`). Foreign or nonexistent character → 404/403, never silent.
2. **Slot model (recommended choice):** derive the slot from the equipment template's existing `slot` field (template already carries it — no new schema). Enforcement rules:
   - Equip sets `is_equipped=true`; equipping into a slot auto-unequips whatever currently occupies that slot on the same character (atomic, single tx — same pattern as buy).
   - One item per slot; unequip is always allowed (returns item to inventory).
   - No level/class gating in v1 — template `slot`-compatibility only. Stat aggregation from equipped items is **out of scope here** (combat integration follows separately).
3. **Client:** Inventory/Equipment surfaces both route through the protected endpoints unchanged (`equipItem` signature already passes `character_id`).

## Consequences
- Duplicate-slot conflicts resolve explicitly (old item unequips) instead of silently coexisting.
- Public unauthenticated equip disappears; matches the auth posture of every other player endpoint.
- Minimal schema churn: no migration; slot semantics ride on the existing template field.
