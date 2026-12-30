---
id: TASK-002
title: Implement vendor purchase API and single-transaction buy
type: task
status: In Review
parent: STORY-001
priority: high
difficulty: med
created: 2026-11-29
---

# TASK-002: Implement vendor purchase flow

## Notes

- ADR: `docs/adr/0004-vendor-purchase.md`
- Backlog: Raph blocked on UI TODO. Gearmo Del Toro shop + Rolling Pin available.
- Required files (subject to Donnie-owned implementation):
  - backend shop buy endpoint
  - `server` inventory creation
  - `web-client/src/components/ShopScreen.tsx` handleBuy
  - command submit fix (Enter + SEND)
- DoD: Raph repeat manual/smack purchase pass, atomicity test green, local binaries rebuilt.

## Implementation (Donatello, 2026-11-29 — not committed, pending QA)

- 🟣 Backend: `POST /api/shops/:id/buy` with JWT auth in `server/routes/shop_routes.go`.
- 🟣 Atomic transaction in `server/service/shop_service.go`: owner/world/vendor checks,
  conditional stock decrement and gold debit (`GTE` predicates + `Add*`), equipment
  instances minted per unit. Failure anywhere rolls everything back.
- 🟣 Client: `handleBuy` wired in `ShopScreen.tsx`, `buyItem()` extended in `api.ts`,
  characterId passed from `GameScreen.tsx`; errors surface on screen + transaction log.
- 🟣 Enter-key/SEND shared submit path verified in `InputBar.tsx` (already shared).
- 🟣 Race + rollback tests in `server/shop_buy_test.go` (13 passing, incl. concurrent Postgres race).
- Remaining: Raphael manual pass (`smack` purchase in Ooze Surfers), local binary rebuild after QA.
