// /zones/:id/edit — edit form. Full page, no modal; fields hydrate from the
// zones query (docs/design/zones-page-ui.md). Breadcrumb: World › Zones › name.

import { createFileRoute } from "@tanstack/react-router";
import { PageContainer } from "../../components/PageContainer";
import { ZoneForm } from "./-ZoneForm";
import { useZones } from "../../hooks/useZones";

export const Route = createFileRoute("/_auth/zones/$zoneId/edit")({
  component: ZoneEdit,
});

export function ZoneEdit() {
  const { zoneId } = Route.useParams();
  const { zones, isLoading } = useZones();
  const zone = zones.find((z) => z.id === zoneId);

  return (
    <PageContainer size="narrow">
      <nav className="mb-4 text-sm text-text-muted" aria-label="Breadcrumb">
        Zones › <span className="font-medium text-text">{zone?.name ?? zoneId}</span>
      </nav>
      <h1 className="mb-4 text-lg font-bold sm:text-xl">Edit zone</h1>
      {isLoading ? (
        <p className="text-sm text-text-muted">Loading zone…</p>
      ) : !zone ? (
        <p className="text-sm text-text-muted" data-testid="zone-not-found">
          Zone "{zoneId}" not found in this world.
        </p>
      ) : (
        <ZoneForm zone={zone} title={`Edit ${zone.name}`} />
      )}
    </PageContainer>
  );
}
