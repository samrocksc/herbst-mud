---
title: herbst-mud — Admin Design Notes
created: 2026-11-17
updated: 2026-11-17
type: design-doc
tags: [herbst-mud, admin, design]
slug: herbst-mud
---

# herbst-mud — Admin Design Notes (michaelangelo)

## World scope (non-negotiable)
- All list calls include `?world_id=` from `WorldStore.currentWorld` (localStorage number, parsed as string).
- world_id is never a form field on create; it's injected from WorldStore (`currentWorld || "default"`), consistent with `items.new`, `npcs.new`, `recipes.new`.
- Cross-world reads are a bug — treat as P1.

## ResourceSearchModal contract
- Shows 5 most-recently-updated rows by default.
- Populates the relevant entity list; does not mutate state.
- Empty state: ".empty-state" pattern (centered, muted).

## Component patterns (reuse, don't reinvent)
- Surfaces: Tailwind v4 theme tokens in `admin/src/index.css` (light theme). Prefer tokens over hardcoded colors.
- CRUD routes: TanStack Router file-based; detail via `*.index.tsx`, edit via `*.editForm.tsx`.
- Forms: controlled `form` state + per-field setter; validation inline; `success-message` / `error-message` banners.
- Modals: `.modal-overlay` + `.modal-content` + `.modal-header/footer`; escape closes.
- Tables: `.table` (light) for admin, `.table-dark` not for admin surfaces.
- Badges: `.badge-admin` / `.badge-player` / `.badge-classless` for role labels.
- Tag input: `.tag-chips` + `.tag-input-wrapper` (existing, reuse).

## DoD for design artifacts
- `tsc` (web/admin) green, no new CSS regressions.
- Screens reflect currentWorld scope before review handoff to @raphael.