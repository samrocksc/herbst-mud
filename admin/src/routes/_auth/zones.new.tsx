// /zones/new — create form. Full page, no modal (docs/design/zones-page-ui.md).

import { createFileRoute } from "@tanstack/react-router";
import { PageContainer } from "../../components/PageContainer";
import { ZoneForm } from "./-ZoneForm";

export const Route = createFileRoute("/_auth/zones/new")({
  component: ZoneNew,
});

export function ZoneNew() {
  return (
    <PageContainer size="narrow">
      <h1 className="mb-4 text-lg font-bold sm:text-xl">New zone</h1>
      <ZoneForm title="Create zone" />
    </PageContainer>
  );
}
