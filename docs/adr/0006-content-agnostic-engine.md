# ADR-0006 — Content-agnostic engine (multi-tenant MUD paradigm)

**Date:** 2026-11-29 · **Status:** Accepted (Sam: "frontend and backend completely agnostic of the content")
**Related:** ADR-0002 (server-driven WS screens), TASK-005/006/007, story from quest-defect audit 2026-11-29

## Context
herbst-mud is a multi-world (tenant) MUD engine. Today content leaks into code in concrete, damaging ways: quest objectives reference raw NPC instance UUIDs (which die on respawn) and non-existent UUIDs; engine code special-cases known entity names/slugs (`"bort"`, `"ferguson"`); map layout was once stored, then correctly derived; classes were once hardcoded, then correctly DB-driven.

## Decision — the content-agnostic contract
1. **Mechanics in code, content in data.** Engine (Go server, SSH TUI, web client) implements generic mechanics: quests with typed objectives, vendors with stock, equipment slots, combat rolls. All world-specific facts — names, IDs, slugs, room graphs, item templates, quest text — live in Postgres scoped by `world_id` and are served to clients verbatim.
2. **Resolve by stable keys, never raw instance IDs.** Content references resolve through template slugs (e.g. quest objective `target_id: "bort"` → NPC *template* slug per world), resolved at runtime against the acting world. Template slugs are respawn- and rebalance-safe.
3. **Engine validates references, never assumes them.** On write (admin create/update), content must pass referential validation; dangling refs are rejected with structured errors. At runtime, an unresolvable target is a loud, logged event — never silently credited (the quest-talk credit bug).
4. **Client renders, does not know.** Web client consumes server-produced screens/payloads (per ADR-0002). No per-world conditionals, no entity name constants in components.
5. **Seeded bootstrap content lives only in `server/dbinit/`** — idempotent, world-scoped seed data, never engine constants.

## Consequences
- Bugs like "quest targets a non-existent NPC UUID" become structurally impossible (write-time validation) and loudly surfaced at runtime (event log) rather than silently completed.
- New worlds/tenants require zero code changes — content authoring plus seeding only.
- Cost: a reference-resolution layer (slug → template per world) and write-time referential validators; mitigated by it replacing the current ad-hoc mixed conventions.
