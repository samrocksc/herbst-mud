// /zones — zone list per docs/design/zones-page-ui.md.
// Card grid: name, slug, restriction badges, room count, actions (Edit,
// View on map). Zone management lives here; the map builder keeps only a
// read-only legend. Deep-link contract: /map?zone=<id>&hl=1 (query-param
// deterministic for QA, no session fallback).

import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useZones } from "../../hooks/useZones";
import { PageContainer } from "../../components/PageContainer";
import type { Zone } from "../../hooks/useZones";

export const Route = createFileRoute("/_auth/zones")({
  component: ZonesIndex,
});

export function ZonesIndex() {
  const { zones, isLoading } = useZones();

  return (
    <PageContainer>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-lg font-bold sm:text-xl">Zones</h1>
        <Link
          to="/zones/new"
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white"
          data-testid="zones-new"
        >
          + New zone
        </Link>
      </header>

      {isLoading ? (
        <p className="text-sm text-text-muted">Loading zones…</p>
      ) : zones.length === 0 ? (
        <p className="text-sm text-text-muted" data-testid="zones-empty">
          No zones yet. Create your first zone.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {zones.map((zone) => (
            <ZoneCard key={zone.id} zone={zone} />
          ))}
        </div>
      )}
      {/* BUG-008: /zones is the parent of /$zoneId/edit (+ /zones/new) in the
          generated route tree; without an Outlet, child edit/new pages never
          mounted and Edit clicks looked dead. Child routes render here. */}
      <Outlet />
    </PageContainer>
  );
}

function ZoneCard({ zone }: { zone: Zone }) {
  const roomCount = zone.room_ids?.length ?? 0;
  return (
    <article
      className="rounded-lg border border-border bg-surface p-4"
      data-testid="zone-card"
    >
      <div className="mb-2 flex items-center gap-2">
        {zone.color ? (
          <span
            aria-hidden
            className="inline-block h-3 w-3 rounded-full border border-border"
            style={{ backgroundColor: zone.color }}
            data-testid="zone-swatch"
          />
        ) : null}
        <h2 className="m-0 truncate text-base font-semibold">{zone.name}</h2>
      </div>
      <p className="mb-2 text-xs text-text-muted">{zone.id}</p>
      <div className="mb-2 flex flex-wrap gap-2 text-xs">
        {zone.combat_policy && zone.combat_policy !== "free" ? (
          <span className="rounded-full border border-border px-2 py-0.5">
            🚫 {zone.combat_policy}
          </span>
        ) : null}
        {zone.required_faction != null ? (
          <span className="rounded-full border border-border px-2 py-0.5">
            🔒 faction {zone.required_faction}
          </span>
        ) : null}
        {zone.min_level > 0 ? (
          <span className="rounded-full border border-border px-2 py-0.5">
            level ≥ {zone.min_level}
          </span>
        ) : null}
      </div>
      <p className="mb-3 text-xs text-text-muted">
        {roomCount} room{roomCount === 1 ? "" : "s"}
      </p>
      <div className="flex gap-2">
        <Link
          to="/zones/$zoneId/edit"
          params={{ zoneId: zone.id }}
          className="rounded-lg border border-border px-3 py-1.5 text-sm"
        >
          Edit
        </Link>
        <a
          href={`/map?zone=${zone.id}&hl=1`}
          className="rounded-lg border border-border px-3 py-1.5 text-sm"
        >
          🗺 View on map
        </a>
      </div>
    </article>
  );
}
