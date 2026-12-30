/**
 * TASK-018 — enclosure card visuals (ADR-0008 + binding decisions):
 * the "N inside" badge drills in on click, every non-guild enclosure wears
 * Mikey's dark double-ring, and the Chef's Guild enclosure alone wears the
 * light-pink drill-in card (pink is an enclosure visual, never a gate
 * visual). Zone color accents reach interior cards too (T-018 scope 5).
 *
 * RoomNode is exercised through ReactFlowCanvas with the exact node/data
 * shape useMapState builds (same approach as the TASK-019 selection
 * harness): RTL role queries fail on jsdom-hidden React Flow nodes, so
 * cards and badges are targeted via stable attributes.
 */
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import type { Node } from "@xyflow/react";
import { ReactFlowCanvas } from "./ReactFlowCanvas";
import type { Room } from "./types";

// React Flow measures nodes with ResizeObserver, which jsdom does not provide.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const genericEnclosure: Room = {
  id: 201,
  name: "Junkyard Shed",
  description: "",
  isStartingRoom: false,
  isRootRoom: false,
  exits: {},
  posZ: 0,
};
const guild: Room = {
  id: 1421,
  name: "The Pizza Chef's Guild",
  description: "",
  isStartingRoom: false,
  isRootRoom: false,
  exits: {},
  posZ: 1,
};
const plain: Room = {
  id: 301,
  name: "Plain Room",
  description: "",
  isStartingRoom: false,
  isRootRoom: false,
  exits: {},
  posZ: 0,
};

function nodeFor(
  room: Room,
  extras: {
    childCount?: number
    isChefGuild?: boolean
    zoneColor?: string
    zoneLabel?: string
    onSelect: (room: Room) => void
    onDrillIn?: (room: Room) => void
  },
): Node {
  return {
    id: `room-${room.id}`,
    position: { x: room.id * 200, y: 0 },
    type: "room",
    selected: false,
    data: {
      room,
      roomNpcs: [],
      roomItems: [],
      rooms: [room],
      onSelect: extras.onSelect,
      ...(extras.onDrillIn ? { onDrillIn: extras.onDrillIn } : {}),
      ...(extras.childCount != null ? { childCount: extras.childCount } : {}),
      ...(extras.isChefGuild != null ? { isChefGuild: extras.isChefGuild } : {}),
      ...(extras.zoneColor != null ? { zoneColor: extras.zoneColor } : {}),
      ...(extras.zoneLabel != null ? { zoneLabel: extras.zoneLabel } : {}),
    },
  };
}

function cardQuery(roomId: number) {
  return document.querySelector<HTMLElement>(`.room-node[data-room-id="${roomId}"]`);
}

function badgeQuery(roomId: number) {
  return document.querySelector<HTMLElement>(`.room-node[data-room-id="${roomId}"] [data-testid="enclosure-badge"]`);
}

const renderEnclosure = (nodes: ReadonlyArray<Node>) =>
  render(
    <div style={{ width: 800, height: 600 }}>
      <ReactFlowCanvas nodes={nodes} edges={[]} onNodesChange={() => {}} />
    </div>,
  );

describe("RoomNode — enclosure visuals (TASK-018)", () => {
  it("renders an 'N inside' badge on an enclosure card and drills in on click without selecting", () => {
    const onSelect = vi.fn();
    const onDrillIn = vi.fn();
    renderEnclosure([nodeFor(genericEnclosure, { childCount: 3, onSelect, onDrillIn })]);
    const badge = badgeQuery(genericEnclosure.id);
    expect(badge).not.toBeNull();
    expect(badge?.textContent).toContain("3 inside");
    fireEvent.click(badge!);
    expect(onDrillIn).toHaveBeenCalledWith(genericEnclosure);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("badge keyboard Enter drills in too", () => {
    const onDrillIn = vi.fn();
    renderEnclosure([nodeFor(genericEnclosure, { childCount: 2, onSelect: vi.fn(), onDrillIn })]);
    fireEvent.keyDown(badgeQuery(genericEnclosure.id)!, { key: "Enter" });
    expect(onDrillIn).toHaveBeenCalledWith(genericEnclosure);
  });

  it("marks non-guild enclosures with the dark double-ring and keeps body click a selection", () => {
    const onSelect = vi.fn();
    const onDrillIn = vi.fn();
    renderEnclosure([nodeFor(genericEnclosure, { childCount: 2, isChefGuild: false, onSelect, onDrillIn })]);
    const card = cardQuery(genericEnclosure.id);
    expect(card?.getAttribute("data-enclosure")).toBe("true");
    expect(card?.getAttribute("data-chef-guild")).toBeNull();
    expect(card?.style.boxShadow).toContain("1e293b");
    // T-019 selection contract preserved on the card body.
    fireEvent.click(card!);
    expect(onSelect).toHaveBeenCalledWith(genericEnclosure);
    expect(onDrillIn).not.toHaveBeenCalled();
  });

  it("renders the pale-pink Chef's Guild enclosure card and its body click drills in", () => {
    const onSelect = vi.fn();
    const onDrillIn = vi.fn();
    renderEnclosure([nodeFor(guild, { childCount: 1, isChefGuild: true, onSelect, onDrillIn })]);
    const card = cardQuery(guild.id);
    expect(card?.getAttribute("data-chef-guild")).toBe("true");
    expect(card?.className).toContain("bg-pink-200");
    fireEvent.click(card!);
    expect(onDrillIn).toHaveBeenCalledWith(guild);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("keeps a plain room card free of badge, ring, and pink", () => {
    const onSelect = vi.fn();
    renderEnclosure([nodeFor(plain, { onSelect })]);
    const card = cardQuery(plain.id);
    expect(badgeQuery(plain.id)).toBeNull();
    expect(card?.getAttribute("data-enclosure")).toBeNull();
    expect(card?.getAttribute("data-chef-guild")).toBeNull();
    expect(card?.style.boxShadow).toBe("");
    fireEvent.click(card!);
    expect(onSelect).toHaveBeenCalledWith(plain);
  });

  it("applies the zone color accent to cards and skips it on the pink enclosure card", () => {
    renderEnclosure([
      nodeFor(guild, { childCount: 1, isChefGuild: true, zoneColor: "#d97706", zoneLabel: "Denriques Pizzeria", onSelect: vi.fn() }),
      nodeFor(plain, { zoneColor: "#0ea5e9", zoneLabel: "The Freezer", onSelect: vi.fn() }),
    ]);
    expect(document.querySelector('[data-room-id="301"] [data-testid="zone-color-accent"]')).not.toBeNull();
    expect(document.querySelector('[data-room-id="1421"] [data-testid="zone-color-accent"]')).toBeNull();
  });
});
