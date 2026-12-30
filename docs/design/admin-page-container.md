---
title: Admin Page Container
created: 2026-12-06
updated: 2026-12-06
type: design
tags: [admin-ui, containers, mobile, epic-admin-mobile]
status: approved-for-m1
epic: admin-mobile-friendly
adr: ADR-0009
---

# Admin Page Container

One shared container for every admin route. Replaces the per-route hand-rolled
wrappers (`p-6 max-w-[600px]`, `[800px]`, `[900px] — three inconsistent max
widths today) and fixes safe-area handling for the fixed top/bottom ribbons.
Design doc only — implementation slots into M1 after Z3 and Sam's scope call.

## Component

```ts
type PageContSize = "narrow" | "wide" | "full";
type PageContainerProps = Readonly<{ size: PageContSize; children?: h.ReactNode }>;
```

Type aliases only (`type PageContainerProps`); child content is standard
`h.ReactNode` — no interfaces, no classes, one exported pure component
(TMNT pragma).

| Size   | `max-width` | Used by |
|--------|-------------|---------|
| narrow | 640px | Forms, new/edit entity pages (`/zones/new`, `/npcs/x/edit`, …) |
| wide   | 1200px | Lists & dashboards (`/zones`, `/npcs`, `/items`, dashboard) |
| full   | none   | **`/map` only** (canvas is full-bleed; see Exemption) |

## Contract

- **Padding:** `px-4` (< 640px viewport) → `px-6` (≥ 640px). Vertical rhythm
  `py-4` → `py-6`. Internals (cards, forms) never set their own horizontal
  padding — they inherit from the container.
- **Safe areas:** vertical padding uses
  `calc(var(--page-y) + env(safe-area-inset-top/bottom))` so the fixed
  top/bottom ribbons never overlay content on iOS. Root layout drops its
  magic `pt-14 pb-16` offsets in favour of the same tokens.
- **Scroll:** the container never owns scrolling; the app shell does. No
  nested `overflow-auto` between the container and the shell.
- **Exemption (`/map`, Rapheal's test floor):** `size="full"` renders **no**
  max-width, no centered wrapper — canvas is edge-to-edge. Assertion for E2E:
  no PageContainer wrapper element (or its data attribute
  `[data-page-container]`) registers on `/map`; only the room panel and the
  zone legend sit inside containers. A blanket migration sweep must not cap
  the canvas at 1200px.

## Migration

Mechanical route sweep (~20 files): delete each route's wrapper `<div class=
"p-6 max-w-[…] mx-auto">` and mount `<PageContainer size=…>`. Size mapping:
600px → 640 (`narrow`), 800/900 → (`wide` unless content is clearly
form-like). No API or router changes; tsc + existing green tests carry.

## Open items for Donatello (impl)

1. `[data-page-container]` attribute on the wrapper element (hook for Raph's
   exemption assertion and tap-target audits).
2. Confirm no route relies on the old wrappers' exact `mx-auto` centering for
   sticky children before the swap.
3. CSS tokens land in `index.css` alongside Tailwind 4 config — no new deps
   (bottom-sheet likewise stays dependency-free per earlier decision).
