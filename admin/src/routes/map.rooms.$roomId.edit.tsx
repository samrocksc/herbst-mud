/* eslint-disable functional/prefer-immutable-types -- page-level editor state */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { MapEditPage } from "../components/map/MapEditPage";
import type { MapReturnSearch } from "../components/map/MapEditPage";

export const Route = createFileRoute("/map/rooms/$roomId/edit")({
  validateSearch: (search: Record<string, unknown>): { floor?: number } => {
    if (search.floor == null) return {};
    const floor = Number(search.floor);
    return Number.isFinite(floor) ? { floor } : {};
  },
  component: MapEditRoute,
});

// TASK-020: Edit Room is a routed page, not an in-panel form. The interaction
// contract is "the URL always carries the room id" (/map/rooms/$roomId/edit),
// so a fresh tab deep-links straight to the editor for that room; the current
// map floor rides along in the search for state restoration on return.
function MapEditRoute() {
  const { roomId } = Route.useParams();
  const { floor } = Route.useSearch();
  const navigate = useNavigate();

  const handleNavigateBack = useCallback(
    (search: MapReturnSearch) => {
      navigate({ to: "/map", search: { ...search } });
    },
    [navigate],
  );

  return (
    <MapEditPage
      roomIdRaw={roomId}
      returnFloor={floor}
      onNavigateBack={handleNavigateBack}
    />
  );
}
