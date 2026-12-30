# TASK-006 — Quest completion honesty (ADR-0006 §3)

**Priority:** high · **Status:** TODO · **ADR:** docs/adr/0006-content-agnostic-engine.md

## Defect (evidence 2026-11-29, `quest_progresses` row 7)
Junkyard Justice completed while its talk objectives pointed at a NON-EXISTENT NPC (`e6c513c9…`), with `objective_counts` recording `talk:...:1` — talk steps were credited without a verifiable conversation event. Completion cannot be trusted if objectives can be "satisfiable by nothing".

## Scope
- Every objective type must have an explicit, verifiable crediting event: `talk` = actual conversation/interaction step with the resolved NPC; `kill` = damage-log-attributed kill; `explore` = movement event; `collect` = possession/pickup.
- Credit path resolves the target per world (slug → template) else logs a loud event and refuses credit.
- Regression tests: talk credit requires a real interaction record; unresolvable target never credits; bogus completion impossible.

## DoD
- Engine refuses phantom credit (tests prove it).
- Raph: attempt completion of a quest whose talk target is unresolvable → must NOT complete, and the attempt is visible in the event log.
