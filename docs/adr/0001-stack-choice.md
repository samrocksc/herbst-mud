---
id: 0001
slug: stack-choice
status: accepted
---

# ADR-0001: Stack choice

Go 1.25 + ent/Atlas for backend and SSH TUI; PostgreSQL 15 for data; Vite + React + TanStack Router for admin and web-client. World content stays data-driven in Postgres, never hardcoded. Rationale: mature MUD engine ergonomics, WS for server-driven SSH screens, data-driven multi-world support.