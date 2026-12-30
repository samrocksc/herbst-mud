// ZoneLegend — read-only legend replacing the legacy ZonesPanel accordion in
// the map builder sidebar (approved design: docs/design/zones-page-ui.md).
// Swatch + name + room count per zone; click = highlight via the query-param
// deep-link contract /map?zone=<id>&hl=1 (identical state to the /zones
// entry path — QA determinism). Paint mode mounts the ZonePaintTool.
// Zone CRUD lives on /zones; the sidebar never edits here.

import { useNavigate, useSearch } from "@tanstack/react-router";
import { useZones } from "../../hooks/useZones";
import type { Zone } from "../../hooks/useZones";
import type { ZonePaintController } from "./ZonePaintTool";
import { ZonePaintTool, useZonePaintController } from "./ZonePaintTool";

/** List payload shape carries room_count; detail carries room_ids. */
type LegendZone = Zone & { room_count?: number };

type ZoneLegendProps = Readonly<{
  /** Paint mode is opt-in per mount (tests render without it). */
  withPaintTool?: boolean;
  /**
   * Optional shared controller: when provided, canvas room clicks bridge to
   * the paint tool through map.index (one controller, one source of truth).
   */
  controller?: ZonePaintController;
}>;

export function ZoneLegend({ withPaintTool = false, controller }: ZoneLegendProps) {
  const { zones, isLoading } = useZones() as { zones: LegendZone[]; isLoading?: boolean };
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const ownController = useZonePaintController();
  const paint = controller ?? ownController;

  return (
    <section
      className="p-3 border-b border-border"
      data-zone-legend
      data-testid="zone-legend"
    >
      <div className="mb-2 flex items-center justify-between">
        <h4 className="m-0 text-xs font-semibold uppercase tracking-wide text-text-muted">
          Zones
        </h4>
        <a
          href="/zones"
          className="text-xs text-primary no-underline"
          data-testid="zone-manage-link"
        >
          Manage
        </a>
      </div>

      {isLoading ? (
        <p className="m-0 text-xs text-text-muted">Loading…</p>
      ) : zones.length === 0 ? (
        <p className="m-0 text-xs text-text-muted" data-testid="zone-legend-empty">
          No zones yet.{" "}
          <a href="/zones/new" className="text-primary no-underline">
            Create one
          </a>
          .
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          {zones.map((zone) => {
            const count = zone.room_count ?? zone.room_ids?.length ?? 0;
            return (
              <button
                key={zone.id}
                type="button"
                className="flex items-center gap-2 rounded px-1 py-1 text-left text-xs text-text-muted hover:bg-surface hover:text-text transition-colors"
                data-testid={`zone-legend-${zone.id}`}
                title="Highlight this zone on the map"
                onClick={() => {
                  void navigate({
                    to: "/map",
                    search: { ...search, zone: zone.id, hl: "1" },
                    replace: false,
                  });
                }}
              >
                <span
                  aria-hidden
                  className="inline-block h-3 w-3 flex-shrink-0 rounded-full border border-border"
                  style={zone.color ? { backgroundColor: zone.color } : undefined}
                  data-testid={`zone-legend-swatch-${zone.id}`}
                />
                <span className="min-w-0 flex-1 truncate">{zone.name}</span>
                <span className="flex-shrink-0 text-[10px] tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-1 flex items-center gap-2 text-[10px] text-text-muted" data-testid="zone-legend-restricted-example">
        <span className="inline-block h-3 w-3 rounded-full border border-border" style={{ backgroundColor: "#f97316" }} />
        Restricted exit (zone gate)
      </div>
      {withPaintTool ? <ZonePaintTool controller={paint} /> : null}
    </section>
  );
}
