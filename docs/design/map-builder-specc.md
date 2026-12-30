---
id: map-builder-enclosures-gated-zones-spec
title: Map Builder UI Spec — Room Enclosures (ADR-0008) + Gated-Zone Color Coding
created: 2026-12-07
updated: 2026-12-07
type: design-spec
status: draft
adr: ADR-0008, ADR-0007
mockups: docs/design/map-builder-master.html, docs/design/map-builder-interior.html
tags: [design, map-builder, adr-0008, zones]
---

# Map Builder UI Spec — Enclosures + Gated Zones

Companion mockups (open in a browser):

- `docs/design/map-builder-master.html` — exterior plane: enclosure card style, gated card style, zone tints, unified "+" menu, detail panel.
- `docs/design/map-builder-interior.html` — drill-in interior view: breadcrumb state, shell overlay, entry-room door edge, "Add Room inside".
- `docs/design/map-builder-edit.html` — dedicated Edit Room page (route-keyed), built from the same token set.

All tokens in the mockups come from `admin/src/index.css` (`--color-*`). No rebrand; only the existing vocabulary (2px-bordered 140×100 cards, gray 4px edges, yellow/red selected state, small icon toolbar) extended.

---

## 1. Visual language (unchanged baseline)

- Pinned card box: `NODE_W=140`, `NODE_H=100` (`constants.ts`); long names/exit labels truncate inside the box.
- Card: `rounded-lg`, 2px `--color-border`, `--color-surface` bg; hover border → `--color-primary`.
- Selected: `bg-yellow-400`, 4px `border-red-600`, ring, `scale-110` (matches existing `RoomNode`).
- Edges: 4px `#374151` orthogonal polylines; selected edge 5px `--color-primary`; animated 5px `--color-accent`.
- Root card: `--color-accent` bg; starting room: `--color-primary` bg.
- Type: UI sans only; card name 11px bold, id 10px, exit labels 7.5–8px, badges/chips 9–10px.

---

## 2. Room enclosures (ADR-0008)

### 2.1 Enclosure card (RoomNode)

- A card with children keeps its exact size (140×100). Add:
  - **Double ring**: 2px dark border plus a 2px `outline` offset 3px (`outline: 2px solid var(--color-border-dark); outline-offset: 3px`). Reads as a shell without resizing the box.
  - **"N inside" badge**: dark pill, top-right, overflowing the border by ~8px (`top:-10px; right:-8px`), text `🏠 3 inside`. `N = count of direct children`.
  - **Drill-in hint**: `⤵ drill in`, 7.5px, centered at the card bottom, visible on hover only.
- Click behavior: clicking any part of an enclosure card **enters the interior view** — enclosure cards do not participate in plain selection. To still allow viewing/deleting the enclosure itself, the card's detail opens only when nothing is drilled in and the click was on the badge? ← **No:** keep Sam's simple rule — click = drill in; enclosure details come from interior breadcrumb hover state or the Rooms list. Delete-enclosure flows through the existing delete-confirmation modal from the Rooms list.

### 2.2 Breadcrumb (new component: `MapBreadcrumb`, rendered above the canvas)

- Exterior plane: `World ▸ Floor 3 ▸ Denrique's Pizzeria` (name bold, plain) + muted hint `exterior plane shown · click an enclosure card to drill in →`.
- Interior: `World ▸ Floor 3 ▸ [Denrique's Pizzeria ▸] interior` — enclosure crumb is a dotted-underline primary link (drills back out), `interior` renders as the active pill: `--color-accent` bg, `#7c2d12` text, 4px radius, 2px 8px padding.
- Right side of the bar: `🏠 3 rooms inside · depth 1 of 2` (depth cap surfaced per ADR-0008 §2).
- Attaches to: a slim bar between `MapToolbar` and `ReactFlowCanvas` (crumb bar bg `--color-surface`, bottom `--color-border`). Toolbar keeps floor/zoom; enclosure navigation lives in the crumb.

### 2.3 Interior canvas view (`ReactFlowCanvas`, new mode)

- Same grid, same orthogonal engine, fresh BFS layout on the enclosure sub-graph (ADR-0008 §2 — hierarchy is content, not geometry; positions are NOT inherited from the exterior plane).
- A soft **shell overlay** behind the interior rooms: 2px dashed `--color-text-muted`, 12px radius, `rgba(255,255,255,.55)` fill, inset ~36px top / 24px sides, with label `interior of Denrique's Pizzeria (#1418)` (top-left, surface bg, 9.5px). Purely visual; not interactive; sits at z-index 0 like the grid.
- Cards render through the unchanged `RoomNode`; interior cards carry no enclosure badge unless they themselves own children (depth 2 in v1 — a child-with-children card shows the same badge and drills to level 2, breadcrumb gains one more segment).
- **"Add Room inside" affordance**: one dashed empty slot card (140×100, 2px dashed `--color-text-muted`, transparent bg) placed in the first free BFS slot. Contains `＋` (16px) over `Add Room inside` (11px semibold). Hover: border/text → `--color-primary`. Click = open `NewRoomModal` preset to `parent_room_id = enclosure`.
  - Empty enclosure: the slot card IS the empty state — no extra empty-state banner.
  - Full BFS window (no free slot): the affordance degrades to a toolbar-only action; the "+" menu item `Add Room inside…` opens the modal and relayout runs after create.
- **Back to floor**: toolbar gains a `⬅ Back to floor` ghost button when in interior mode (mirrors breadcrumb click).

### 2.4 Boundary-door rule (ConnectRoomsModal + edge renderer)

- Inside→outside connections are allowed **only from the enclosure entry room** (ADR-0008 consequences). In interior mode, `ConnectRoomsModal` filters exterior targets out for non-entry rooms; the target list section shows a muted line: `Only the entry room (#1419) can connect outside.`
- If a user attempts a cross-boundary link from a non-entry room (e.g. drag-connect), show the existing inline refusal style with text naming the entry room: `Connect outside is allowed only from the entry room: Pizzeria Front (#1419).`
- Door edge render (`ExitLineRenderer`): a boundary-crossing edge renders **teal (`#0e7490`, the `--color-badge-player` family) with a `9 5` dash** to distinguish it from in-plane 4px gray edges. Straight or single-bend per existing invariants — no new edge shapes. A static label `door → <outside room>` sits near the crossing.
- Entry room card gets an accent badge: `🚪 entry` (accent pill, top-left, mirroring the enclosure badge placement), plus a 3px soft ring `#fde68a55`.

---

## 3. Gated-zone color coding (ADR-0007 + Sam's ask)

### 3.1 Gated room card (RoomNode)

When a room's zone chain resolves to a `required_faction`:

- **Lock accent**: 2px card border in the faction tint color (zones already carry a `color` field; mockup uses `#7c3aed`).
- Background tint: faction color at ~5–8% alpha (`#f8f6ff` in mockup).
- **Gated badge**: faction-tint pill, top-left overflow (`top:-9px; left:-8px`): `🔒 Sewer Crew` (white text, 9.5px).
- Locked cards keep normal size, truncation, and selection behavior; selection state wins visually (as today) — lock border is superseded by the selected style while the badge remains visible.

### 3.2 Zone policy visualization

- **Zone tint rectangle**: 1.5px dashed rect in the zone's color at 5–7% bg alpha, drawn behind its member cards on canvas (z-index 0, non-interactive, above grid, below edges). Label chip on the rect's top edge: policy icon + policy + gate, e.g. `🚫 no_combat · required_faction: Sewer Crew`.
- **Policy chip on card** (if the card isn't inside an obvious tint, or as the primary card-level signal per mockup): small 9px pill centered over the card's top border (`top:-10px`, translateX(-50%)): `🚫 no_combat` (blue chip), `🎯 practice` (amber chip), free zones show **no chip** (matching `policyChip()` in `ZonesPanel.tsx`).
- **Toolbar legend** (always visible, right side of toolbar): four items — `🔒 faction-gated`, `free`, `no_combat`, `practice` — each a tiny swatch with label; 11px, muted text, surface chips with 1px border.
- At-a-glance reading order: zone tint → policy chip on card → lock badge for the gate → legend explains the vocabulary.

### 3.3 Detail panel tie-in (RoomDetailPanel)

- Zone row: zone-name chips + a filled `🔒 <faction>` chip when gated; `Policy` row shows the literal policy with its emoji.
- New muted helper line (selected room only): whether the room sits inside an enclosure, e.g. `Inside Denrique's Pizzeria? No — outdoor room.`
- **Edit Room = navigation, not editing in-place.** The panel stays read-only summary. Its `Edit Room` button is a prominent primary action that **navigates to the dedicated edit route** (§4); the panel never hosts form fields.
- **State restoration on return:** both Save and Cancel navigate back to the map; the app restores the exact session — same plane (exterior or `<enclosure>/interior`), same floor, same room still selected (yellow/red selection), same zoom and breadcrumb. Selection/zoom/plane are restored from the URL params (see §4 route) plus the preserved map state; the room is resolved from the URL id, so a refresh on return does not lose it.

---

## 4. MapEditPage — dedicated edit route (Sam's requirement)

- **Route:** child of /map keyed to the room id. Sam's verbatim target URL: `http://100.67.206.65:5173/map?room=1419/edit`; implementers reconcile the exact TanStack Router path shape (e.g. `/map/$roomId/edit` or a `/map` search-param variant). The interaction contract is: the URL always carries the room id.
- **Deep-linkable/sharable:** navigating to the URL directly (fresh tab, pasted link) loads the edit page for that room id only from the URL — no in-app navigation hop required; unknown/invalid ids show the existing inline error style, never a blank page.
- **Layout (same token set):**
  - Top bar identical posture to the map toolbar: breadcrumb showing the **origin context preserved** — `World ▸ Floor 3 ▸ Denrique's Pizzeria ▸ interior ▸ Pizzeria Front (#1419)` — with `interior` (or `Floor 3`) clickable to abandon the edit; right side: `⬅ Back to map`.
  - Page body: single centered form card (`--color-surface`, 1px `--color-border`, 8px radius, max-width ~720px) with header `Edit Room — Pizzeria Front (#1419)`.
  - **Fields, RoomEditor vocabulary exactly** (`RoomEditor.tsx`): `name` (text, FormField), `description` (TextareaField), `atmosphere` (select: air default), `tags` (comma text), `posZ` (NumberField — floor), `exits` (per-direction SearchableSelect, bidirectional semantics unchanged; interior rooms show the §2.4 entry-room rule inline if applicable), `zoneIds` (RoomZonesField chips), `isStartingRoom` / `isRootRoom` (toggles).
  - Footer: `Save` (primary) + `Cancel` (ghost) right-aligned; unsaved-change guard — navigating away via breadcrumb with dirty fields prompts the existing confirm style.
- **Save/Cancel behavior:** Save runs the existing `updateRoom` semantics (version-guard intact), shows the existing toast, then returns to the map per §3.3 state restoration. Cancel discards and returns identically.
- **Where it attaches:** new `MapEditPage` route component wrapping `RoomEditor.tsx` field vocabulary (reusing the fields, not the in-panel modal wrapper); `RoomDetailPanel` "Edit Room" becomes the navigator.


---

## 4. Attachment map (for Donatello)

| New element | Attaches to | Notes |
|---|---|---|
| Enclosure ring + "N inside" badge + drill hint | `RoomNode.tsx` | Needs `childCount` prop threaded from canvas node data |
| `MapBreadcrumb` (new) | Between `MapToolbar` and `ReactFlowCanvas` in `MapCanvas.tsx` | Owns `view: { plane: 'exterior' \| enclosureId }` |
| Interior mode + BFS sub-layout | `ReactFlowCanvas.tsx` + layout engine | Same invariants run on the sub-graph; canvas remounts on plane change |
| Shell overlay + "Add Room inside" slot | `ReactFlowCanvas` (interior mode) | Slot card is a placeholder node, not a room |
| `⬅ Back to floor` | `MapToolbar` (interior mode only) | Disabled/hidden on exterior |
| Door-edge styling (teal dashed) + label | `ExitLineRenderer.tsx` | Flag edge as boundary-crossing when endpoint rooms straddle `parent_room_id` |
| Gate filters in Connect | `ConnectRoomsModal.tsx` | Target list filtered for non-entry rooms in interior mode |
| `Edit Room` primary action navigates to edit route | `RoomDetailPanel.tsx` | Replaces in-panel/modal editing; navigates to `/map?room=<id>/edit` per §4 |
| `MapEditPage` (new route) | Router (TanStack) — child of `/map`, room id in URL | Wraps `RoomEditor.tsx` field vocabulary; restores selection/zoom/plane on return |
| Lock border + gated/policy chips | `RoomNode.tsx` | Needs zone/policy/faction resolution props |
| Zone tint rects | `ReactFlowCanvas` layer under cards | From zones data; skip when zone has no visible member rooms |
| Legend chips | `MapToolbar.tsx` | Static, right-aligned |
| `Add Room inside…` menu item + Create group headers | `MapToolbar.tsx` ("+" menu, TASK-012) | Group header `Create`; enabled only when a plane or enclosure context supports it |

---

## 5. Edge cases

- **No zones / no gated rooms on a floor**: legend still renders (truthful global vocabulary); no tint rects, no chips, cards unchanged.
- **Empty enclosure**: interior view shows the shell overlay + the single "Add Room inside" slot card; breadcrumb `🏠 0 rooms inside` is allowed (enclosure exists, is empty).
- **2+ bends never**: door edges and zone overlays may not introduce new edge geometry; any path that would bend twice falls back to the existing invariant behavior (reject/re-route), same as today.
- **Selection highlight in interior mode**: selected interior card keeps the yellow/red treatment; the shell and tint rects never participate in selection.
- **Zone with ghost rooms**: red ghost chips stay in `ZonesPanel`; tint rects only cover rooms that exist on the current plane.
- **Nested enclosure at depth 2**: same badge/drill-in; breadcrumb grows one segment; depth 3 attempts are refused at create time (ADR-0008 depth cap) with the existing inline error style.
- **Delete enclosure**: children cascade (ADR-0008 §6); the exterior map relayouts; a toast names the deleted child count.
- **Long enclosure names**: breadcrumb truncates at 28 chars with ellipsis + full name in `title`.

---

## 6. Spacing / typography quick sheet

- Toolbar paddings: 10px 14px; control group gap 4px inside, 8px between groups.
- Crumb bar: 7px 14px vertical, 6px item gap; active pill 2px 8px.
- Canvas card badges overflow uniformly: `-9/-10px` off the border, 7px horizontal padding, 9–10px type.
- Zone rect: 12px radius, dashed 1.5px; label chip radius 4px.
- No new fonts, no new radii, no new shadows beyond the existing selected-state shadow.

---

## 7. Out of scope (v1)

- Player-visible "You enter The Pizzeria…" wrap (T-019, deferred).
- Treemap/geometric sizing (rejected in ADR-0008).
- Re-layout of the exterior plane driven by enclosure membership.
