---
id: TASK-021
title: OpenAPI spec debt + standing maintenance rule (spec-as-contract)
created: 2026-12-05
updated: 2026-12-05
type: task
status: dispatched
assignee: donatello
adr: ADR-0006
tags: [api, openapi, spec, contract]
---

# OpenAPI spec debt reconciliation + standing maintenance rule

**Sam's directive (2026-12-05, overnight program):** maintain the actual herbst-mud engine's
OpenAPI spec because when the web client is finished, the SSH TUI client will be adapted onto
the API spec. The spec is the contract.

## Findings (verified 2026-12-05)
- Canonical spec: `server/static/openapi.json` (93 paths), served at `/openapi.json`.
- Regeneration: `./tools/openapi-gen/generate.sh` (scans routes, merges `openapi_additions.json`, writes spec + diff summary).
- **STALE:** `POST /exits/connect` (live in server/routes/room_connect.go, registered room_routes.go:25)
  is NOT in the spec. Zone endpoints (`combat_policy` work, T-012) need auditing too.
- `docs/API_REFERENCE.md` last updated 2026-05-10 — older than T-010..T-020 API additions.

## Scope
1. Run `tools/openapi-gen/generate.sh`; reconcile diff — every live route must appear in the
   spec with correct method, path, request/response shapes, and error codes actually
   emitted by the handler (401/403/400/404/409 for exits/connect; zone policy fields where present).
2. Update `docs/API_REFERENCE.md`: new endpoints section (exits/connect, zones if API-exposed),
   refresh the "Last Updated" header. Keep it terse — no novel prose.
3. **Standing rule (write into ADR-0006 consequences or a short note in AGENTS/CONTRIBUTION doc
   if one exists for the repo):** any change that adds/edits a route MUST update
   `server/static/openapi.json` (via generate.sh + additions file) in the same change set.
   The WS message protocol (including the new refusal event — see TASK-014) is documented in
   `docs/API_REFERENCE.md` under a "WebSocket Messages" section since /openapi.json covers REST only.
4. Verify: `curl /openapi.json` contains the reconciled paths; diff summary captured in this task.

## Constraints
Standing: no commits, VM-local binaries, no scaffolds.

## Acceptance criteria
- [x] generate.sh run; 0 missing live routes in spec (LEONARDO VERIFIED 2026-12-05: 97 paths, /api/exits/connect POST w/ 200/400/401/403/404/409, zones×3 present)
- [x] exits/connect documented with all guard codes
- [x] API_REFERENCE.md updated + WS protocol section stubbed (refusal event lands in TASK-014)
- [x] Spec maintenance rule recorded (tools/openapi-gen/README.md top — AGENTS.md write blocked as protected, correct fallback)

**CLOSED 2026-12-05 (Leonardo-verified).** Note: generate.sh had a server/-path resolution bug — fixed in this change.
