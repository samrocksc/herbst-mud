# TMNT Coding Pragma Review — Donatello (admin/ + server/)

## Scope
- admin/src (TS/TSX)
- server (Go)
- Pragma: no classes/interfaces (hand-written), Readonly types, pino logging for TS; Go error-handling conventions (sentinel errors, structured route errors).

## Findings
### High
- admin/src/components/ErrorBoundary.tsx:13 — class extends Component (pragma: no classes). Rewrite as functional boundary wrapper via react-error-boundary or functional fallback.
- admin/src/utils/log.ts:4 — console.error instead of pino. Replace with pino logger.

### Medium
- admin/src/routes/_auth/* new.tsx — console.error usages (socials:36, GameSkillForm:104, recipes.new:108, items.new:115, SkillForm:61, quests.new:86, export:52, triggers.new:121, npcs.new:112/123) — pino required.
- admin/src/components/Toast.tsx:27, NPCConversationModal.tsx:84 — console.error/log.

### Low/Generated (ignored)
- Generated clients/routeTree use interface/classes; do not hand-edit.

### Go
- Error handling conventions generally followed (sentinel errors mapped at route layer). Review individual handlers for consistency; no classes/interfaces applicable.

## Suggested fixes
- Replace ErrorBoundary class with library functional component.
- Introduce pino logger utility and replace console.* call sites.
- Keep generated code untouched.

No commits requested.
