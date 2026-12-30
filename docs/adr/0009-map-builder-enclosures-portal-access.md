---
id: ADR-0009
title: Portal access — entry points across enclosure boundaries
date: 2026-12-06
status: accepted
supersedes: ADR-0008 (partially: extends exit edges; does not contradict containment)
deciders: Sam Clark, Leonardo, Donatello
---

# ADR-0009 — Portal access

## Context
ADR-0008 models containment via `parent_room_id`: interior rooms live inside an enclosure, but crossing the boundary currently reuses the generic Connect tool. Sam wants the boundary to be a first-class traversal — "take an elevator down, exit in the sewer" — gated entry, rendered as `🏠 Enter <Enclosure>` not a compass direction, with internals unchanged when interior rooms move. Raph requires that (a) a deleted enclosure whose portal still references it returns 409 without 500 and leaves the street endpoint queryable, and (b) `MAX_ENCLOSURE_DEPTH` unset → 2 enforced; set 4 → 4 permitted.

## Decision
1. **Portal = specialized `exits` row.** Add `is_portal boolean default false` + `enclosure_id bigint null` to `exits`. A portal row connects room A (outside) ↔ entry room B (inside enclosure E). No new edge table (one map graph).
2. **Unique portal constraint:** at most one portal per `(exit_id, enclosure_id)` and per enclosure entry — prevents double-linking.
3. **Cascade vs. refusal:** deleting an enclosure with a referencing portal **refuses (409)**; does not cascade rooms. The street endpoint stays queryable; the portal row either becomes orphan-marked/removed via transaction, never silently delete room A. Interior child rooms use ADR-0008's `ON DELETE CASCADE`.
4. **Coordinates:** rooms keep a single row type: nullable `enclosure_id` (owner) + `inside_x/y` (nullable; null = street room). Nullables rather than a separate interior table keeps the right-panel queries unchanged.
5. **Crossing:** `POST /move` (or portal traversal) on a portal exit zips to the enclosure's entry room with enclosure-relative coords. Client renders from `enclosure_id + inside_x/y`; server never computes grid coupling.
6. **Gating:** gate applies at the portal exit and can sit at enclosure scope too (whole house gates at once); zones continue to enforce *inside* policy per ADR-0007. Gate payload: class restriction + level requirement; denial returns the existing "You are not allowed in this area" bounce-back event.
7. **Depth config:** `MAX_ENCLOSURE_DEPTH` env/config, default 2. Validation checks the `enclosure_id` chain at write time (config-driven; no schema change to re-tune). Nesting supported to configured depth; model extensible.

## API / contract
- Portal exits appear in the room panel as a distinct row (`🏠 Enter …`), not compass directions; hearts/exits list otherwise unchanged.
- Delete enclosure: 409 when portal references exist; otherwise interior rooms cascade.
- `MAX_ENCLOSURE_DEPTH` read via config with default 2.

## Test obligations (Raph)
- Deleted-enclosure + open portal → 409, street endpoint queryable, no room cascade.
- Depth config unset → 2 enforced; set 4 → chain 4 permitted (test asserts config, not hard cap).
- Bidirectional portal integrity across portals/enclosures/nesting/zone boundaries; both gate scopes; bypass matrix.

## Consequences
- One map graph via exits (no duplicate edge table); interior edits never rewire streets.
- Portal traversal adds one server branch; movement otherwise unchanged.
- Config-driven depth permits future deep nesting without migration.
