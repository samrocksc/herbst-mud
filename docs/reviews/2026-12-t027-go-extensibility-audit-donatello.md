# T-027 Go Human-Extensibility Audit & Refactor Plan

Auditor: Donatello (donatello)
Scope: server/, herbst/ Go code
Date: 2026-12

## 1. Scope & inventory
- server/ Go module (gateway + API + services)
- herbst/ Go module (terminal MUD client)

## 2. Findings (leverage order, highest impact first)
1. Service layer lacks seams (interfaces) → hard to mock/test. Introduce functional options + small interfaces at package boundaries.
2. Godoc coverage gaps on exported symbols; add package-level and exported func doc.
3. Large functions; split into small fp-ish pure helpers (no receivers where possible).
4. Error-as-value inconsistency; prefer `king`-style or sentinel errors + `errors.Is` wrapping.
5. Logging via pino-equivalent (zap/slog); unify behind a Logger interface; --debug flag wired into config flags.
6. No classes: keep structs as data, funcs as behavior; no method-heavy OOP.

## 3. Refactor plan (incremental tickets, one at a time)
T-027.1 — Add godoc package docs + exported symbols (server, herbst) [first]
T-027.2 — Logger seam: inject pino/slog Logger via config; --debug flag
T-027.3 — Service layer seams: narrow interfaces at store/api boundaries
T-027.4 — Split large handlers into small pure funcs
T-027.5 — Error wrapping + sentinel errors

## 4. Constraints
- One ticket at a time (standing rule). No coding until review sign-off.
- Tests mandatory; Raphael sign-off required.

## 5. Non-goals
- No framework rewrite. No DB migration.
