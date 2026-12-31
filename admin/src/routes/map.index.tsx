/* eslint-disable react-hooks/exhaustive-deps */

import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import { useSearch } from "@tanstack/react-router";
import { useMapState } from "../hooks/useMapState";
import { useWorlds } from "../hooks/useWorlds";
import { useWorldStore } from "../contexts/WorldStoreContext";
import { useZones } from "../hooks/useZones";
import { useZoneHighlight, useZoneMembers } from "../hooks/useZoneHighlight";
import { useIsDesktopViewport } from "../hooks/useIsDesktopViewport";
import {
  useZonePaintController,
} from "../components/map/ZonePaintTool";
import { roomToPaintRoom } from "../components/map/zoneHighlights";
import { MapSidebar } from "../components/map/MapSidebar";
import { MapToolbar } from "../components/map/MapToolbar";
import { MapBreadcrumb } from "../components/map/MapBreadcrumb";
import { ReactFlowCanvas } from "../components/map/ReactFlowCanvas";
import { resolveNodeClickAction } from "../components/map/nodeClickDispatch";
import { RoomDetailPanel } from "../components/map/RoomDetailPanel";
import { ConnectRoomsModal } from "../components/map/ConnectRoomsModal";
import { NewRoomModal } from "../components/map/NewRoomModal";
import { DeleteConfirmation } from "../components/DeleteConfirmation";
import type { Room } from "../components/map/types";

export const Route = createFileRoute("/map/")({
  component: MapBuilder,
});

function MapBuilder() {
  const state = useMapState();
  const { currentWorld } = useWorldStore();
  const { data: worlds } = useWorlds();
  const worldLabel = worlds?.find((w) => String(w.id) === String(currentWorld))?.name || "World";
  const search = useSearch({ strict: false }) as { zone?: string; hl?: string };
  const { zones } = useZones();
  const paint = useZonePaintController();
  // TASK-029: the lg breakpoint drives the node-tap dispatch — below it the
  // detail panel is hidden, so a room tap opens the routed editor directly.
  const isDesktop = useIsDesktopViewport();

  // Z slice: ?zone=<id>&hl=1 dims non-member rooms. Members come from the
  // zone DETAIL endpoint (list payload carries room_count, not room_ids).
  const highlight = useZoneHighlight(search, zones);
  const members = useZoneMembers(highlight.active ? highlight.zoneId : null);
  const dimRoomIds = useMemo(() => {
    if (!highlight.active) return null;
    if (members.size === 0) return null; // not loaded / no members: no-op
    const canvasRoomIds = state.canvasNodes.map((n) => n.id).filter(
      (id) => id.startsWith("room-") || /^-?\d+$/.test(id),
    );
    const onCanvas = canvasRoomIds.some((id) => {
      const numeric = Number(String(id).replace(/^room-/, ""));
      return Number.isFinite(numeric) && members.has(numeric);
    });
    if (!onCanvas) return null;
    const numericIds = canvasRoomIds.map((id) =>
      Number(String(id).replace(/^room-/, "")),
    );
    return new Set(numericIds.filter((id) => !members.has(id)));
  }, [highlight.active, members, state.canvasNodes]);

  useEffect(() => {
    if (!localStorage.getItem("token")) state.navigate({ to: "/login" });
  }, [state.navigate]);

  // TASK-020: "Edit Room" is a navigation, not an in-panel form swap. The URL
  // carries the room id (/map/rooms/:id/edit); the current floor rides along
  // so Save/Cancel can restore the origin floor + selection.
  const navigateToEditRoom = useCallback((room: Room) => {
    state.navigate({
      to: "/map/rooms/$roomId/edit",
      params: { roomId: String(room.id) },
      search: state.currentZLevel !== 0 ? { floor: state.currentZLevel } : {},
    });
  }, [state.navigate, state.currentZLevel]);

  // TASK-018: breadcrumb jumps. -1 returns to the floor view; any other
  // index drills into that level of the enclosure stack.
  const handleBreadcrumbJump = useCallback((index: number) => {
    if (index < 0) {
      state.exitToFloor();
      return;
    }
    const room = state.drillStack[index];
    if (room) state.enterEnclosure(room);
  }, [state.exitToFloor, state.enterEnclosure, state.drillStack]);

  // TASK-018: re-running fitView on view switches gives the drill-in its
  // "zoom to interior" affordance; back-to-floor re-fits the outside plane.
  const viewKey = state.isInteriorView
    ? `enclosure-${state.currentEnclosureId ?? 0}`
    : `floor-${state.currentZLevel}`;

  if (state.roomsLoading) return <div className="p-8 text-text">Loading map...</div>;

  return (
    <div className="flex h-[100dvh] bg-surface">
      {state.sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-40 lg:hidden"
          onClick={() => state.setSidebarOpen(false)}
        />
      )}
      <div className={`shrink-0 lg:relative ${state.sidebarOpen ? "fixed inset-y-0 left-0 z-40 w-[220px]" : "hidden"} lg:block lg:inset-auto lg:z-auto lg:w-auto`}>
        <MapSidebar
          rooms={state.rooms}
          npcs={state.npcs}
          zLevels={state.zLevels}
          currentZLevel={state.currentZLevel}
          selectedRoom={state.selectedRoom}
          setCurrentZLevel={state.handleSetZLevel}
          setSelectedRoom={state.handleSelectRoom}
          paintController={paint}
        />
      </div>

      {/* Header stack: toolbar in flow (de-absolute'd for TASK-018), then the
          breadcrumb strip, then the view-aware canvas. */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <MapToolbar
          currentZLevel={state.currentZLevel}
          zLevels={Array.from(new Set(Array.from(state.zLevels.values()))).sort((a, b) => a - b)}
          zoom={state.zoom}
          onZoom={state.handleZoom}
          onResetView={state.handleResetView}
          onCleanupOrphanExits={state.handleRequestCleanupOrphanExits}
          onConnectRooms={state.requestConnectRooms}
          onNewRoom={state.requestNewBlankRoom}
          onGoToFloor={state.handleSetZLevel}
          onAddFloor={state.handleAddFloor}
          onDeleteFloor={state.requestDeleteFloor}
          floorControlsDisabled={state.isInteriorView}
        />

        <MapBreadcrumb
          worldLabel={worldLabel}
          currentZLevel={state.currentZLevel}
          drillStack={state.drillStack}
          onExitToIndex={handleBreadcrumbJump}
        />

        {/* React Flow Canvas - outside plane or the drilled interior */}
        <div className="flex-1 min-h-0 relative">
          <ReactFlowCanvas
            key={viewKey}
            nodes={state.canvasNodes}
            edges={state.canvasEdges}
            onNodeClick={(roomId) => {
              const r = state.rooms.find((x) => x.id === roomId);
              if (!r) return;
              // TASK-029: breakpoint-aware tap dispatch. Paint mode still
              // toggles zone membership (+ selection for feedback) on either
              // viewport; ≥lg keeps select→detail-panel→Edit Room, while <lg
              // jumps straight to the routed editor with the current floor
              // riding along in the search (navigateToEditRoom).
              resolveNodeClickAction({
                room: r,
                paintActive: Boolean(paint.activeZoneId),
                isDesktop,
                onPaint: (room) => paint.handleRoom(roomToPaintRoom(room)),
                onSelect: state.handleSelectRoom,
                onEdit: navigateToEditRoom,
              });
            }}
            onNodesChange={state.handleNodesChange}
            onNodeDragStop={state.handleNodeDragStop}
            dimRoomIds={dimRoomIds}
          />
        </div>
      </div>

      {state.selectedRoom && (
        <div className="w-[300px] h-full bg-surface-muted border-l border-border flex-col hidden lg:flex">
          <RoomDetailPanel
            selectedRoom={state.selectedRoom}
            rooms={state.rooms}
            zLevels={state.zLevels}
            onSelectRoom={state.handleSelectRoom}
            onEditRoom={navigateToEditRoom}
            onEnterEnclosure={state.enterEnclosure}
            insideEnclosure={state.enclosureRoom}
            onRequestDeleteRoom={state.requestDeleteRoom}
            deleteRoomModalOpen={state.deleteRoomModalOpen}
            onConfirmDeleteRoom={state.confirmDeleteRoom}
            onCancelDeleteRoom={state.cancelDeleteRoom}
            isDeletingRoom={state.isDeletingRoom}
            onRequestAddRoom={state.requestAddRoom}
            addRoomModal={state.addRoomModal}
            onConfirmAddRoom={state.confirmAddRoom}
            onCancelAddRoom={state.cancelAddRoom}
            isAddingRoom={state.isAddingRoom}
          />
        </div>
      )}

      {state.toast && (
        <div className="fixed bottom-4 right-4 bg-danger text-white px-4 py-2 rounded shadow-lg z-50">
          {state.toast}
        </div>
      )}
      <DeleteConfirmation
        open={state.cleanupConfirmOpen}
        title="Cleanup Orphan Exits"
        message="This will scan all rooms for exits pointing to deleted rooms and remove them. This action cannot be undone. Continue?"
        onConfirm={state.handleConfirmCleanupOrphanExits}
        onCancel={state.handleCancelCleanupOrphanExits}
      />
      <DeleteConfirmation
        open={state.deleteFloorModalOpen}
        title="Delete Floor"
        message={`This will delete all rooms on floor ${state.currentZLevel}. This cannot be undone.`}
        onConfirm={state.confirmDeleteFloor}
        onCancel={state.cancelDeleteFloor}
      />
      <ConnectRoomsModal
        isOpen={state.connectModalOpen}
        onClose={state.cancelConnectRooms}
        rooms={state.connectRooms}
        scopeLabel={state.connectScopeLabel}
        selectedRoomId={state.selectedRoom?.id}
        connecting={state.isConnectingRooms}
        onConnect={state.confirmConnectRooms}
      />
      {/* Hoisted blank-room modal (TASK-012): the toolbar "+" menu opens it
          without a pre-selected parent room. TASK-018: inside an enclosure
          drill-in it creates into that enclosure. */}
      <NewRoomModal
        open={state.newRoomModalOpen}
        parentRoom={null}
        direction={null}
        insideEnclosure={state.enclosureRoom}
        onConfirm={state.confirmNewBlankRoom}
        onCancel={state.cancelNewBlankRoom}
        isLoading={state.isAddingRoom}
      />
    </div>
  );
}
