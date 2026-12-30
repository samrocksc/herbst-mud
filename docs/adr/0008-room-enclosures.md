---
id: ADR-0008
title: Room Enclosures — nesting rooms inside rooms (inside/outside map model)
date: 2026-12-05
status: accepted
supersedes: ADR-0006 (partially: extends, does not contradict)
deciders: Sam Clark, Leonardo
---

# ADR-0008 — Room Enclosures

## Context
The map builder renders all rooms on one flat orthogonal plane. A road with a house to the north shows the house's interior rooms as siblings of the road — no notion of "inside". Sam rejected geometric relative sizing (Option A: treemap) as a rewrite of the layout invariants T-011 just established, and chose **Option B: containment relationships + drill-in editing**.

## Decision
1. **Enclosure = parent/child containment on rooms.** `rooms.parent_room_id` (nullable bigint). A room without a parent lives on the outside plane; a room with one lives *inside* that parent's enclosure. The pizzeria block is the pilot: 1418 "Denrique's Pizzeria" could own interior rooms; roads own nothing by default.
2. **Hierarchy is content, not geometry** (extends ADR-0006). No coordinates are derived from containment; the interior canvas re-uses the existing BFS/orthogonal layout engine on the enclosure's sub-graph. Depth limit: 2 levels (outside → enclosure → room) in v1.
3. **Map Builder drill-in.** Breadcrumb `World ▸ Floor ▸ [Enclosure ▸ interior]`; a room card with children carries a "N inside" badge and clicking enters the interior view. Interior layout runs the same invariants (cardinal lanes, single-bend, no overlap) per the T-011 fixture harness; the world-2 invariant test gains enclosure-aware cases.
4. **Exits across the boundary.** An enclosure's door room links outward with the existing Connect tool. `CombatAllowedHere`, zone membership, and required_faction gates compose unchanged — a zone may cover interior rooms; policy resolution walks the room's own `zone_ids` (ADR-0007 semantics unchanged).
5. **Player-visible behavior.** Movement and room descriptions are unchanged; enclosures are admin-side structure. Optional later: "You enter The Pizzeria." wrap on crossing the boundary — out of scope v1.
6. **Migration safety.** `parent_room_id` FK with `ON DELETE CASCADE` for children of a deleted enclosure (delete-enclosure confirms via the existing delete-confirmation flow); no data migration required — all existing rooms stay outdoors.

## Alternatives considered
- **Relative room sizing (treemap):** rejected — rewrites the layout solver, couples presentation to content, breaks shipped invariants.
- **Flat plane + naming only:** rejected — no truthful inside/outside navigation.

## Consequences
- T-011 invariant tests must treat enclosure sub-graphs as separate layouts (interior + exterior both tested).
- Connect tool targets filter: connecting an interior room to an outside room requires the door room convention (v1: allowed only from the enclosure entry room; refusal message names it).
- New tickets: T-017 (schema + API), T-018 (Map Builder drill-in UI), T-019 (player-visible wrap, deferred).
