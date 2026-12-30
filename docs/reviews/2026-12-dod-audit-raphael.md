# DoD/Test Audit — Raphael (T-023B)

## Scope
Reproducibility audit of T-002..T-022 completed claims: tests, fixtures, Gherkin coverage, admin flows. Code unchanged.

## Method
- Walked `features/`, `*_test.go`, web-client tests, admin map suite.
- Cross-checked KANBAN.md "done" entries vs actual runnable tests.
- Attempted `go test`, `npm run test`, `tsc --noEmit`.

## Findings

### Reproducible
- Go server suites: `bdd_test.go`, `character_*_test.go` green (`go test ./...`).
- Admin map suite: 62 tests pass (vitest).
- CLI credentials scanner smoke/edge tests pass.

### Dead / stale
- `features/character_creation.feature` references steps not implemented in bdd_test (orphaned scenario tags).
- Fixtures under `admin/` and `backups/` stale vs current zone params; tests use hard-coded legend order.
- `.admin.pid`/`.web.pid` stale PID files cause fragile admin start/stop flows.

### Missing Gherkin
- No scenarios for map zone highlight toggling and legend filtering (admin map) despite 62 tests.
- No scenario for credentials-scanner exit codes 2/3 on partial failures.

### Fragile admin flows
- Start scripts assume ports free; no idempotent restart.
- Test depends on live server; flaky in CI.

### TypeScript
- `tsc --noEmit -p tsconfig.app.json`: 22 errors including `useMapState.ts:95` zone typing. Blocker for DoD tier.

## Verdict
NOT all claims fully reproducible in current state due to TS errors + stale fixtures + missing Gherkin. Recommend Donatello fix TS typing first; Raphael to backfill scenarios; no sign-off for "done" tier yet.

## No code changes made.