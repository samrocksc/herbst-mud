---
id: ADR-0007
title: Guild Halls — Room Policies, Combat Modes, Class Gating, Trainers
date: 2026-12-04
status: accepted
supersedes: none
deciders: Sam Clark, Leonardo
---

# ADR-0007 — Guild Halls

## Context
Guild halls need four mechanics (seeded test data: Denrique's Pizzeria block, world 2, rooms 1418–1422; `pizza_chef` class faction id 80). Same rules must serve any future guild — content-agnostic per ADR-0006: mechanics in code, data in Postgres.

## Decision
1. **Room policy is zone-level.** Zones (existing `zones`/`room_zones`) gain two optional fields: `combat_policy` (`free | no_combat | practice` — default `free`) and `required_faction` (nullable). Policy evaluated from the room's most restrictive zone; no zone ⇒ `free`. Rationale: policies are area-wide, one zone covers a hall, and rooms already sync `room_zones`. Room-level overrides are deferred until a real need appears.
2. **No-combat** is enforced at every combat entry point (ws attack/fight, NPC-chip Attack, ability targeting): a hostile action in a `no_combat` zone is refused with a server message naming the zone rule. No client-side knowledge needed (ADR-0006: client renders what server sends).
3. **Practice combat** is a server mode for the engagement: full round loop (d20, damage, stamina/mana costs) but (a) HP floors at 1 — death handling (death_service, respawn, loot) is skipped; (b) no XP awarded; (c) a separate `practice` damage category in combat logs. Exit into a `free` zone cancels the spar naturally.
4. **Gated access** is enforced in the movement path: moving into a zone with `required_faction` set fails with a clear refusal (the character must hold a faction of the named id, or — for class zones — a faction in the `class` category matching the zone gate). Admin UI sets `required_faction` on the zone (factions already have a `class` category).
5. **guild trainers are NPCs with a template flag** `trainer: true` (plus optional `trainer_faction`). A new player command `train [ability]` + NPC dialog lists teachable abilities filtered by the player's faction; teaching grants the ability to an empty slot (or upgrades level later). Cost/XP hooks exist but default to free in v1 data.
6. **Seeding**: guild zones/rooms/classes are content — created via admin UI or idempotent dbinit seed, not code defaults (ADR-0006).

## Consequences
- New zone fields need ent schema + migrations in server/ and (schema parity) herbst/.
- Combat entry refactor centralizes the "can this fight start here / between these two" check (one gate used by ws + chip + ability paths).
- Movement failure UX returns a server message (existing pattern).
- Practice mode adds a small branch in combat_service_impl around death/XP, keeping the round engine shared.

## Alternatives rejected
- Per-room policy columns (drift-prone; policies are area concepts).
- Client-side combat refusal (violates content-agnostic server authority).
- Faction rooms table (zones already exist; don't add a parallel structure).
