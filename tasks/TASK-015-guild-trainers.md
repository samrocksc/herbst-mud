# TASK-015 — Guild trainers (teach abilities, Pizza Chef) (ADR-0007 §5)

**Status:** TODO. Queued behind T-014. **ADR:** docs/adr/0007-guild-halls.md

## Scope
1. NPC template gains optional fields `trainer` (bool) and `trainer_faction` (nullable ref). Admin NPC form gains the toggle + faction select (world-scoped).
2. Player flow: `train` in a room with a trainer NPC → server lists teachable abilities (trainer_faction-matched, filtered to abilities of that faction/class the player lacks or can upgrade), formatted like ability lists. `train <ability>` equips/learns into the first empty slot (1–4) or prompts the player to swap (existing swapAbilities path handles full slots).
3. Faction check: player must hold `trainer_faction` membership (same rule as TASK-014 gate); non-members get a refusal naming the guild.
4. Costs: v1 data can set costs via ability fields already present (defer gold/xp cost math — leave hook, default free). Mark explicitly out of scope: ability leveling, proficiency progression.
5. Seed: one trainer NPC template in The Pizza Chef's Guild (1421) teaching pizza-chef class abilities (Sam creates the template in admin; server just needs the fields + flow).

## Verify (Leonardo) / DoD (Raph)
- smack (no pizza_chef membership) `train` → refusal naming guild.
- smack with pizza_chef membership: `train` lists chef abilities; `train <name>` equips into empty slot 3/4; slot-full swap prompt works; admin template flag persists (world-scoped).
- Go tests: trainer listing filter, equip-on-learn, non-member refusal; tsc/build/tests clean.
