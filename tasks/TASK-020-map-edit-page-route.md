---
id: TASK-020
title: Map Builder — routed Room Edit page (MapEditPage) per design spec §4
created: 2026-12-05
updated: 2026-12-05
type: task
status: review (implemented + live-verified 2026-12-05, Donatello — awaiting Sam diff review + Raphael QA)
assignee: donatello
adr: ADR-0008
spec: docs/design/map-builder-specc.md (§3.3 + §4 MapEditPage)
mockups: docs/design/map-builder-edit.html
tags: [map-builder, routing, editor, design-implement]
---

# MapEditPage — routed Room Edit (design implementation)

Sam approved the Map Builder design package (mockups + `map-builder-specc.md`) on 2026-12-05
and the edit-page revision: **no modal — Edit Room navigates to a real page.**

## Reference design (frozen, do not redesign)
- `docs/design/map-builder-specc.md` — §3.3 (RoomDetailPanel = read-only summary; Edit Room = navigator) and §4 MapEditPage.
- `docs/design/map-builder-edit.html` — visual reference for the edit page (token set from admin/src/index.css; no rebrand).
- Interaction contract: **the URL always carries the room id**. Sam's verbatim target:
  `http://100.67.206.65:5173/map?room=1419/edit` — reconcile the exact TanStack Router shape
  (file-route candidate below); the contract, not the literal segment, is the requirement.

## Scope
1. **New route** `admin/src/routes/map.$roomId.edit.tsx` (or equivalent child of /map keyed to
   room id) — deep-linkable: a fresh tab loads straight to the correct room; invalid id renders
   the existing inline error style, not a crash.
2. **Edit page layout** per mockup: origin-context breadcrumb
   (`World ▸ Floor 3 ▸ Denrique's Pizzeria ▸ interior ▸ Pizzeria Front (#1419)` style — clickable
   crumbs abandon the edit), room context header (#id, world), full **RoomEditor field vocabulary**
   (name, description, atmosphere, tags, posZ, per-direction exits, zoneIds, root/starting toggles),
   footer `Save` + `Cancel`, **dirty-change guard** on breadcrumb/back navigation with dirty fields.
3. **Save**: preserve the existing version-guard behavior of `updateRoom` (PUT /api/rooms/:id).
   On success navigate back to the map.
4. **State restoration on return**: map restores plane (exterior / enclosure interior — interior is
   T-018 future work, so v1 restores `floor` + selection), selected room highlighted (yellow/red),
   zoom preserved where feasible. Selection resolves from the URL room id, so Save → back → the
   room is selected without a prior click.
5. **RoomDetailPanel** (`admin/src/components/map/RoomDetailPanel.tsx`): becomes a read-only
   summary; the "Edit Room" button becomes a navigator to the edit route carrying the room id
   (replace the current in-panel edit form wiring, not delete the data flow).
6. Remove any dead in-panel edit remnants; run `npx tsc --noEmit` after deletions and check callers
   for missing/unused props (Vite HMR masks these — see standing lesson).

## Out of scope (v1)
- Enclosure drill-in / interior canvas (T-018) — breadcrumb renders exterior context only.
- New room creation flows (unified "+" already shipped in T-012 run).
- Exit-move/reconnect affordances (connect-only per T-016).

## Constraints (standing)
- No commits — leave everything in the working tree for Sam's review.
- No DB scaffolds; if verification needs rooms, use throwaway rooms named `Editor Route <ts>`,
  verify, then delete them (rooms w2 baseline 55 + known real rooms; must return to 55).
- VM-local binaries only (`/usr/local/bin/opencode`, Go at /usr/local/go/bin/go).
- Sam's TS style: functional-lite, readonly types, no classes/interfaces, explicit errors, pino logging.
- Tests: add a route-level vitest covering (a) deep-link load by id, (b) invalid id error path,
  (c) Save navigates back with the room selected. Extend the existing map suite, keep it green.

## Acceptance criteria
- [x] Navigating `Edit Room` from the panel lands on a child-of-/map route with the room id in the URL — `/map/rooms/$roomId/edit`
- [x] Fresh tab on the edit URL loads the correct room (deep-link)
- [x] Save → back to map; the edited room is selected; PUT 200 verified
- [x] Cancel with dirty fields prompts the confirm style; discard returns without saving
- [x] Invalid room id → inline error, no crash
- [x] tsc clean; map suite green; throwaway rooms deleted (**w2 back to live pre-task 59** — Sam's stated 55 did not match the live DB; the delta is parallel-session `Eastway` rooms 1856–1860, verified not this task's fixtures and left untouched — see implementation notes)

---

## Implementation notes (Donatello, 2026-12-05 — uncommitted)

- **Route**: `admin/src/routes/map.rooms.$roomId.edit.tsx` → `/map/rooms/$roomId/edit`
  (child of `/map` keyed to room id; `floor` rides in the search via `validateSearch`).
  Reconciles Sam's verbatim `?room=1419/edit` shape — the contract (the URL always
  carries the room id) is what's honored. routeTree regen via `npm run build:routes`.
- **MapEditPage** (`admin/src/components/map/MapEditPage.tsx`): props-driven — the
  route file wires `useParams`/`useSearch`/`useNavigate` into it. Abort states
  (non-numeric id, rooms error, unknown id) render the FormError inline style plus a
  loading state. Origin crumbs `World ▸ Floor N ▸ Name (#id)` (accent pill); dirty
  guard reuses the Modal confirm style (`Keep editing` / `Discard changes`) for
  crumb / Back-to-map / Cancel. Save → success toast → `/map` with `{room, floor}`
  (floor = origin param, or the room's new posZ after a posZ edit; floor 0 omitted,
  matching the map's own search convention). Selection restores from the URL room id
  via the existing `useMapState` sync.
- **RoomEditor** refactor (reused in-page, panel chrome dropped): async save via
  `updateRoomAsync` — on failure (e.g. 409) the server message renders inline and the
  editor stays open. The PUT version is read from the **live rooms cache** at save
  time (exit endpoints bump server versions; plain PUTs do not — the guard fires only
  when version > 0 and differs, so stale caches would false-conflict). Dirty tracking
  excludes exits (they commit immediately) and normalizes tags/zone order.
- **In-panel edit removal**: `RoomDetailPanel` untouched (already read-only; Edit Room
  → `onEditRoom` callback). `map.index.tsx` navigates instead of swapping in
  `RoomEditor`; `useMapState` lost `editingRoom`/`handleEditRoom`; dead
  `map.index.tsx.orig` deleted. `ReactFlowCanvas.test.tsx` harness simplified.
- **Tests**: `MapEditPage.test.tsx` (16 route-level cases: deep-link, invalid/unknown/
  loading, save→version+toast+back, live version, 409 stays, posZ→floor, clean cancel,
  dirty guard ×3, crumbs ×2) + `RoomDetailPanel.test.tsx` Edit-Room nav contract. Map
  suite 12 files / 128 tests green. The tests caught a real bug: Back-to-map dropped
  the floor for deep-links without `?floor=` — fixed to return with room + origin floor.
- **Gates**: `npx tsc --noEmit` exit 0 (vacuous — solution tsconfig); `tsc -b` 78
  errors, all pre-existing parallel rotation, ZERO in task files; `vite build` green.
- **Live verification** (throwaway `Editor Route 20261205-141859`, w2 id 1861 v1
  posZ 3): admin deep-link `/map/rooms/1861/edit` → 200; PUT correct version → 200
  (description applied, response echoes v1 — plain PUTs don't bump); PUT stale version
  (2 vs stored 1) → 409 `{"error":"version conflict: expected 1, got 2"}`; resave with
  correct version → 200 (re-edit-and-resave); DELETE → 204; 0 `Editor Route%` rows left.
- **Rooms baseline note**: live w2 count was **59** before/after this task, not the
  stated 55 — rooms 1856–1860 `Eastway` ×5 (plus 1571) belong to other sessions'
  in-flight map work; verified no `Editor Route%` rows existed pre-task; left untouched.
- **Gotchas**: `tsr generate` now warns NON-FATAL about parallel-session test files
  inside routes/ (`_auth/worlds.test.tsx`, `_auth/abilities.new.test.tsx` don't export
  a Route — excluded from the tree; consider a `-` prefix or `routeFileIgnorePattern`
  later); vite dev binds after ~16s, so curls issued immediately after
  `make start-admin` read 000.
