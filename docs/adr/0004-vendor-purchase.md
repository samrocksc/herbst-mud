---
id: ADR-0004
title: Vendor purchase flow implementation
status: Proposed
---

## Context
Raphael's in-game QA of `smack` in Ooze Surfers found feature-incomplete vendor purchase:
- `shop Gearmo Del Toro` opens shop and lists Rolling Pin (15g, stock 10).
- Buy button is a no-op.
- `handleBuy`/`handleSell` in `web-client/src/components/ShopScreen.tsx` are TODO stubs.
- No purchase REST endpoint consumed by the client.

Goal: allow backend item addition and in-game end-to-end testing.

## Decision
Implement shop purchase via:
1. Backend ownership endpoint: `POST /shops/:shopId/buy?world_id=...` with body `{ item_id, quantity }`.
2. Atomic server transaction:
   - verify character exists in same world/location with shop,
   - price/stock availability,
   - decrement shop item stock,
   - debit character gold (no negative),
   - create inventory/equipment instance/quota,
   - return updated gold, stock, item, message.
3. Client `handleBuy` calls endpoint with `Authorization: Bearer <JWT> { token }`, updates screen state and shop gold, stock, inventory, log.
4. Enter-key and SEND both submit command input (shared submit path).
5. Remove silent no-op: surface error in transaction log.
6. Add unit/integration test for race/rollback and rerun Raphael.

## Consequences
- Donatello owns backend + client code; Michaelangelo reviews UI flow; Raphael QA after merge.
- No rollback/mark commit until Raphael verifies and Sam signs.
- Build/reset local binaries afterward (memorized policy).

## Non-goals
- Shop selling flow can be deferred to tactical ticket.
- Rate limiting/grant simulated vendor admin remains out of scope unless needed.
