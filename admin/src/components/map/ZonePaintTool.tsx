// ZonePaintTool — zone-membership painting UI for the map builder (Z polish
// slice, path 1). Pick a zone, then click room cards to toggle membership.
// Persistence: useZonePaint via the existing PUT /api/rooms/:id path
// (`zoneIds` JSON field in room_crud.go — no new API surface).
//
// Integration (existing files — merge patch list for Don's TS sweep):
//   - MapSidebar mounts <ZonePaintTool controller={useZonePaintController()} />
//   - useMapState forwards canvas room clicks to controller.handleRoom(roomId)

import { useState } from "react";
import type { ReactNode } from "react";
import { useZones } from "../../hooks/useZones";
import { toggleZoneMembership, useZonePaint } from "../../hooks/useZonePaint";

type PaintRoom = {
  readonly id: number;
  readonly zoneIds: ReadonlyArray<string>;
};

export type ZonePaintController = Readonly<{
  activeZoneId: string | null;
  setActiveZoneId: (zoneId: string | null) => void;
  handleRoom: (room: PaintRoom) => void;
  zones: ReadonlyArray<{ id: string; name: string; color?: string }>;
}>;

export function useZonePaintController(): ZonePaintController {
  const { zones } = useZones();
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const { paintZone } = useZonePaint();
  return {
    activeZoneId,
    setActiveZoneId,
    zones,
    handleRoom: (room) => {
      if (activeZoneId) void paintZone(room, activeZoneId);
    },
  };
}

export function ZonePaintTool({
  controller,
}: {
  controller: ZonePaintController;
}): ReactNode {
  const { zones, activeZoneId, setActiveZoneId } = controller;
  return (
    <section className="mt-2 border-t border-border pt-2" data-testid="zone-paint-tool">
      <p className="m-0 mb-2 text-xs font-medium text-text-muted">
        Paint zone membership:
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`rounded-full border px-2 py-0.5 text-xs ${
            activeZoneId === null
              ? "border-primary text-primary"
              : "border-border text-text-muted"
          }`}
          onClick={() => setActiveZoneId(null)}
          data-testid="zone-paint-off"
        >
          ✕ off
        </button>
        {zones.map((zone) => (
          <button
            key={zone.id}
            type="button"
            className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${
              activeZoneId === zone.id
                ? "border-primary text-primary"
                : "border-border text-text-muted"
            }`}
            onClick={() => setActiveZoneId(zone.id)}
            data-testid={`zone-paint-${zone.id}`}
            title="Pick, then click rooms to toggle membership"
          >
            {zone.color ? (
              <span
                aria-hidden
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: zone.color }}
              />
            ) : null}
            {zone.name}
          </button>
        ))}
      </div>
      {activeZoneId ? (
        <p className="m-0 mt-2 text-xs text-text-muted" data-testid="zone-paint-hint">
          Clicking room cards now toggles membership in{" "}
          <span className="font-medium">{activeZoneId}</span>
        </p>
      ) : null}
    </section>
  );
}

export { toggleZoneMembership };
