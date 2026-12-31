/**
 * ReactFlowCanvas — room selection wiring regression (TASK-019).
 *
 * Browser-verified defect: with the Map Builder on controlled React Flow
 * nodes, clicking a room card stopped selecting it — the React Flow
 * `.selected` wrapper class never appeared and the RoomDetailPanel
 * (including its "Edit Room" button) never rendered.
 *
 * These tests pin the map.index.tsx selection contract end to end:
 *
 *   card click → data.onSelect (RoomNode) and RF-level onNodeClick (roomId)
 *   → selection state → RoomDetailPanel renders → "Edit Room" fires onEditRoom
 *
 * and that a node flagged `selected` renders with React Flow's `.selected`
 * wrapper class — the controlled-selection passthrough useMapState builds.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { server } from "../../test/mocks/server";
import type { Node } from "@xyflow/react";
import { ReactFlowCanvas } from "./ReactFlowCanvas";
import { RoomDetailPanel } from "./RoomDetailPanel";
import type { Room } from "./types";

// React Flow measures nodes with ResizeObserver, which jsdom does not provide.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const spawn: Room = {
  id: 1,
  name: "Spawn Hall",
  description: "The hall every character wakes up in.",
  isStartingRoom: false,
  isRootRoom: true,
  exits: { east: 2 },
  posZ: 0,
  atmosphere: "air",
  version: 1,
};

const corridor: Room = {
  id: 2,
  name: "East Corridor",
  description: "A straight corridor east of the spawn hall.",
  isStartingRoom: false,
  isRootRoom: false,
  exits: { west: 1 },
  posZ: 0,
  atmosphere: "air",
  version: 1,
};

const rooms: Room[] = [spawn, corridor];

function flowNode(room: Room, selected: boolean, onSelect: (room: Room) => void): Node {
  // Same node/data shape useMapState.reactFlowNodes builds for the map route.
  return {
    id: `room-${room.id}`,
    position: { x: room.id * 200, y: 0 },
    type: "room",
    selected,
    data: {
      room,
      roomNpcs: [],
      roomItems: [],
      rooms,
      onSelect,
      onAddExit: () => {},
    },
  };
}

// Mirrors the selection wiring in map.index.tsx: card click (via RoomNode's
// data.onSelect and the RF-level onNodeClick → roomId lookup) → selectedRoom
// state → RoomDetailPanel under the route's `selectedRoom` gate. Edit Room is
// a navigation to the routed edit page (TASK-020), not an in-panel form swap.
function SelectionHarness({ onEditRoom }: { onEditRoom: (room: Room) => void }) {
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const handleSelectRoom = (room: Room | null) => {
    setSelectedRoom(room);
  };
  return (
    <div className="flex" style={{ width: 1200, height: 700 }}>
      <div style={{ width: 800, height: 700 }}>
        <ReactFlowCanvas
          nodes={rooms.map((room) => flowNode(room, selectedRoom?.id === room.id, handleSelectRoom))}
          edges={[]}
          onNodesChange={() => {}}
          onNodeClick={(roomId) => {
            const found = rooms.find((r) => r.id === roomId);
            if (found) handleSelectRoom(found);
          }}
        />
      </div>
      {selectedRoom && (
        <RoomDetailPanel
          selectedRoom={selectedRoom}
          rooms={rooms}
          zLevels={new Map(rooms.map((r): [number, number] => [r.id, r.posZ ?? 0]))}
          onSelectRoom={handleSelectRoom}
          onEditRoom={onEditRoom}
          onRequestAddRoom={() => {}}
        />
      )}
    </div>
  );
}

const renderHarness = () => {
  const onEditRoom = vi.fn();
  const utils = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SelectionHarness onEditRoom={onEditRoom} />
    </QueryClientProvider>,
  );
  return { ...utils, onEditRoom };
};

// RTL's getByRole excludes React Flow node cards in jsdom: RF v12 keeps
// unmeasured nodes at `visibility: hidden` (the ResizeObserver stub never
// fires), so they fail the accessibility filter. Target the card div directly
// via its data-room-id; the click still bubbles to React Flow's wrapper.
function clickRoomCard(roomId: number) {
  const card = document.querySelector<HTMLElement>(`.room-node[data-room-id="${roomId}"]`);
  expect(card).not.toBeNull();
  fireEvent.click(card!);
}

describe("ReactFlowCanvas — card click → selection → detail panel (TASK-019 regression)", () => {
  beforeEach(() => {
    server.use(
      http.get("/api/rooms/:id/equipment", () => HttpResponse.json([])),
      http.get("/api/npc-instances", () => HttpResponse.json([])),
      http.get("/api/item-instances", () => HttpResponse.json([])),
    );
  });

  it("renders no detail panel before a card is clicked", () => {
    renderHarness();
    expect(screen.queryByRole("button", { name: /Edit Room/ })).toBeNull();
    expect(screen.queryByText(spawn.description)).toBeNull();
  });

  it("clicking a room card selects it and renders the panel with its Edit Room button", () => {
    const { onEditRoom } = renderHarness();
    clickRoomCard(spawn.id);
    expect(screen.getByRole("button", { name: /Edit Room/ })).toBeInTheDocument();
    expect(screen.getByText(spawn.description)).toBeInTheDocument();
    expect(onEditRoom).not.toHaveBeenCalled();
  });

  it("Edit Room invokes the room editor handler with the selected room", () => {
    const { onEditRoom } = renderHarness();
    clickRoomCard(spawn.id);
    fireEvent.click(screen.getByRole("button", { name: /Edit Room/ }));
    expect(onEditRoom).toHaveBeenCalledTimes(1);
    expect(onEditRoom).toHaveBeenCalledWith(spawn);
  });

  it("marks the clicked room's React Flow node with the selected class", () => {
    const { container } = renderHarness();
    clickRoomCard(corridor.id);
    const selectedNodes = container.querySelectorAll(".react-flow__node.selected");
    expect(selectedNodes).toHaveLength(1);
    expect(selectedNodes[0].getAttribute("data-id")).toBe(`room-${corridor.id}`);
  });
});

describe("ReactFlowCanvas — node click handlers pass the clicked room through", () => {
  it("a single card click drives both the data.onSelect and RF onNodeClick paths", () => {
    const onSelect = vi.fn();
    const onNodeClick = vi.fn();
    render(
      <div style={{ width: 800, height: 600 }}>
        <ReactFlowCanvas
          nodes={rooms.map((room) => flowNode(room, false, onSelect))}
          edges={[]}
          onNodesChange={() => {}}
          onNodeClick={onNodeClick}
        />
      </div>,
    );
    clickRoomCard(spawn.id);
    // RoomNode's own click handler (keyboard selection shares it)…
    expect(onSelect).toHaveBeenCalledWith(spawn);
    // …and the RF-level normalized click, mapped to a roomId like map.index does.
    expect(onNodeClick).toHaveBeenCalledWith(spawn.id);
  });
});


describe("ReactFlowCanvas — MiniMap breakpoint (#465)", () => {
  const renderCanvas = () =>
    render(
      <div style={{ width: 800, height: 600 }}>
        <ReactFlowCanvas nodes={[]} edges={[]} onNodesChange={() => {}} />
      </div>,
    );

  it("exposes the minimap on desktop (>= lg)", () => {
    vi.stubGlobal("matchMedia", vi.fn().mockImplementation((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
    renderCanvas();
    expect(document.querySelector(".react-flow__minimap")).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it("hides the minimap on mobile (< lg)", () => {
    vi.stubGlobal("matchMedia", vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
    renderCanvas();
    expect(document.querySelector(".react-flow__minimap")).toBeNull();
    vi.unstubAllGlobals();
  });
});
