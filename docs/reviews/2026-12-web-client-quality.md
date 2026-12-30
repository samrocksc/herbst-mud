# Web-Client Code-Quality Review - 2026-12 (TASK-009)

- **Scope:** `web-client/src/` only (41 files, ~6,100 LOC). Admin SPA left for a later pass.
- **Reviewed against:** Sam's standing rules - functional-lite (no classes/interfaces), readonly-first types, explicit guarded errors, SoC (API in `lib/api.ts`, state in hooks, presentational components), three-tier discipline, dead/oversized cleanup.
- **Method:** full read of every src file, cross-checked against `eslint.config.js` rules and the server for cross-tier claims.
- **Reviewer:** Donatello 🟣 · 2026-12-02 · uncommitted (no commit per task DoD).

Line numbers are from the review pass (pre-fix).

## Verdict

3 P1 (all fixed in this pass), 10 P2, 9 P3. Core standards are largely honored: zero classes, API access fully centralized in `lib/api.ts`, damage/cost math in the engine hook rather than components. The debt is concentrated in (a) dead duplicate files from parallel-session work (two theme providers, three socket layers, two shop engines), (b) a type-safety hole in `MUDConnectionProvider` (`interface` + 6 `any`s, today's lint errors), (c) ~20x repeated fetch/error boilerplate in `api.ts`, (d) two oversized files (GameScreen 828, useCombatEngine 612).

## P1 - Fixed in this pass (correctness)

| ID | File | Lines | Violation | Fix applied |
|----|------|-------|-----------|-------------|
| P1-1 | `hooks/useCombatEngine.ts` | 297-314, 363-365 | Server cost deduction failure swallowed with `console.error` only - the ability still resolved all effects after a rejected deduction (free cast), and heal-effect failures gave the player zero feedback. Violates "explicit guarded errors, no silent catch". | Deduction failure now aborts the ability with a combat-log line (`✗ ... aborted - cost deduction failed: ...`) before cast/cooldown/effects run. Heal failure now logs to the combat log (costs were already paid, remaining effects continue). |
| P1-2 | `hooks/useCombatEngine.ts` | 426-431 | Enemy damage mirrored player HP purely locally (`playerHPRef - damage`); the authoritative `applyDamage` response (`hp`) was discarded. Header can diverge from server truth (server may clamp or nullify damage, e.g. immortal characters). | Enemy turn now trusts `dmgResult.hp` when the server answers; the local mirror remains only as a fallback when no `hp` is returned. |
| P1-3 | `components/Scrollback.tsx` (18-38, 43), `components/GameScreen.tsx` (124-130), `hooks/useMUDSocket.ts` (6-11) | Scrollback hid combat chatter by keyword/prefix sniffing on raw text (`"damage"`, `"combat"`, emoji prefixes), silently dropping legitimate server lines (e.g. examine output listing weapon damage) while letting other combat lines through. Filtering was implicit and lossy. | Combat engine lines now carry an explicit `WSLine` kind `"combat"` (union extended in useMUDSocket, set in `GameScreen.onLog`); Scrollback hides by kind and the keyword heuristic is deleted. Non-combat server text is now preserved. Behavior note: engine chatter is now exclusively in the CombatScreen log (was partially duplicated in scrollback); `"Combat ended."` still lands in scrollback via its own `pushLocal(..., "system")`. |

## P2 - Triaged (ticket candidates for Leonardo)

| ID | File | Lines | Violation (standard) | Suggested fix |
|----|------|-------|----------------------|---------------|
| P2-1 | `context/MUDConnectionProvider.tsx` | 6-21 | `interface MUDConnectionContextType` + 6 `any` fields (`state: string`, `lines: any[]`, `roomScreen: any`, `vitals: any`, `debugLog: any[]`, `pushLocal(kind?: any)`). Violates functional-lite and no-explicit-any (both are live eslint errors today); `roomScreen: any` disables type checking of the primary game state and forces the `as readonly RoomCharacter[]` cast in `GameScreen.tsx:264`. | Replace interface with `type`; derive context from the hook's return (`export type MUDConnection = ReturnType<typeof useMUDSocket>`); delete the GameScreen cast. |
| P2-2 | `hooks/useMUDSocket.ts` | 28-58, 315-349 | `interface HookFunctions` / `interface HookRefs` (eslint errors); WeakMap instance caches + module-level `globalLineId`/`globalDebugId`; redundant `setStateRef` mirror effect (315-349). OOP-flavored over-engineering: `useRef`/`useCallback` already give per-instance persistence and stable callbacks (all deps are `[]`). | Refactor to plain refs/callbacks; drop both caches and the mirror effect; return a `readonly` API object. |
| P2-3 | Whole-file dead code | - | Unreferenced files: `hooks/useWebSocket.ts`, `lib/websocket.ts`, `src/types.ts` (its only consumer is the dead `lib/websocket.ts`), `lib/ThemeProvider.tsx` (live provider is `theme.tsx`), `lib/dialog_types.ts`, `components/CombatHUD.tsx` and `components/HotkeyBar.tsx` (both superseded by CombatActionBar), `hooks/useShopEngine.ts` (ShopScreen owns the shop flow; calls `buyItem` directly). Deleting the last orphans `lib/api.ts` exports `openShop` (390-397), `getShopItems` (399-407), `sellItem` (437-448). | Delete the 8 files; delete or explicitly park the 3 orphaned API exports (sellItem is the future sell feature). |
| P2-4 | `lib/api.ts` | ~138-448 | Every endpoint repeats fetch / `!res.ok` / `res.json().catch(...)` / throw (~20x; the task standard explicitly names repeated fetch headers). Inline mutable return types (244, 276, 289, 304, 317, 330, 437) violate readonly-first. `listClasses` (225) is the only list fn missing `encodeURIComponent` (cf. 205, 215). Error-context logging exists only in the three equipment fns (347, 360, 372). | Internal `request<T>(path, init, fallbackMessage)` helper; named `readonly` result types; encode; uniform optional error-context logging. |
| P2-5 | `lib/api.ts` vs `lib/types.ts` | 38-56 vs 49-60 | Two coexisting `Ability` types with different shapes (api adds `cost`, camelCase cost variants, `effects`; types is a snake_case subset). CharacterPanel renders the types.ts one; GameScreen feeds the api.ts one. Drift risk. | Make `lib/types.ts` the single source; api.ts re-exports it. |
| P2-6 | `components/GameScreen.tsx` | whole (828 LOC) | Oversized (guidance ~200). Duplicated 14-line CharacterPanel prop blocks (697-710 vs 733-746); ability data-shaping in the component (148-198); inline DebugLogPanel (770-826); resize/touch state machine (390-451). | Extract `StatusHeader`, `DebugLogPanel`, `usePanelResize` hook, shared panel element; move ability mapping to a pure lib fn or hook. |
| P2-7 | `hooks/useCombatEngine.ts`, `lib/combat.ts` | whole (612 LOC); combat.ts 45 | Oversized; leftover `console.log` debug noise (206, 210-213, 226, 249 + combat.ts 45); dead `equipmentState` state + debug-only effect (197-229) beside the `equipmentRef` actually used; `roundRef` written, never read (106, 119, 538); `onPlayerHPChange` is a no-op surface (`GameScreen` 138-142, `void hp`). | Split ability resolution (formatCombatMessage/performPlayerAbility) from the tick loop; strip debug logs; drop `equipmentState`/`roundRef`; cut or wire `onPlayerHPChange`. |
| P2-8 | `components/GameScreen.tsx` | 116 | `characterStrength: 10 // TODO` hardcoded: all player damage math silently assumes STR 10. Server persists real Strength (`server/constants/character.go`), but the `/api/me/characters` payload omits it (`server/routes/me_routes.go` 33-50), so the client cannot wire it yet. Three-tier break. | Server ticket: add `strength` to the me/characters + create payloads; then add to the client `Character` type and pass through. |
| P2-9 | `components/CombatActionBar.tsx`, `GameScreen.tsx`, `useCombatEngine.ts` | 142-148 / 75 / 490-499 | Potion stub leaks into combat: chip enabled with 0 potions (`potionCount` state setter discarded), and a queued unknown action (`"use potion"`) silently falls through to melee in the tick's else branch - log says potion, a melee attack executes. | Implement potions server-side, or: disable the chip at 0 and make `queueAction` reject unknown actions with an explicit log line instead of falling back. |
| P2-10 | `npm run lint` gate | - | Currently red (pre-existing): no-explicit-any + TSInterfaceDeclaration in P2-1/P2-2 (and dead `dialog_types.ts`), plus `functional/no-expression-statements` hits in the strict lib tier (`api.ts` e.g. 291 `body.attacker_id = ...`, `console.*` in `api.ts`/`combat.ts`). | Resolved transitively by P2-1/2/3/7; then add `no-console` to the lib/hooks eslint tier. |

## P3 - Triaged (style/cleanup)

| ID | File | Lines | Violation | Fix |
|----|------|-------|-----------|-----|
| P3-1 | Several | `useMUDSocket.ts` 6-19 (`WSLine`/`DebugEntry` fields), `lib/types.ts` 45 (`nodes: Record<string, DialogNode>`), `lib/combat.ts` 8-13/91 (`DiceResult`, `attemptFlee` return), `ui/Card.tsx` 3-8/41-45/56-59/65-70, `ui/Select.tsx` 3-14, `GameScreen.tsx` 17-23, `RoomScreen.tsx` 5-14, `ConversationOverlay.tsx` 5-11, `InputBar.tsx` 6-11, `Scrollback.tsx` 14-16 | Readonly-first sweep: data/props types declared without `readonly`. | One small PR converting these to readonly fields. |
| P3-2 | `components/CombatLog.tsx` | 36-38 | `key={idx}` index keys on a rendered list. | Key on `entry.timestamp` (+ idx suffix) or add an id. |
| P3-3 | `components/ShopScreen.tsx` | 5-12, 270-277 | Local `Shop` type duplicates `ShopSession` (drops `npc_template_id`); Sell button is a stub toast. | Adopt `ShopSession`; keep the honest "not supported yet" toast. |
| P3-4 | `components/CharacterScreen.tsx` | 24-39 | "Only set once" ref pattern with a misleading comment (actually latest-ref, and unnecessary for event handlers). | Call props directly. |
| P3-5 | `components/GameScreen.tsx` | 295, 131-137, 649, 721 | `void worldName;` suppresses an unused prop instead of removing it from `GameScreenProps` + App wiring; `onCombatEnd` closure (131) references `handleSubmit` declared at 349 (TDZ-safe here, fragile ordering); `new Map(Object.entries(...))` rebuilt every render (649); `window.innerWidth` read during render (721). | Remove the prop; hoist submit handler; memoize the Map; move width into an effect/state. |
| P3-6 | `App.tsx` | 18, 24-29 | `console.log("[APP] AppInner render cycle")` noise; silent `me()` catch (token cleared + phase switch, no message to the user). | Delete the log; acceptable otherwise. |
| P3-7 | `components/WorldScreen.tsx` | 26-31 | Logout heuristic string-matches error text (`"Session"`/`"token"`). | Typed ApiError with status field. |
| P3-8 | `components/LoginScreen.tsx` | 7 | `onLogin(token: string)` but App ignores the token. | Simplify to `() => void`. |
| P3-9 | `lib/api.ts` 13-14, `App.tsx` 19, `LoginScreen.tsx` 24 | JWT kept in `localStorage` (XSS readable, also sent as a `/ws` query param at `GameScreen.tsx` 306). | Document as accepted risk or follow-up (in-memory token + refresh flow is a server design change). |

## Standards checklist

| Standard | Verdict |
|----------|---------|
| Functional-lite | Pass in the large: no classes anywhere, no OOP patterns in live code. 4 `interface` declarations total (P2-1, P2-2, plus dead `dialog_types.ts`) - triaged. |
| Readonly-first | Partial: `lib/types.ts`, `ui/Button.tsx`, `ui/Input.tsx`, engine props are good; sweep listed in P3-1. |
| Explicit guarded errors | Fixed in this pass for the combat engine (P1-1); remaining catches in the engine are guarded-value style (`catch -> null / keep previous`). Silent catches: none live after P1 fixes. |
| Separation of concerns | Good: zero direct `fetch` in components; all HTTP in `lib/api.ts`. ShopScreen owns its own buy flow locally (works; the duplicate `useShopEngine` is dead, P2-3). GameScreen carries heavy stateful wiring (P2-6). |
| Three-tier | Mostly held: dice/damage/cost math lives in the engine hook or server. Real breaks: STR=10 placeholder (P2-8), potion stub fallthrough (P2-9). |
| Dead/oversized cleanup | 8 dead files + 3 orphaned exports (P2-3); 2 oversized files (P2-6, P2-7); fetch boilerplate (P2-4); misc debug noise (P3-6, P2-7). |

## Verification (after P1 fixes)

- `npx tsc --noEmit` - clean.
- `npm run build` (tsc -b + vite build) - green, 58 modules.
- `npm test` (vitest) - 8/8.
- `npm run lint` - red on pre-existing items (P2-10); not part of this ticket's DoD.
- Changes span: `hooks/useCombatEngine.ts`, `hooks/useMUDSocket.ts`, `components/GameScreen.tsx`, `components/Scrollback.tsx`, plus this doc.
- Browser smoke of combat (ability costs/cooldowns/stun), shop, equip after P1 fixes is queued for Raphael per DoD (player-crawler).

## Triage notes for Leonardo

- Highest-value tickets: P2-1/P2-2 (type the socket/provider layer - clears live lint errors and the GameScreen cast), P2-3 (single dead-file deletion PR), P2-8 (STR field, needs server), P2-9 (potion decision), P2-4 (request() helper - large mechanical diff, do after the dead-file deletions).
- P2-10 disappears with P2-1/2/3/7 plus one eslint tier tweak; treat as a checklist item, not its own ticket.
