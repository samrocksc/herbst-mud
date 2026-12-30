# TASK-017 — Room enclosures part 1: schema + API (ADR-0008)

**Status:** IMPLEMENTED 2026-12-06 (Go suite green; uncommitted per Sam's standing no-commit rule — awaiting diff review + Raphael QA). Originally DISPATCHED 2026-12-05 overnight (Sam asleep; program: TASK-021 spec debt → this → TASK-014 gate → TASK-018 UI → chefsmack live test)
**ADR:** docs/adr/0008-room-enclosures.md

## Implementation record 2026-12-06
- Schema/codegen: `rooms.parent_room_id` nullable int + self-FK `ON DELETE CASCADE` landed in **both** ent trees (`server/db`, `herbst/db`) with regenerated code; DB column + FK live.
- Repo (`repository/room_repo.go`): mechanical parent handling — create sets parent when > 0; update clear-on-0 (`<=0` → NULL) else set; `ListByParent` interior listing; `validateEnclosureParent` shared-world backstop (`ErrEnclosureRule`).
- Service (`service/room_service_impl.go`): placement validator (chain walk → self-parent / cycle / depth with sub-tree height, `depth+1+height > 2` refused), create-time world inheritance from the enclosure, idempotent re-send of the current parent, boundary checker (`sameOrEntry`) for the door-room convention. Refusals are 400-family sentinels naming the rule; connect boundary is 409.
- Routes: create/update accept `parent_room_id`; `GET /rooms/{id}/interior` (404 unknown); enclosure refusals mapped 400 (create) / default-400 (update); `ErrEnclosureBoundary` → 409 on connect; `room.enclosure` audit rows (set / unset / moved, with `previous_parent_room_id`) on create-with-parent and real parent changes only.
- Contract: `server/static/openapi.json` + `docs/API_REFERENCE.md` T-017 sections; Gherkin `features/admin-room-enclosures.feature`.
- Tests: `server/room_enclosure_test.go` — 21 subtests green in 125.8s: create inside/outside (+ audit row shape), unknown-parent / cross-world / depth-limit / self-parent / cycle / move-past-depth 400s naming rules, move-in/clear-0/move-across/idempotent PUTs with audit ops, interior listing (children only, 400/404 edges), cascade delete, boundary 409s (one-way both directions, interior→interior across enclosures refused) and 200s (door, sibling).
- DB hygiene: fixture rooms + audit rows deleted via `t.Cleanup`; after a watchdog-killed run leaked 16 rooms, swept via `psql` (`%encl1%` nanosecond pattern; 0 remain, world-2 real data untouched).
- Full suite: everything green except the pre-existing `TestRoomCRUD/CreateRoom` data-drift failure (the legacy test hardcodes exits to room 2, which no longer exists in the dev DB; refused by `validateExits` before any enclosure code). routes/dbinit/middleware/constants packages all pass.

## Sam's clarified decisions 2026-12-05 (binding)
- Refusal event contract = **structured WS event**: `{kind:'refusal', text:'You are not allowed in this area', tone:'negative', room:<id>}` — see TASK-014 for the gate; this task's API work MUST be spec-synced (TASK-021 rule).
- **OpenAPI spec is the contract** for the SSH-client adaptation; every new enclosure endpoint lands in `server/static/openapi.json` via `tools/openapi-gen/generate.sh` + `docs/API_REFERENCE.md` in this same change.

## Scope
1. Ent schema: `rooms.parent_room_id` nullable bigint, self-referencing FK `ON DELETE CASCADE`, world-scoped validation (parent and child must share world_id).
2. Room CRUD: create accepts `parent_room_id`; update allows moving a room into/out of an enclosure; refusal (400) if it would exceed 2 levels or cross worlds; refusal names the rule.
3. Rooms list payload gains `parent_room_id`; the map API gains `GET /api/rooms/:id/interior` (children of an enclosure room, same orthogonal shape as the standard list) — clients compute layout from exits as today.
4. Connect tool: when connecting a room *inside* an enclosure to one *outside*, only allowed from the enclosure entry room; 409 naming the convention otherwise. Audit log line `room.enclosure` on parent set/unset.
5. dbinit: no seed needed. Pilot target: link world-2 "Denrique's Pizzeria" (1418) as enclosure entry with interior rooms added by Sam.

## Verify (Raph DoD)
- Gherkin: features/admin-room-enclosures.feature.
- API: create inside/outside, move out, 400 on depth-3 + cross-world, cascade delete of enclosure drops interior rooms, connect boundary refusal.
- No regression to flat rooms (all existing layouts unchanged).
