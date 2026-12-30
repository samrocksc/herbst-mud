---
title: herbst-mud — North Star, Product Research, Technical
created: 2026-11-17
updated: 2026-11-17
type: product-doc
tags: [herbst-mud, onboarding, tmnt]
---

# herbst-mud

## 1. North Star
Build a multi-MUD *engine*, not a single game — worlds, NPCs, items, quests, abilities, and factions are data-driven via Postgres, authorable through the admin panel. Consumers: SSH (Bubble Tea TUI, :4444) and browser (`web-client/`, :5174) players, plus admin authors (`admin/`, :5173). Stack: Go 1.25 (herbst SSH client `herbst/`, server `server/` Gin+ent+Atlas), PostgreSQL 15, Vite+React (admin, web-client). Single DO droplet via Docker Compose + Cloudflare Tunnel.

## 2. Product Research
- Boundary: worlds strictly isolated by `world_id` (target bug family: see [[adr/0002-ssh-screen-refactor]] history + leaked faction/category world bugs).
- Three client surfaces share one REST API (`/api/*`) + WS (`/ws`) backend.
- Gherkin specs in `features/`; BDD server tests via `make test-server-bdd`.
- Admin UX baseline: URL-driven CRUD, ResourceSearchModal populates 5 most-recently-updated rows by default.

## 3. Technical
- Schema in `server/db/schema/` (ent), migrated on server start + Atlas versioned migrations.
- SSH client: server-rendered screens over `/ws` (no hardcoded world data); auth username/password only.
- Three-tier layering (transport → domain → data) enforced per ADR-0003.
- World scoping: server-side `?world_id` enforcement/middleware; client WorldStore is hint only, never authority.
- Admin reads `currentWorld` from WorldStore (localStorage number) and passes `?world_id=` on list calls; body-supplied `world_id` rejected.
- Admin UX: ResourceSearchModal populates 5 most-recently-updated rows by default.
- Auth hardening: rate limiting / brute-force protection on auth endpoints (non-functional requirement).
- DoD: `make test` + `make test-server` + `tsc` (web/admin) green; dev-DB (postgres :5432) prerequisite; Raph signs before done.
- Resume triggers tracked in AGENT_KNOWLEDGE.md.