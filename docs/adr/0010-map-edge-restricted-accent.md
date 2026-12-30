---
id: ADR-0010
title: Admin map edge accent for restricted zones
status: accepted
date: 2026-12-27
---

# ADR-0010 — Admin map edge accent for restricted zones

## Context
`RoomNode` cards already colour-code rooms whose zone has `required_faction` (lock accent + gated badge) and zone combat policy (`no_combat`/`practice`). Edges rendered from `useMapState.ts:118` are uniformly green (`#22c55e`), so a gated room visually blends into the normal travel topology when scanning the canvas.

## Decision
Stroke for any edge whose **target** room belongs to at least one zone with `combat_policy !== 'free'` OR `required_faction !== null` uses `#f97316` (orange-500) instead of green. Reuses existing wire key (`RoomInfo.zones` / Zone with `combat_policy`, `required_faction`). Normal exits stay green. No schema change. Legend updated in `ZoneLegend`.

## Consequences
- Determined purely server payload fields already in use (no client hardcoding of room numbers).
- Raphael DoD verifies colour persists visually after pan/zoom and in interior drill-in (inherited parent accent for doorway exits).
---

## Sam approval required before ticket leaves TODO.