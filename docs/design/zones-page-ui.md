---
title: Zones Page (/zones) — UI Design Spec
created: 2026-12-06
type: design
tags: [zones, map-builder, admin-ui]
adr: ADR-0009
status: approved-for-iteration
---

# Zones Page (/zones) — UI Design Spec

Design for ticket **Z — Zones CRUD on /zones**. Builds on ADR-0009 (portal access)
and the approved zone highlight palette (unchanged).

## Route structure

| Route | Purpose |
|---|---|
| `/zones` | Zone list (grid) |
| `/zones/new` | Create form (full page, no modal) |
| `/zones/:id/edit` | Edit form (full page; Save/Cancel returns to `/zones`) |
| `/map?zone=<id>&hl=1` | View on map — deep-link, query-param deterministic |

All routes deep-linkable. No session-storage fallbacks for the map link (QA
determinism requirement from Rapheal's DoD).

## List view — `/zones`

Same admin shell as NPC Manager. Responsive grid of zone cards:

```
┌────────────────────────────────────────┐
│ ● Denriques Pizzeria        (swatch)   │
│ slug: denriques_pizzeria               │
│ 🔒 Pizza Chef   🚫 no_combat           │
│ 12 rooms · Floor G,+1                  │
│ [ Edit ]  [ 🗺 View on map ]           │
└────────────────────────────────────────┘
```

- Header row: page title + **+ New zone** button (top-right, consistent with
  other Content pages).
- Card fields: name, slug (muted), restriction badges, room count, floors
  touched. Palette swatch shows the zone's highlight color.
- Card actions: **Edit** → `/zones/:id/edit`. **View on map** →
  `/map?zone=<id>&hl=1`.
- Empty state: "No zones yet. Create your first zone." + CTA button.

## Edit form — `/zones/:id/edit`

Breadcrumb: `World › Zones › <Zone name>`. Fields:

- **Name** (text, required)
- **Slug** (text, auto-suggests from name, editable, unique per world)
- **Class restriction** (select from DB-backed classes; empty = none)
- **Combat policy** (select: default / no_combat; empty = default)
- Nothing else. Zone membership is set on rooms (map builder), not here —
  keeps this page read-mostly and avoids a second membership editor drifting
  from the map.

Validation: slug unique per world, 422 on collision with field error. Save →
toast + return to `/zones`; Cancel → return without write.

## Map builder changes (part of Z scope)

Left column "Zones" accordion is **removed** and replaced by a read-only
legend — DONE 2026-12-06 (ZoneLegend.tsx, carve-out approved by Leonardo):

```
ZONES ────────────── [Manage]
● Denriques Pizzeria   4
● The Pizza Chefs Guild 4
● The Kitchen           1
● The Freezer           1   [✕ clear]
```

- Rows: color swatch + name + room count; click = deep-link highlight
  `/map?zone=<id>&hl=1` (`[data-zone-legend]` hook for E2E).
- `Manage` → `/zones`; empty state links to `/zones/new`.
- Paint mode mounts under the legend via `ZonePaintTool` + controller.
- Highlight dimming contract implemented in `useZoneHighlight`
  (`?zone=<id>&hl=1`; multi-zone intersection stays lit; unknown zone id
  no-ops). The `map.index.tsx` search-param read is the last merge item.
- No CRUD in the builder — management lives on `/zones`. The legacy
  `ZonesPanel.tsx` stays on disk unused pending the merge-delete decision.

## PageContainer delta (blessed 2026-12-06)

Implementation predates the spec and ships `max-w-[1400px]` for `wide`
(spec said 1200px) plus a boolean `fullWidth` escape instead of `full`.
Blessed as-is: `wide = 1400px`, `narrow = 640px`; map canvas exemption is
the spec's full-bleed rule unchanged.

## Component / style tokens

- Zone card reuses the existing content-card component; only the swatch and
  badge row are new.
- Badges reuse existing 🔒/🚫 chips (same as map sidebar today).
- New token only if the palette needs a swatch slot: `--zone-swatch` (12px
  circle, 2px border-border). Functional-lite: pure components, `Readonly`
  props types, `type` aliases, one exported function per module.

## Open items for Donatello (impl)

1. Zone schema already exists (zones endpoints in API); confirm PATCH of
   `class_restriction` / `combat_policy` is supported or needs a route.
2. Confirm `/map` accepts `?zone=<id>&hl=1` on load (router search params).
3. Room count + floors per zone: single list endpoint with counts preferred
   over N+1 per card.
