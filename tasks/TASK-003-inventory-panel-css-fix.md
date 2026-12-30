# TASK-003 — Inventory panel CSS/UX fix (web client)

**Parent:** STORY-001 · **Priority:** high · **Status:** In Review (2026-11-29, Donatello — uncommitted, awaiting Raphael browser QA per `features/player-inventory-panel.feature`)
**Reported by:** Sam (2026-11-29, manual playtest after TASK-002 purchase)

## Problem
1. After buying an item and opening the inventory panel via the top-right button, the panel content is **cut off** (no flexible content sizing / scroll). It must size fluidly with content and viewport — never clip.
2. The inventory toggle button is just a tiny `>` / `<` chevron with a near-invisible click target — hard to hit.

## Acceptance criteria
- Button is a proper-sized, labeled control (icon + text or clearly visible affordance) with a comfortable hit area (≥ 40px) and hover/focus states.
- Panel never clips: max-height constrained to viewport with internal scroll (`overflow-y: auto`), width adapts to content up to a sane cap; works with 1 item and with many items.
- No layout regressions on the rest of GameScreen (chat scrollback, shop screen, vitals).

## DoD
- Donnie implements CSS/UX fix in `web-client/src/components/GameScreen.tsx` + `CharacterPanel.tsx`; web tsc + vite build + vitest green.
- Raphael browser-verifies per `features/player-inventory-panel.feature` and signs off.

## Files
`web-client/src/components/GameScreen.tsx`, `web-client/src/components/CharacterPanel.tsx`
