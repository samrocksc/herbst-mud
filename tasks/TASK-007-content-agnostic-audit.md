# TASK-007 — Content-agnostic audit sweep (ADR-0006 enforcement)

**Priority:** medium · **Status:** TODO · **ADR:** docs/adr/0006-content-agnostic-engine.md

## Problem
ADR-0006 establishes the contract; the existing code must be brought into compliance. Known past violations include hardcoded classes (fixed), stored map coords (fixed), spawn-room hardcoding (fixed), but a full sweep has never been done, and new leaks keep appearing (quest slugs in engine paths, `INITIAL_INVENTORY` placeholders).

## Scope
1. **Web client sweep:** grep all components for world IDs, entity names, room numbers, item/ability constants → must render from API payloads. `INITIAL_INVENTORY`-style placeholder data eliminated from GameScreen family.
2. **Server sweep:** engine code must not branch on specific slugs/names/UUIDs ("bort", "ferguson", specific template UUIDs). Anything found moves to dbinit seed data or template fields.
3. **dbinit audit:** all bootstrap content in `server/dbinit/` verified world-scoped and idempotent; document the authoring contract (which fields each entity needs to be fully data-defined).
4. Output: a short `docs/content-agreement.md` listing the per-entity data contract (what an author must define to add a world without code changes).

## DoD
- Zero content constants found in engine/client code paths (grep-verified) or each one ticketed with an owner.
- New-world test: spin a throwaway world seeded from dbinit, confirm player join + quest listing requires no code changes.
