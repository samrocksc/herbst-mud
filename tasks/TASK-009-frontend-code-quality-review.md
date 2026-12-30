# TASK-009 — Frontend Code-Quality Review (web-client) vs Team Standards

**Status:** Review delivered 2026-12-02 — findings: `docs/reviews/2026-12-web-client-quality.md` (3 P1 fixed in working tree / 10 P2 / 9 P3 triaged); tsc --noEmit + build + vitest green · **Priority:** P2 · **Owner:** Donatello (review) / Leonardo triage of findings
**Scope:** `web-client/src/` only (player client). Admin SPA is a separate later pass.

## Standards to review against (Sam's standing rules)
- Functional-lite: NO classes, no interfaces (use `type`/`type X = {...}` readonly objects), no OOP patterns.
- `readonly` types everywhere data doesn't need to mutate; mutable state sparing and justified.
- Explicit error handling — errors are values/guarded, never swallowed in try/catch with no feedback (watch for `.catch(() => ...)` that hides failures).
- Separation of concerns: API layer stays in `lib/api.ts`/`lib/types.ts`, UI stays presentational where practical, hooks own stateful logic; no direct `fetch` in components.
- Three-tier discipline: no server/business logic in components (damage math, cost checks belong in hooks or server).
- Clean-code pass: dead code, unused exports, overly long components (>~200 lines should be decomposed), duplicated logic (e.g. repeated fetch headers, repeated room-vitals patterns).

## Deliverable
- `docs/reviews/2026-12-web-client-quality.md` — findings table: file, line(s), violation, severity (P1 correctness / P2 standard / P3 style), suggested fix.
- Fix P1s in the working tree; P2/P3 listed for triage (Leonardo decides what becomes tickets).
- `npm run build` + vitest + `npx tsc --noEmit` clean after any edits (Vite HMR masks type errors — always run tsc).
- No git commit.

## DoD (Raph)
- Review doc exists with concrete file/line citations.
- All P1 fixes verified in browser (no behavior regressions in shop/equip/combat).
- tsc --noEmit + build + tests green.
