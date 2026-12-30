# TASK-005 — Quest targeting: template-slug convention + ref validation (ADR-0006)

**Priority:** high · **Status:** TODO · **ADR:** docs/adr/0006-content-agnostic-engine.md

## Defects (evidence 2026-11-29, DB audit)
1. `quests` 5/8/11 ("Junkyard Justice" + `_w15`/`_w16`) have talk objectives targeting NPC UUID `e6c513c9-4cbd-4dc5-8b0c-d317a8cef29a` — **no such NPC exists**; quest is uncompletable.
2. Mixed targeting conventions across quests: world-2 quests use raw instance UUIDs; quest 3 uses slugs (`"bort"`, `"ferguson"`). UUID targets die on respawn/rebalance.

## Scope (per ADR-0006)
- Normalize all quest objective `target_id`s to **template slugs, resolved per world** (kill targets = NPC template slug; talk = NPC template slug; explore = room number is world-scoped already; collect = template slug). Bort/Ferguson references repaired to their real template slugs.
- Write-time referential validation: quest create/update rejects objectives whose slugs don't resolve in the target world (structured 400 with the offending objective index).
- Runtime: unresolvable objective target logs a loud event and is non-creditable — no more silent talk-step credit.

## DoD
- Slug resolver + validators implemented engine-side (service layer); no engine special-casing of specific slugs.
- Go tests: resolver per-world, dangling-ref rejection on create, runtime unresolvable → loud non-credit.
- Data migration for existing quests (5/8/11 repaired; conventions normalized).
- Raph: live walkthrough — accept Junkyard Justice as smack, complete talk/kill/talk, confirm completion fires and rewards apply.
