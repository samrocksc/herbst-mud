// useZonePaint — zone-membership painting state + persistence (Z polish
// slice, path 1). Persists membership via the existing PUT /api/rooms/:id
// zoneIds path (Donatello validated); no new API surface. Idempotent by
// contract: toggling a room into the same zone twice must never leave
// duplicate zoneIds entries (QA DoD).

import { useCallback } from "react";
import { API_BASE, apiPut } from "../utils/apiFetch";

type PaintRoom = {
  readonly id: number;
  readonly zoneIds: ReadonlyArray<string>;
};

export function toggleZoneMembership(
  room: { readonly id: number; readonly zoneIds: ReadonlyArray<string> },
  zoneId: string,
): readonly string[] {
  const has = room.zoneIds.includes(zoneId);
  const next = has
    ? room.zoneIds.filter((z) => z !== zoneId)
    : [...room.zoneIds, zoneId];
  // Dedupe defensively: order-preserving, single-instance per zone id —
  // re-paint or toggle-off/on can't grow the list.
  const list: string[] = [];
  for (const z of next) {
    if (!list.includes(z)) list.push(z);
  }
  return list;
}

export function useZonePaint() {
  const mutate = useCallback(
    async (room: PaintRoom, zoneId: string): Promise<readonly string[]> => {
      const zoneIds = toggleZoneMembership(room, zoneId);
      // Server contract: PUT /api/rooms/:id expects `zoneIds` (camelCase,
      // room_crud.go json tag) — snake_case is silently ignored.
      const res = await apiPut<{ zoneIds?: readonly string[] }>(
        `${API_BASE}/api/rooms/${room.id}`,
        { zoneIds: [...zoneIds] },
      );
      return res?.zoneIds ?? zoneIds;
    },
    [],
  );
  return { paintZone: mutate };
}
