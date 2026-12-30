# TASK-010 — Command stacking with ';' + travel chain polish

**Status:** DONE — implemented + verified 2026-12-04 (uncommitted, awaiting Sam diff review + Raphael QA) · **Priority:** P2 (UX) · **Owner:** Donatello (impl) / Raphael (QA)
**Discovery:** Sam request 2026-12-04 + live playtest findings (Leonardo browser: typing `e` works — direction shorthand n/s/e/w/ne/se/sw/nw/up/down already implemented server-side in `ws_routes.go` directionMap → tryMove).

## Scope
1. **; as command separator / stacking.** Split the incoming chat command on `;` and execute each part sequentially through the same handler, aggregating replies into one response block. `e;e;n` = move east twice then north. Rules:
   - Trim whitespace around each segment; skip empty segments.
   - Stop the chain on the first hard failure (movement blocked, combat starts, not-enough-gold) and surface which segment failed — don't keep traveling into a dead end; do NOT stop on soft warnings (e.g. "You notice…" flavor lines, look output).
   - Cap the number of segments (suggest 10) with a clear error above the cap.
   - Echo per-segment results each on their own line (player must be able to trace the path).
2. **Client**: command input just forwards; scrollback renders the multi-line reply as separate lines (verify no single-line merging).
3. **Bonus defect (same walk test)**: quest-completion reward line renders garbage — `Rewards: XP={500 [%!d(string=8)] [] [] [] []}` (broken fmt verb on a string value). Fix the reward formatting to human text, e.g. `Rewards: 500 XP · old boots ×1`.

## Files (expected)
- `server/routes/ws_routes.go` — split-and-chain entry; reward fmt fix where quest completion composes its message (search `%!d` producer: fmt.Sprintf with XP struct).
- web-client: no behavioral change expected beyond display verification (InputBar/Scrollback).
- SSH TUI (herbst/) intentionally out of scope this pass — same stacking can port later.

## DoD (Raph)
- `e;e;n;e` walks the actual path around "A Dank Ass Closet" / T-Junctions; each move logged on its own line.
- `e;e;n;banana` stops at the invalid segment with the failing part shown; prior moves still applied.
- Blocked-exit case (move into an exit the room doesn't have) stops the chain with a clear reason.
- 11+ segment input rejected with cap message.
## Impl notes (2026-12-04, Donnie 🟣)

- **Split & chain** (`server/routes/ws_routes.go`): `splitCommandStack` (split `;`, trim, skip empties → `e;e;n;` works), `handleChatCommand` entry — single commands pass to `handleCommand` unchanged; >`maxStackedCommands` (10) → `Too many commands in one line (max 10). Send the rest as separate messages.` before anything runs; else `handleStackedCommand` runs segments in order, one `[i/N] seg: response` line per segment, aggregated into a single output message (client renders multi-line via whitespace-pre-wrap — no client change needed).
- **Stop-on-fail**: `isHardCommandFailure` classifies replies against server-owned marker tables (`chatFailurePrefixes` / `chatFailureContains`) — blocked move, unknown command, usage prompts, missing targets, shop refusals, etc. Soft output (look, flavor, dialog-open `(dialog opened)`) continues the chain. Stop line: `Chain stopped at segment i of N: "<seg>".`
- **Reward fmt fix** (`quest_objective.go` + `quest_helpers.go`): broken `fmt.Sprintf("Rewards: XP=%d, Items=%v", rewardSummary["xp"], ...)` formatted the whole `schema.QuestRewards` struct with `%d`. New `formatQuestRewards` renders `Rewards: 500 XP · Pink Hat ×1` — numeric item IDs resolve via `EquipmentTemplate` (fallback `item N`), duplicates group `×N`, effects/tags/achievements render compactly, `(none)` when empty. `applyQuestRewards` untouched (still used by `quest_progress_advance.go`).
- **Tests**: `server/routes/command_stack_test.go` — 8 table-driven tests: splitter (incl. trailing `;`), cap reject (11) / at-cap execute (10), stop-on-fail ×2, soft chain continues, single-command framing absent, failure-classifier hard/soft tables, reward formatter. `routes` package green.
- **Verification**: `go build` OK; `go test` green except the two pre-existing failures (`TestRoomCRUD`, `TestFeatures`); web-client `tsc --noEmit` clean, `npm run build` green, `npm test` 8/8. `herbst-web` rebuilt + restarted (healthz green, `/ws` 401 smoke).
- **Live checks** (throwaway Go WS client, deleted after use; char sma, world 2): `e;w;e;w` full chain `[1/4]`→`[4/4]` with per-move screens; `e;e;n;e` from A T-Junction stops at segment 2 (`Sewer Tunnel` has no east exit — blocked-exit case, prior move applied); `e;w;e;banana` stops at segment 4 naming `banana` with 3 moves applied; exactly-10 executes as chain; 11 → cap message; single `look` unchanged; Explorer completion fires `Quest completed: Explorer!` + `Rewards: 500 XP · Pink Hat ×1` (was `Rewards: XP={500 [%!d(string=8)]…}`). QA fixtures cleaned up (progress row deleted, char restored to world 1 room 2).
- Note: literal `e;e;n` prefix is impossible in the world-2 map (Sewer Tunnel rooms only exit west back to the T-Junction) — the world-2 equivalents above were used for the walk/stop cases.
- Not committed. Client display verified — no client changes required. SSH TUI untouched (out of scope this pass). No shop/equip changes.
