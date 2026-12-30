# TASK-019 — Map Builder: fix room selection + detail panel regression (P0 blocker)

**Status:** TODO — TOP PRIORITY before T-017/T-018 dispatch.

## Defect (browser-verified by Leonardo 2026-12-05)
In the Map Builder: clicking a room card does not select it (React Flow `.selected` class never appears) and the RoomDetailPanel — including the "Edit Room" button — **does not render on the page at all**. Room editing from the map builder is unreachable. Toolbar currently reads `Zones9 ▸ | + Add Room`.

Regression is recent: admin map/zones changes from the T-012 run (useMapState.ts, MapToolbar, ZonesPanel) are prime suspects. Prior-art: same class of bug happened 2026-06-30 when `handleRelayout` was deleted and `map.index.tsx` kept calling `state.handleRelayout` — HMR masked the type errors.

## Scope
1. Restore room card click → selection → RoomDetailPanel (with Edit Room → `handleEditRoom` → `updateRoom` PUT path).
2. Check dependent props between `map.index.tsx`, `useMapState`, `RoomDetailPanel`, `MapToolbar` — deleted/renamed handlers must not leave dangling caller props (run `npx tsc --noEmit`, not just HMR).
3. Whatever toolbar/zones restructure the T-012 run made must co-exist with selection: click-to-edit must work in the same view as the unified "+" and zone panel.
4. Test: map suite regression — card click selects + panel renders.

## Verify (Raph DoD)
- Browser sma/w2: click card → panel → Edit Room → change description → save → verify DB row and edge layout unaffected.
