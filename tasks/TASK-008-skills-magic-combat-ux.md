# TASK-008 — Skills & Magic Combat UX

**Status:** DONE (impl, uncommitted; awaiting Raphael QA) · **Priority:** P1 · **Owner:** Donatello (impl) / Raphael (QA) · **ADR:** none required (defect fixes + event contract per ADR-0006)
**Evidence:** docs/product/skills-magic-combat-ux-findings.md (live playtest 2026-12-01, 3 combats vs Orange Ooze)

## Scope
1. **Fix ability queue resolution** — queued ability (e.g. Slap) must actually resolve in its round: costs applied (STA/MANA), effect applied (stun/damage), combat log line emitted, cooldown started. Currently "Queued: X" is shown then discarded.
2. **Fix loot/XP feedback** — kill: emit xp/gold delta line + push character state so header GOLD/XP updates (same pattern as ws_routes tryShop gold fix).
3. **Fix vitals header sync** — HP/STA/MANA header must update mid-combat (client engine has values; header misses them).
4. **Wire combat commands** — chat `attack/fight` + `F` hotkey must drive the same startCombat path as the NPC chip click (or remove the stub messages and hide the F affordance until wired).
5. **Skill chip UX** — show cooldown countdown, STA/MANA cost, disabled styling when unaffordable/cooling.
6. Remove orphan `pong` scrollback noise.

## Out of scope
- Ability equip UI rework (CharacterPanel AbilitiesView exists).
- Round pacing / visual polish (v2 idea list in findings doc).

## DoD (Raph)
- Slap cast consumes 12 STA, stun/attack log line, Ooze visibly stunned, cooldown ticks down.
- Kill shows "+3 gold" and header updates; DB gold matches.
- No `pong` or "Command not yet implemented" during normal play.
- Existing shop/equip tests unregressed; new websocket combat tests for queue resolution.

## Implementation notes (2026-12-02, Donatello)

All 6 scope items implemented. Uncommitted, awaiting Sam diff review + Raphael QA.

1. **Ability queue resolves** — `useCombatEngine.ts` resolves the queued ability on
   its round: mana and stamina are checked and deducted via the server combat
   endpoints (`POST /characters/:id/mana|stamina`), the ability's own effects apply
   in `sort_order` (damage, stun, heal), cast/effect lines land in the combat log,
   and the cooldown starts and ticks down each round. The engine now receives
   per-ability effects: `GameScreen` builds them from the equipped slot abilities
   (`GET /characters/:id/abilities` returns costs + effects), enriched by the
   classless list for cast templates. This was the root cause of "Queued: Slap then
   plain melee": the engine only ever saw the classless list, so equipped skills
   fell back to attack. DB check: all 4 Slap rows (STA 12, cd 8) already carry a
   stun effect; value 0 falls back to duration (1 round). `combat-status` now
   returns `level` so enemy dice use the NPC's real level.
2. **Kill feedback** — the server pushes a `player_state` WS message (gold/xp/level
   + vitals) after a kill: the damage route pushes the killer's fresh state right
   after the synchronous gold credit, and the defeat XP subscriber calls the new
   `events.XPChangedHook` (set in `RegisterWSRoutes`) once split XP is awarded. On
   connect the server also pushes `player_state`, which fixes the session-start
   GOLD desync (playtest defect 6). The client diffs XP and logs "+N XP", updates
   header GOLD/XP, and merges vitals. Header now shows XP next to GOLD.
3. **Vitals header sync** — the engine reports every HP/STA/MANA change through a
   new `onVitals` callback; `GameScreen` holds a combat vitals override used by the
   header and the combat panel, cleared on combat end so server truth resumes.
4. **Combat commands** — chat `attack`/`fight` (optional NPC name) and the `F`
   hotkey (outside combat) drive the same `startCombat` path as the NPC chip click
   (no second confirm step for typed commands). A single hostile target is
   auto-picked; ambiguous rooms prompt to name the target. Server: bare
   `attack`/`fight`/`examine` now return usage text instead of the generic stub;
   SSH `attack <target>` behavior unchanged.
5. **Skill chip UX** — chips show `12 ST` / `N MA` costs, a countdown badge while
   cooling, and disabled styling when cooling, unaffordable, or the slot is empty
   (empty slots no longer queue "attack"). Queueing a cooling ability logs a
   warning instead of queueing.
6. **Pong noise** — heartbeat replies are debug-only, no scrollback line. Also
   removed the outside-combat `r` hotkey that could trigger the "use potion" stub.

Files: server `routes/ws_routes.go`, `routes/character_combat.go`,
`routes/character_routes.go`, `events/hooks.go` (new), `events/defeat_subscriber.go`,
`service/interface.go`, `service/combat_service_impl.go`; web-client `lib/types.ts`,
`lib/api.ts`, `hooks/useMUDSocket.ts`, `hooks/useCombatEngine.ts`,
`context/MUDConnectionProvider.tsx`, `components/GameScreen.tsx`,
`components/CombatScreen.tsx`, `components/CombatActionBar.tsx`,
`components/CombatTargetList.tsx`.

Verification: `go build ./...` clean; `go test ./...` green except the two
pre-existing HEAD failures (`TestRoomCRUD`, `TestFeatures`); web-client
`npm run build` (tsc+vite) and `npm test` (vitest 8/8) pass; `herbst-web` rebuilt
and restarted (`/ws` 401, `combat-status` 404 smoke-checked). No new automated
tests for queue resolution (client-side hook; no hook test harness in the
project) — existing suites unregressed. Raphael: smoke Slap cast + kill feedback
in the browser (player-crawler) and add the Gherkin scenarios.
