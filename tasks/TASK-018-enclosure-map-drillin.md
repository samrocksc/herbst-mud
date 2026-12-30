# TASK-018 — Enclosure drill-in UI

**Status:** IMPLEMENTED 2026-12-06 (admin map suite 15 files / 152 tests green; `npx tsc --noEmit` clean; uncommitted per standing no-commit rule — awaiting diff review + Raphael QA)

## Implementation record 2026-12-06 (Donnie 🟣 — admin-only, T-014 ws_routes untouched)
- **URL state:** `?enclosure=<id>` (the innermost drill target) rides `/map` next to `floor`/`room`; the breadcrumb stack is the `parent_room_id` walk upward (`drillStackFor`), so nested enclosures (ADR-0008 2-level depth) drill two layers deep. Floor switches clear the drill; Delete Floor is disabled while drilled in (`floorControlsDisabled`).
- **Data:** `useInteriorRooms(id)` → `GET /api/rooms/:id/interior` (prefix-keyed `["rooms","interior",id]` so every rooms mutation invalidates it for free), with the rooms cache as the fallback until the endpoint answers. `createRoomAsync` gains `parentRoomId`, mapped onto the verbatim `parent_room_id` wire key. The rooms list type carries `parent_room_id` + `zoneIds`.
- **Canvas:** outside-plane node/edge builders now EXCLUDE parented rooms (ADR-0008: interiors render only inside their enclosure). Layout runs `useZLevels` (a complete z-map over ALL rooms so delete-floor and the Z toolbar stay correct) + `computeBfsLayout` on the `parent_room_id == null` subset. Interior layer = the SAME T-011 engine on the enclosure's child sub-graph (synthetic z-levels, all level 0), drag pins filtered per-view. `buildRoomEdges` (extracted, shared by both planes) scopes edges to each subset — entry-room links never draw on the interior canvas but stay named in each card's exit list. Canvas remount key (`floor-N` vs `enclosure-N`) re-runs fitView → drill-in "zoom to interior", back re-fits the plane.
- **Cards (RoomNode):** "N inside" badge (click = drill in, keyboard accessible, stopPropagation) on every enclosure card; Mikey's dark double-ring (`0 0 0 2px #1e293b, 0 0 0 5px …`) on every enclosure EXCEPT the light-pink Chef's Guild card — detected by NAME (`isChefGuildEnclosure`, `/chef'?s? guild/i` + owns children; content-agnostic, no world/room id hardcode). Pink card body click drills in (Sam's binding "click = drill-in / zoom to interior"); pink wears its own pink double-ring. Zone color accent (first colored zone via `useZones`) renders on floor AND interior cards, skipped on the pink card.
- **Breadcrumb:** `MapBreadcrumb.tsx` — `🗺 World ▸ Floor ▸ [Enclosure ▸ interior]` under the toolbar; current segment is text, outer segments are jump buttons; `⬅ Back to floor` at depth 1, `⬅ Back to {parent}` deeper. MapToolbar de-absolute'd into the header flow.
- **Add Room inside:** toolbar "+" and the direction flow both set `parentRoomId` whenever an enclosure is open; blank-room posZ = the entry room's floor. `NewRoomModal` gains `insideEnclosure` (title "Add Room inside X" + parent_room_id hint); "🏛 Edit inside (N)" on the detail panel replaces the enclosure dead-end.
- **Connect inside:** `connectScopeFor` scopes source+target rooms to the enclosure's interiors + the entry room (door-room convention); `scopeLabel` hint names it; the server still 409s any other crossing regardless.
- **Delete:** RoomDeleteModal names the cascading interior rooms (`interiorChildCount`, computed in RoomDetailPanel from the rooms cache).
- **Guard:** a vanished drill target (deleted / moved out) self-heals back to the floor view.
- **Tests:** world-2 fixtures extended with enclosure sub-graphs (`world2PizzeriaInterior` = children of 1418; `world2ChefGuildInterior` = children of 1421 incl. a modelled Guild Annex so level 2 has a real lane) + invariant tests (cardinal lanes at owner + k·offset, grid-aligned, box-free, door-room links excluded from the interior lane set); `enclosureUtils.test.ts` (pink detection / child counts / drill stack / connect scope); `RoomNode.test.tsx` through the RF harness (badge click drills, dark ring vs pink, zone accent, plain-card selection intact); `MapBreadcrumb.test.tsx`; `NewRoomModal.test.tsx`. Map suite 15 files / **152 tests green**; jsdom gotcha carried over from T-019: RTL role queries fail on RF nodes — target `[data-room-id]` / testids.
- MapCanvas (legacy SVG renderer) untouched but kept compiling — the floor-plane `reactFlowNodes`/`reactFlowEdges` exports remain on the hook. Gherkin: `features/admin-map-enclosure-drillin.feature`.

**Sam's clarified decisions 2026-12-05 (binding):**
- **Light pink enclosure visual applies ONLY to the Chef's Guild enclosure inside Denrique's Pizzeria.** All other enclosures use Mikey's dark double-ring. Guild card: light-pink tint + "N inside" badge; click = drill-in / zoom to interior; breadcrumb + "⬅ Back to floor" per the spec.
- Pink is an enclosure visual, NOT a faction-gate visual (gates keep the faction-tint lock per TASK-014).
- Wire the drill-in reusing the T-011 orthogonal invariants on the interior sub-graph; `GET /api/rooms/:id/interior` provides children.

**Original scope below.** — Room enclosures part 2: Map Builder drill-in UI (ADR-0008)

## Scope
1. Room cards with children render an "N inside" badge; card context/action "Edit inside" (replaces dead-end when enclosures exist).
2. Breadcrumb `World ▸ Floor ▸ [Enclosure ▸ interior]` in the map header; breadcrumb segments navigate back up the stack without reload.
3. Interior view = second canvas layer over the same React Flow + orthogonal layout, filtered to the enclosure's child rooms; layout invariants (cardinal lanes, single bend, no overlap) hold on the interior sub-graph; extend the world-2 fixture invariant test with an enclosure case.
4. "Add Room" inside an enclosure pre-selects parent_room_id; Connect tool inside filters targets to the interior (+ entry-room outside links).
5. Zone color-coding (T-014 scope) applies to interior cards too.

## Verify (Raph DoD)
- Browser: drill into an enclosure, add a room inside, connect it to the interior chain, breadcrumb back, badge count updates; invariants green; delete enclosure cascades with confirm.
