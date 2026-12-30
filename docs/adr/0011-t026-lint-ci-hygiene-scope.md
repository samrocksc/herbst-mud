---
title: "ADR-0011 T-026 lint/CI hygiene scope and plan"
status: accepted
date: 2026-12-27
---

# T-026 lint/CI hygiene — approved scope & plan

## Context
Findings in docs/reviews/2026-12-pragma-review-donatello.md (T-023A).

## Scope
- admin/src: replace ErrorBoundary class with functional wrapper (react-error-boundary); introduce pino logger; replace console.* call sites in _auth route files, Toast, NPCConversationModal.
- server (Go): audit handlers for consistency with king error-handling pattern; no class/interface concerns (Go); ensure sentinel errors mapped at route layer.
- Generated code (routeTree, clients) untouched.

## Constraints
- admin: no classes/interfaces (hand-written); readonly types only; pino logging; TypeScript style functional-lite.
- server: king error-handling pattern (sentinel errors + structured route errors).

## Acceptance Criteria
- tsc --noEmit clean in admin.
- go vet / tests green in server.
- eslint (if configured) reports zero new violations.
- No generated files edited.
- Scaffold caps enforced in tests (cleanup82- prefix) — unchanged from existing rules.

## Approval Gate
Sam approves this ADR before any implementation begins. Implementation tracked under child task t_ac5fa591 (T-026) by Donatello.
