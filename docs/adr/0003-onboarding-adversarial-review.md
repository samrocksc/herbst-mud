# ADR-0003: Onboarding Adversarial Review of `docs/product/herbst-mud.md`

## Status
Proposed

## Context
Reviewed North Star/Product Research/Technical doc landed by Leonardo for onboarding the existing herbst-mud engine.

## Findings
1. Three-tier architecture (house rule #5) is asserted by stack, not documented: no split between transport (Gin handlers), domain/business rules, and data (ent). Recommend making the layering explicit in the technical section before new features land.
2. World isolation depends on client-supplied `?world_id=` from `localStorage` WorldStore. Server never derives tenant from auth; a stale or tampered value crosses worlds. Needs server-side enforcement + validated scope middleware; tracked by Raph's feature spec.
3. Auth is username/password only (SSH + web). No rate limiting or brute-force protection documented; add non-functional requirement.
4. Tests command list references `make test-server`, `make test`, `tsc`; dev DB prerequisite (docker-compose postgres) not in DoD line. Add to DoD.
5. ADR index now consistent: 0001 (stack), 0002 (SSH screens), 0003 (this review).

## Decision
Adopt 1–4 as required additions to docs/product/herbst-mud.md before DoD is considered met. No code change now.

## Consequences
- Minor doc/contract edits needed; @raphael's Gherkin already covers points 2 and 3 partially.
- Leonardo to update technical section.