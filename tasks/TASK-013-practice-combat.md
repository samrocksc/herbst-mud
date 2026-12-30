# TASK-013 — Practice combat zone (sparring: nobody dies) (ADR-0007 §3)

**Status:** TODO. Queued behind T-012. **ADR:** docs/adr/0007-guild-halls.md

## Scope
1. In `practice` policy zones, combat starts normally (full round engine: d20/AC/crits, stamina+mana costs, cooldowns) with three server-side overrides:
   - HP floors at 1: when a hit would reduce HP below 1, clamp to 1 and emit "You are beaten to the brink — sparring ends." Combat ends, both sides disengage.
   - No death path: skip death_service entirely (no respawn, no corpse/loot, no `FireDefeatEvent` XP).
   - No XP/gold rewards on spar end.
2. Round log lines tagged as practice (damage category "spar") so client styling can differ later (optional polish).
3. Disengage: leaving a practice zone cancels combat and heals nothing (keep simple).
4. Seed test case: Freezer (1420) or The Pizza Chef's Guild (1421) set to `practice` for testing.

## Verify (Leonardo) / DoD (Raph)
- smack vs ooze in the practice room: fight runs multiple rounds, loser's HP pins at 1, no "drops gold"/"+XP", no respawn, no death flow, combat log shows practice styling/tag.
- Same fight in open world still kills normally (regression, e.g. Orange Ooze in A Dank Ass Closet → 10 HP kill + loot).
- Death-path unit tests prove death_service skipped under practice; Go tests + build green.
