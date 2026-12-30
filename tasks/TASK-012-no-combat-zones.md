# TASK-012 — Zone combat policy: no-combat zones (ADR-0007 §1–2)

**Status:** REVIEW (implemented 2026-12-05, uncommitted — awaiting Sam diff review + Raphael QA). **Priority:** P1 · Implementation order: T-012 → T-013 → T-014 → T-015.
**ADR:** docs/adr/0007-guild-halls.md (Sam approves before In Progress)

## Scope
1. Schema: zone fields `combat_policy` (`free|no_combat|practice`, default `free`) + `required_faction` — server/ and herbst/ ent parity + migration.
2. Central gate `service: CombatAllowedHere(ctx, character) (policy, reason)` reading room → zones (most restrictive wins, `no_combat > practice > free` when rooms belong to multiple zones).
3. Enforce at EVERY combat entry: ws `attack/fight`, room-panel Attack/Confirm path (same ws command), queued ability targeting. Refusal message names the zone ("⚔ Combat is forbidden in The Freezer — this is a peaceful zone.").
4. Admin zones editor: policy dropdown + display badge.
5. Seed the guild zones: mark The Kitchen / The REAL Kitchen (1419/1422) `no_combat` as the test case (via admin or SQL seed idempotent).
6. web-client: nothing custom required; show whatever the server says.

## Verify (Leonardo) / DoD (Raph)
- attack in Kitchen refused with zone-named message; combat entry via chip + chat both blocked.
- Combat in open world unaffected (regression: smack vs ooze in A Dank Ass Closet still works).
- Go tests: policy resolution (restrictive-wins across multi-zone rooms), refusal at all entry points; build green.

## Implementation notes (2026-12-05, Donatello — uncommitted)

- **Scope 1–3 (schema, gate, enforcement):** canonical implementation adopted from the parallel session. ent Zone `combat_policy` (default `free`) + nullable `required_faction` in server/ AND herbst/ with codegen; central gate `service.CombatAllowedHere(ctx, roomRepo, zoneRepo, char) → (policy, reason, err)` in service/combat_zones.go (signature extends the spec with the two repos + err; most-restrictive-wins `no_combat > practice > free`, fail-open on infra errors, ghost-zone ids tolerated); wired into ws `tryAttack` (ws_routes.go, serves attack/fight + the room-panel chip path) and `Combat.ApplyDamage` (combat_service_impl.go — the HTTP damage path queued abilities resolve through). Refusals surface the zone-named message ("⚔ Combat is forbidden in … peaceful zone.").
- **Scope 4 admin editor (ZonesPanel):** create form + per-zone expanded `ZoneSettingsEditor` — combat_policy select (`free|no_combat|practice`) + required_faction SearchableSelect over world-scoped factions (new `useFactions.ts` hook). Clearing sends `required_faction: 0` (update semantics: null = leave unchanged, 0 = clears the gate). Collapsed rows show chips: 🚫 no_combat / 🎯 practice / 🔒 faction. Saves are on-change `updateZoneAsync`; failures render inline and the react-query refetch reverts.
- **Scope 5 seeding (superseded by Sam's explicit seed spec):** `server/dbinit/guild_zones.go` seeds world-2 zones — `denriques_pizzeria` (1418, free), `pizzeria_kitchen` (1419, no_combat), `pizzeria_freezer` (1420, no_combat) — with two-way membership union (room.ZoneIds + zone.RoomIds); idempotent by zone ID, policy drift converges on re-seed, ghost-room tolerant; wired in `main.go` after SeedDefaultResistances. The Freezer is 1420 (the earlier 1419/1422 note was superseded).
- **Bonus Scope A (toolbar):** MapToolbar "+" now opens one menu with New Room / Connect Rooms; blank-room creation hoisted to route level (`useMapState.newRoomModalOpen` flow, parentRoom=null modal, `posZ=currentZLevel`); NewRoomModal resets on every open.
- **Tests:** server/dbinit/guild_zones_test.go (3: policies + ghost-room tolerance, two-way link + re-link no-growth, drift convergence); admin MapToolbar.test.tsx (4) + ZonesPanel.test.tsx (3, vi.hoisted hook mocks).
- **Gates:** go build + go test ./dbinit/ green; admin map+hooks vitest 15 files / 156 tests green (incl. 7 new); `npx vite build` green; `tsc -b` ZERO errors in every TASK-012 file. Repo-wide `tsc -b` still fails on ~86 pre-existing errors in 25 files from parallel in-flight features (abilities/triggers routes, docs/triggers.tsx Link, FactionDetail SelectField, setupTests vitest globals, RaceForm world_id) — see AGENT_KNOWLEDGE.md; full vitest 310/312 baseline unchanged (e2e spec collection, SearchableSelect empty-value, abilities.new mock gap are pre-existing).

## Verification (2026-12-05 — deploy + live + DB, Donatello follow-up session)

- **Deploy + seeds:** herbst-web rebuilt + restarted (`make reload-web`; new PID, healthz 200 — the Makefile's 2s health check can fire before boot finishes, retry on connection refusal). Boot log: `SeedGuildZones: 3 guild zones ensured`; both membership directions SQL-verified (zone.room_ids = [1418]/[1419]/[1420] and rooms 1418/1419/1420 carry the matching zone_ids).
- **Live ws** (tester char id 1 via a throwaway ws client, deleted after): The Kitchen (1419) `attack rat` → `⚔ Combat is forbidden in The Kitchen — this is a peaceful zone.`; The Freezer (1420) → the same line naming The Freezer; Denrique's Pizzeria (1418, free) → `There is no rat here to attack.` (gate passes, target lookup proceeds); **DoD regression** — A Dank Ass Closet (room 1) `attack ooze` → `You attack Orange Ooze for 3 damage! (7/10 HP)` with real damage applied.
- **Live HTTP damage chokepoint** (`POST /characters/:id/damage` — note: no `/api` prefix, registered on the root router in character_routes.go:58): attacker in a free room → 200; attacker standing in 1419 → 409 with the zone-named refusal body. Tester and ooze restored afterward (HP 100 / 10).
- **Web-client (scope item 6 — "show whatever the server says"):** `useCombatEngine.ts` catches the 409 at `performPlayerAttack` and at ability damage effects, logs the server's zone-named line into the combat log, and **ends the combat** (clears the tick + `onCombatEnd`) so the engine does not loop against the refusal every round. web-client `tsc --noEmit` clean, vitest 8/8, `vite build` green.
- **Go suites (this session):** `zone_combat_policy_test.go` (most-restrictive-wins across multi-zone rooms; practice beats free; free/no-zone resolution; ApplyDamage refusal + free regression; damage-route 409/200; policy + required_faction roundtrips incl. 0-clear) and `routes/ws_zone_gate_test.go` (tryAttack refusal + free regression) — all green; full `go test ./...` shows only the 2 pre-existing failures (TestRoomCRUD, TestFeatures).
- **DB cleanup + gotcha:** pipe-truncated test runs (`go test … | head`) SIGPIPE-kill the test binary *mid-cleanup*, so `t.Cleanup` never fires and fixtures leak into the dev DB. Swept **40 zones / 54 rooms / 34 characters / 10 damage_logs** by fixture-name patterns; final leftover check 0; world-2 real content intact. Run DB-backed suites with output redirected to a file, not truncating pipes.
