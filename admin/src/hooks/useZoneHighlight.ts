// useZoneHighlight — the ?zone=<id>&hl=1 dimming contract (Z polish slice).
// Pure selection logic + a hook wrapper; integration into map.index.tsx is
// a 3-line merge item (Don's sweep lane): read Route.useSearch() and pass
// highlightZoneId down to the canvas.

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Zone } from "./useZones";
import { apiGet } from "../utils/apiFetch";

const ZONE_URL = (id: string) =>
  "/api/zones/" + encodeURIComponent(id);

export type ZoneHighlightSearch = Readonly<{
  zone?: string;
  hl?: string;
}>;

export type HighlightedRoom = Readonly<{
  id: number;
  zoneIds: ReadonlyArray<string>;
}>;

export type ZoneHighlight = Readonly<{
  /** Zone id being highlighted, or null when hl mode is off. */
  zoneId: string | null;
  /** True when highlight mode is active (?hl=1 present). */
  active: boolean;
  /** Zone record for legend/panel display, if the zone exists. */
  zone: Zone | null;
  /** Member room ids of the highlighted zone. */
  memberRoomIds: ReadonlySet<number>;
  /** Dim decision for one room: highlighted members are False (lit). */
  isDimmed: (room: HighlightedRoom) => boolean;
}>;

export function computeZoneHighlight<Z extends Zone>(
  search: ZoneHighlightSearch | undefined,
  zones: ReadonlyArray<Z>,
): ZoneHighlight {
  // TanStack Router JSON-encodes search values: hl may arrive as "1" or
  // "%221%22" (literal quotes) depending on encode/decode round-trip.
  // Accept both spellings; anything else is not highlight mode.
  const hlRaw = search?.hl;
  const hlOn =
    hlRaw === "1" || hlRaw === "'1'" || hlRaw === '"1"' || (hlRaw as unknown) === 1;
  const zoneId =
    hlOn && search != null && !!search.zone ? (search.zone ?? null) : null;
  const zone = zoneId ? (zones.find((z) => z.id === zoneId) ?? null) : null;
  // Unknown zone id → no-op: highlight mode requires an existing zone, so a
  // stale or mistyped deep-link can't blank the whole canvas.
  const active = zone != null && zoneId != null;
  const memberRoomIds = new Set<number>(zone?.room_ids ?? []);
  return {
    zoneId,
    active,
    zone,
    memberRoomIds,
    isDimmed: (room) => {
    if (!active || zoneId == null) return false;
    return !room.zoneIds.includes(zoneId);
  },
  };
}

/** React wrapper — memoizes over zones and the search object identity. */
export function useZoneHighlight(
  search: ZoneHighlightSearch | undefined,
  zones: ReadonlyArray<Zone>,
): ZoneHighlight {
  const zone = useMemo(
    () => (search?.zone ? (zones.find((z) => z.id === search.zone) ?? null) : null),
    [search?.zone, zones],
  );
  const activeBool =
    search?.hl != null && search.zone != null && zone != null;
  const zoneId = activeBool ? (search.zone ?? null) : null;
  return useMemo(
    () => computeZoneHighlight({ zone: zoneId ?? undefined, hl: activeBool ? "1" : undefined }, zones),
    [zoneId, activeBool, zones],
  );
}

/**
 * Member room ids for one zone — fetches the DETAIL endpoint, because the
 * zones LIST payload carries room_count but not room_ids (API contract,
 * verified live 2026-12-06). Active only when a highlight zone is set.
 */
export function useZoneMembers(zoneId: string | null): ReadonlySet<number> {
  const membersQuery = useQuery<number[]>({
    queryKey: ["zone-members", zoneId],
    queryFn: () => apiGet<{ room_ids?: number[] }>(ZONE_URL(zoneId ?? "")).then((z) => z.room_ids ?? []),
    enabled: !!zoneId,
    staleTime: 30_000,
  });
  return useMemo(() => new Set(membersQuery.data ?? []), [membersQuery.data]);
}

