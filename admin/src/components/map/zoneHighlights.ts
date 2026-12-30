// zoneHighlights — canvas wiring helper (Z merge). Given the ?zone/hl search
// and the rooms, produce (a) per-node dim flags and (b) legend paint state.
// Pure so map.index stays functional-lite and the logic stays testable —
// see useZoneHighlight for the contract; this file adapts Room to it.

import type { Room } from "./types";

export type HighlightableRoom = {
  readonly id: number;
  readonly zoneIds?: ReadonlyArray<string>;
};

/** Room ids of the highlighted zone; Set for O(1) node styling. */
export function highlightedRoomIds(
  roomIds: ReadonlyArray<number> | undefined,
): Set<number> {
  return new Set<number>(roomIds ?? []);
}

/** Dim predicate for canvas nodes: in hl mode, non-members dim. */
export function roomIsDimmed(
  room: HighlightableRoom,
  zoneId: string | null,
  active: boolean,
): boolean {
  if (!active || zoneId == null) return false;
  return !(room.zoneIds ?? []).includes(zoneId);
}

/** Bridge for the paint tool: Room → paint-room shape. */
export function roomToPaintRoom(room: Room): {
  id: number;
  zoneIds: ReadonlyArray<string>;
} {
  return { id: room.id, zoneIds: room.zoneIds ?? [] };
}
