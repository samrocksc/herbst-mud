# TASK-016 — Map Builder: attach existing rooms (connect exits)

**Status:** REVIEW (implemented + live-verified 2026-12-04, uncommitted — awaiting Sam diff review and Raphael QA)
**Owner:** Donatello (impl) / Raphael (DoD)
**ADR:** Not required — admin-only UI affordance over existing room-update route; content-agnostic paradigm (ADR-0006) unaffected.

## Problem
The Map Builder only supports creating new rooms. There is no way to attach an exit between two EXISTING rooms in the UI. Consequences:

- Dead-end chains can't be re-linked (observed post-purge: world 2 Sewer Tunnel rooms 6/448/495 have no inbound edge; world 15/16 equivalents exist).
- Admins who want to splice a room into a topology must edit `rooms.exits` JSONB by hand in SQL.
- Verified 2026-12-04: `rooms.exits` data is clean (0 dangling refs) — the gap is purely the missing feature.

## Requirements
1. **Connect Rooms tool** on the map surface:
   - Pick source room → pick direction (n/s/e/w/ne/se/sw/nw/u/d) → pick target room (existing, same world by default; cross-world target explicit opt-in).
   - Creates the exit on the source room AND the reciprocal exit on the target (opposite direction; verticals u⇄d). Option to create one-way only (checkbox, defaults reciprocal).
2. **Conflict guards** (server-side, in the room update path):
   - Source slot already has an exit in that direction → 409 with the current target named; no silent overwrite.
   - Reciprocal slot occupied on target → 409 listing the direction; one-way mode skips this check.
   - Target must exist and belong to a world the admin UI is editing (400 for cross-scope unless explicitly allowed).
3. **UI affordances:**
   - Toolbar button or right-click on a room card ("Connect room…") opening a small dialog: direction select + target room searchable select (use existing SearchableSelect pattern, world-filtered `?world_id=`).
   - After save, the new edge renders immediately with the same orthogonal/elbow rules as other edges (no manual position work — layout derives from exits).
4. **Same-floor default:** connecting to a room on another posZ is allowed only via u/d and shows the floor indicator.
5. **Audit:** log to room history/log viewer (existing log pipeline) — "admin <user> linked room X dir east → room Y".

## Follow-up (Sam, 2026-12-04 evening)
- Unify the map toolbar **"+"**: one plus control offering both **New room** and **Connect rooms** (direct fix; ConnectRoomsModal already exists in MapToolbar).

## Verification (Raph DoD)
- Gherkin feature: `features/admin-map-connect-rooms.feature`.
- Browser: attach a test-pair room to an existing world-2 dead end, verify edge renders with correct direction labels, reciprocal exit resolves both ways, delete the link (existing room-edit path removes exit), clean up any scaffold rooms created.
- Server: 409 on occupied slot, 400 on bad target, one-way mode works, no reciprocal.
- No regression to create-new-room flow.

## Implementation (2026-12-04, Donatello — uncommitted, awaiting Raphael QA)

**Server**
- `POST /api/exits/connect` (admin group: 401 no JWT, 403 non-admin). Structured body `{sourceRoomId, direction, targetRoomId, oneWay?}` → `RoomService.ConnectRooms` (`server/service/room_service_impl.go`) with sentinels in `server/service/interface.go`: `ErrConnectInvalidDirection` / `ErrConnectSelfRoom` / `ErrConnectCrossWorld` → 400, `ErrConnectSourceNotFound` / `ErrConnectTargetNotFound` → 404, `ErrConnectSlotOccupied` → 409 with the current target named.
- Validate-then-write: both slot checks (source direction slot; reciprocal on the target unless one-way) run before any repo write, so a 409 never leaves a half-edited topology.
- Idempotent-allow: a slot already pointing at the requested room is a compatible no-op (completes half-links — a dead end whose inverse exit already exists on the other side); only a foreign occupant conflicts.
- Audit: `room.linked` system_logs row (same shape the EventLogSubscriber writes; visible via `GET /api/event-logs`): "admin <user> linked room X (<name>) dir <dir> → room Y (<name>)" + ` (one-way)` suffix. Handler `server/routes/room_connect.go` (`auditRoomLink`), registered in `room_routes.go`.
- Tests: `server/exits_connect_test.go` — 13 subtests green: 401, 403, 400 malformed/missing/invalid-direction/self/cross-world, 404 source/target, 409 source-slot (names current target, no overwrite), 409 reciprocal + one-way escape hatch, 200 bidirectional with audit-row JSON assertions, 200 one-way, 200 half-link completion. Per-subtest name suffixes keep the audit filter scoped; rows are cleaned up in t.Cleanup.

**Admin**
- MapToolbar "🔗" button → new `ConnectRoomsModal.tsx`: source and target `SearchableSelect` over the world-filtered rooms list; direction dropdown from `ALL_DIRECTIONS` (the `DIRECTION_OFFSETS` set plus u/d); same-floor target filter for cardinal directions, all floors + floor indicator (source & target posZ) for u/d; reciprocal checkbox (default on — uncheck = one-way); server rejections (409 messages) surface inline and keep the modal open.
- `useRooms.ts`: `connectRoomsMutation` → `POST /api/exits/connect?world_id=` (exposed as `connectRoomsAsync`, `isConnectingRooms`); rooms-cache invalidation regenerates nodes/edges so the new edge renders immediately.
- `useMapState.ts`: connect modal state + `requestConnectRooms` / `cancelConnectRooms` / `confirmConnectRooms` (toast on success; rejections propagate to the modal). Wired in `map.index.tsx`; payload type `ConnectRoomsPayload` in `map/types.ts`.

**Verification**
- `go build ./...`, `go vet`, gofmt clean; `go test -run TestExitsConnect` ok.
- Admin `npx tsc --noEmit` exit 0; map suite 7 files / 93 tests green (baseline 77; +5 modal tests, +2 connect-lane tests).
- `npx vite build` ok.
- Connect-lane fixture tests (`world2-rooms.test.tsx`): a fresh connect lands the target exactly at parent + `DIRECTION_OFFSETS` (k=1) before any relax; completing the room 5 ⇄ 4 half-link keeps room 5 exactly one north slot from room 4 on the same column.
- Live (throwaway trio 1608/1609/1610 in world 2, created then deleted): bidirectional 200 with both exits verified; 409 source slot names current target; 409 reciprocal; one-way skips; idempotent re-connect 200; 400 invalid direction / self / cross-world; 404 missing; `room.linked` audit rows confirmed in system_logs including one-way. Search-select data path (`GET /api/rooms?world_id=2&search=`) verified with 3 hits before connect and 0 after cleanup. `make reload-web` rebuild + restart, healthz 200. No DB scaffold remains (audit log rows retained — append-only trail).
- Left for Raphael: browser smoke of the modal and immediate edge render (admin-crawler).
