# Skills & Magic — Combat-Round Playtest Findings (UX)

**Date:** 2026-12-01 · **Tester:** Leonardo (browser drive, smack Lv 28 trash_mage, world 2, "A Dank Ass Closet") · **Method:** 3 live combats vs Orange Ooze, skill casting, DB cross-checks.

## What works well
- Real round engine: d20 rolls, AC checks, FUMBLE flavor lines, per-round ticks (~1s), kill → loot line ("Orange Ooze drops 3 gold!"), instant respawn.
- Combat entry via room-panel NPC click → Attack → Confirm (two-step confirm is good anti-grief UX).
- Skill slot bar in combat (1 Slap / 2 Back-off / 3,4 empty / 5 Potion / F Flee).

## Defects (blockers for skills & magic feel)
1. **Ability queue never fires.** "⏱ Queued: Slap" logged twice; both rounds resolved as plain melee hits. No mana/stamina change (DB: STA 50, MANA 50 unchanged), no ability log line, no cooldown started. Magic is dead letter in web combat.
2. **Loot/XP feedback broken.** Kill log says "drops 3 gold" but header GOLD stayed 0 (DB gold_credits=5). No XP gained message (DB xp 5795). Vitals header never updates from combat events.
3. **Combat commands stubbed.** `fight`, `attack` (chat) → "Command not yet implemented."; `F` hotkey → same. Only path to combat is the NPC chip click — undiscoverable. Room panel even *advertises* "F fight" as a function.
4. **Noise.** Orphan `pong` lines with no context appear in scrollback.
5. **Skill bar is opaque.** No cooldown countdown, no cost (STA/MANA) shown on slot chips, slot 3–4 empty with no "learnable?" affordance. Lv 28 character showing 2 basic attacks while the world has 44 abilities (Concentrate, Scream, Trash Bolt, Junk Shield… mana-costed) is invisible to the player.
6. **Gold desync at session start.** smack arrives with GOLD 0 vs DB 5 — header initialized from shop.gold (TASK-002 residual, still no fix).

## Junk found during playtest
- Worlds `ooze_roundtrip`, `ooze_final_test` in the player world list (QA leftovers — cleanup candidate).

## UX ideas (post-fix)
- Cooldown ring/countdown on skill chips + greyed state while cooling.
- Show STA/MANA cost + can't-afford styling on chips; mana bar pulses when a free cast is available.
- Kill toast with XP + gold delta ("+12 XP · +3 gold"), header animated tick.
- Round pacing: brief pause between resolve lines (currently 4 lines land in the same second).
- Target panel: enemy HP bar (Ooze showed "3/10 HP" text only).
- "Combat log" tab in scrollback filter.
