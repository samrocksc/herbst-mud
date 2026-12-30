# TASK-011 — Map edges: orthogonal lines + direction-true layout

**Status:** Review (implemented 2026-12-04 — uncommitted, awaiting Sam diff review + Raphael browser QA via /admin-crawler) · **Priority:** P1 (Sam-reported with screenshot, Map Builder Floor 1 world 2)
**Symptom:** Map Builder edges are diagonal spaghetti — none of the green lines between room cards are horizontal/vertical, and lines visibly contradict their direction labels ("north" edges angle southwest). Overlapping/crossing lines obscure the topology. Room card anchors attach at arbitrary points.
**Evidence:** Sam screenshot 2026-12-04 (upload_a4ksm809.png, Map Builder — Floor 1). Re-raises a 2026-06-30 finding that was never implemented.

## Root cause (verified in code, admin/src/components/map/)
1. `ExitLineRenderer.tsx` draws straight **center-to-center** segments between whatever x/y positions rooms happen to have. `anchorOnEdge()` snaps each endpoint to the _nearest_ card edge by angle — useful polish, but it does NOT make the line orthogonal.
2. Node positions come from `useNodeLayout.ts` (BFS from an anchor) plus `resolveOverlaps()` (which pushes overlapping cards apart in arbitrary directions, destroying any axis discipline the BFS laid down).
3. The exit direction (`north`/`east`/…) is *never used* to constrain geometry — a room exits "north" yet sits southwest of its target.

Note: edge geometry is render-time only (rooms.exits JSONB stores `{dir: targetId}`; positions live in the admin layout state), so this is admin-only — no schema/DB work.

## Scope
1. **Direction-aware orthogonal edges** (ExitLineRenderer): from the exit's direction, exit a cardinal edge center (north → top-center, east → right-center, …) and route to the target with an **elbow path** (one 90° bend): travel axis of the direction first, then perpendicular. Straight line when centerlines align on the exit axis. Angle-anchor helper is replaced by direction-based edge selection.
2. **Layout obeys direction** (useNodeLayout): BFS neighbors get placed at `parent + DIRECTION_OFFSETS[dir]` (grid step, e.g. 260×180) instead of free positions; revisits/cycles get the next free slot on the implied axis. `resolveOverlaps` must preserve axis discipline: push only on the axis *perpendicular* to the connecting edge, never swap a room's axis-side relative to its parent.
3. **Drag-end snap**: dragging a room re-enforces nothing about topology (it's cosmetic), but must snap onto the same grid and must not be silently overwritten on next layout pass.
4. **Regression risk**: revisit BFS (revisits no-op), multi-floor (Z levels) and the anchor logic — keep those behaviors; only geometry changes.

## Files
- `admin/src/components/map/ExitLineRenderer.tsx` (direction anchors + elbow path, keep hover/interactivity)
- `admin/src/hooks/useNodeLayout.ts` (directional placements)
- `admin/src/hooks/useMapState.ts` (drag-end grid snap)
- Tests: extend `ExitLineRenderer.test.tsx` + `DirectionUtils.test.ts`

## DoD (Raph)
- Floor 1 of world 2 relayout: every `north`/`south` edge renders vertical, every `east`/`west` edge horizontal, `ne/nw/se/sw` render as elbows with the bend respecting the diagonal.
- No line crosses a room card; overlapping pushes stay perpendicular to their edge.
- A room at "north" of nothing (phantom) still shows the dashed danger line.
- Existing map tests pass + new geometry tests; build + tsc clean.

## Implementation (2026-12-04, Donatello — done, see AGENT_KNOWLEDGE for full notes)

All in `admin/`, uncommitted. Dual renderer reality: the live Map Builder is `ReactFlowCanvas` (edges built in `useMapState`); `MapCanvas` + `ExitLines` is the SVG renderer (currently unwired at route level but kept correct). Both paths now produce direction-true orthogonal geometry.

1. **Edges orthogonal + direction-anchored** — `useMapState.reactFlowEdges` now uses RF `type: "step"` (right-angle routes) instead of the default bezier, with `sourceHandle: cardinalHandle(dir)` / `targetHandle: cardinalHandle(computeTargetHandle(...))` so ordinal exits clamp to a real RoomNode handle. `exitLineRenderer.tsx`: `directionAnchor()` picks the cardinal edge center (N → top-center, E → right-center) or the ordinal corner; `elbowPoints()` routes with ONE 90° bend — direction axis first (N/S + ordinals vertical-first, E/W horizontal-first), straight whenever the anchors share the exit axis; stale local node size (120×65) replaced with the real constants (140×100), which is why anchors previously attached at arbitrary points.
2. **Layout obeys direction** — `computeBfsLayout` places neighbors at `parent + DIRECTION_OFFSETS[dir]` steps (cardinals verbatim; ordinals a square-grid diagonal, grid-rounded); when the implied slot is taken, the target advances one full step further along the same axis (next free slot on the implied axis). Overlap relaxation is now edge-aware: pushes are **perpendicular to the mover's parent edge** (N/S → X, E/W → Y, ordinals → the perpendicular diagonal clamped to keep the child in its quadrant), mover is always the later-discovered BFS node so the anchor never moves and parents never shift, pushes are grid-rounded.
3. **Drag-end grid snap persists** — `useMapState` streams live RF drag positions via `handleNodesChange` (position changes only) and snaps on `handleNodeDragStop` with `snapToGrid` → `dragPositions` map → fed back into `useNodeLayout` as `fixedPositions`, so a drag survives layout passes; BFS seeds pins before placement (subtree re-anchors around them) and the relaxer never moves pins. `ReactFlowCanvas` wires `onNodesChange`/`onNodeDragStop` and hoists `nodeTypes` to module scope (recreated nodeTypes remounted every node and would have broken dragging).
4. **Preserved** — revisit first-visit final (revisits are still no-ops), floor ±1 anchor discovery, orphan grid below the layout, up/down exits skipped, phantom dashed danger line (now anchored at the direction edge instead of the card center).

## Verification (2026-12-04)

- Map tests: `vitest run src/components/map` → **5 files / 77 tests, all pass** (16 new: elbow-path geometry incl. an all-edges-orthogonal invariant, resolveOverlaps perpendicular/quadrant/anchor-immutable/no-mutation/grid tests, slot-advance, drag-pin + subtree layout, foreign-floor pin skip).
- Full `npm test`: **281/283 pass**; the 3 failing files / 2 failing tests are the pre-existing baseline (`SearchableSelect.test.tsx`, `abilities.new.test.tsx`, + 1 render-crash file) — unchanged by this task.
- `npx tsc --noEmit` passes. `tsc -b --force`: HEAD baseline 104 errors → **85**, with **zero remaining in any map file** (this task removed 11 pre-existing map-area errors; a parallel session removed 6 more unused-prop/dead-code errors; the leftovers are unrelated rot in abilities/triggers/factories/setupTests).
- `npx vite build` succeeds (6.58s). `npm run build` itself still exits red — blocked exclusively by the pre-existing tsc rot above, not by map code.
- Final lint pass (reconciling session): the task's own files eslint-clean — restored the dropped `react-refresh` disable above `resolveOverlaps`, corrected the `ReactFlowCanvas.tsx` mixed-types/interface enables, and pruned the briefly-reappeared unused `DirectionUtils` geometry helpers (`orthogonalEdgePath`/`snapToGrid` — the renderer uses its local `elbowPoints`, the hook exports its own `snapToGrid(p)`); scoped eslint over everything in this task is green.
- Behavior before → after: green bezier diagonal spaghetti contradicting direction labels → right-angle step edges clamped to the correct cardinal handles; center-to-center SVG lines with angle-snapped anchors (and 120×65 stale sizes) → direction-anchored single-bend orthogonal paths; overlapping cards left as-is → perpendicular-only nudges that keep axis-sides; no working drag → drag with live preview, grid snap on release, and persistence across relayouts.

- Parallel-session note: `RoomNode.tsx` (`pos` made optional), `MapCanvas.tsx`/`MapToolbar.tsx`/`RoomDetailPanel(.test)` dead-prop cleanup were reconciled into this working tree by another session and kept.

