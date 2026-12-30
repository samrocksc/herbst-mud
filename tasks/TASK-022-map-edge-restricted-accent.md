# TASK-022 — Admin map edge accent for restricted zones

Depends on: ADR-0010 (proposed, pending Sam approval)
Scope: `admin/src/hooks/useMapState.ts` node/edge construction; `ZoneLegend.tsx` legend.

## DoD
1. Edge stroke = `#f97316` when target room's zone has `combat_policy !== 'free'` or `required_faction !== null`; otherwise `#22c55e`.
2. Legend shows orange example for restricted.
3. `npx tsc --noEmit` clean; vitest map suite green.
4. No commits; staged.