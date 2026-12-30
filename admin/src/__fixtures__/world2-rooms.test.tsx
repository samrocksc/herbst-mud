/* eslint-disable functional/no-let, functional/no-loop-statements */
/**
 * Permanent layout invariants against the live world-2 topology snapshot.
 * The full cardinal invariant: every cardinal exit pair, tree lane or
 * non-tree lane alike, lands at owner + k·offset (k ≥ 1) after the layout
 * pipeline resolves, on every floor.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { computeBfsLayout } from "../hooks/useNodeLayout";
import { DIRECTION_OFFSETS } from "../components/map/DirectionUtils";
import { ExitLines } from "../components/map/ExitLineRenderer";
import { GRID, NODE_GAP, NODE_H, NODE_W } from "../components/map/constants";
import type { Room } from "../components/map/types";
import { world2Rooms, world2PizzeriaInterior, world2ChefGuildInterior } from "./world2-rooms";

const zLevels = new Map(world2Rooms.map((room) => [room.id, room.posZ ?? 0]));
const roomsById = new Map(world2Rooms.map((room) => [room.id, room]));
const CARDINALS = new Set(["north", "south", "east", "west"]);

type Lane = { owner: number; dir: string; target: number };

/** Every cardinal exit lane whose owner and target sit on the given floor. */
function cardinalLanesOn(
  floor: number,
  positions: ReadonlyMap<number, { x: number; y: number }>,
): Lane[] {
  const lanes: Lane[] = [];
  for (const room of world2Rooms) {
    if ((room.posZ ?? 0) !== floor || !positions.has(room.id)) continue;
    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || !CARDINALS.has(dir)) continue;
      const target = roomsById.get(targetId);
      if (!target || (target.posZ ?? 0) !== floor || !positions.has(targetId)) continue;
      lanes.push({ owner: room.id, dir, target: targetId });
    }
  }
  return lanes;
}

describe("world-2 fixture layout invariants", () => {
  it("lands every cardinal exit pair at owner + k·offset after resolve, on every floor", () => {
    const violations: string[] = [];
    for (const floor of [-1, 0, 1]) {
      const { positions } = computeBfsLayout(world2Rooms, zLevels, floor);
      for (const lane of cardinalLanesOn(floor, positions)) {
        const owner = positions.get(lane.owner)!;
        const target = positions.get(lane.target)!;
        const off = DIRECTION_OFFSETS[lane.dir]!;
        const vertical = off.dy !== 0;
        const stepAbs = vertical ? Math.abs(off.dy) : Math.abs(off.dx);
        const sign = vertical ? (off.dy < 0 ? -1 : 1) : (off.dx < 0 ? -1 : 1);
        const perpOk = vertical ? target.x === owner.x : target.y === owner.y;
        const d = vertical ? (target.y - owner.y) * sign : (target.x - owner.x) * sign;
        const k = Math.round(d / stepAbs);
        if (!(perpOk && k >= 1 && d === k * stepAbs)) {
          violations.push(
            `floor ${floor}: ${lane.owner} -${lane.dir}-> ${lane.target}`
              + ` owner(${owner.x},${owner.y}) target(${target.x},${target.y}) k=${k}`,
          );
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps every placed room grid-aligned and clear of every other room's box", () => {
    const conflicts: string[] = [];
    for (const floor of [-1, 0, 1]) {
      const { positions } = computeBfsLayout(world2Rooms, zLevels, floor);
      const ids = Array.from(positions.keys());
      for (const id of ids) {
        const p = positions.get(id)!;
        if (p.x % GRID !== 0 || p.y % GRID !== 0) {
          conflicts.push(`floor ${floor}: room ${id} off-grid (${p.x},${p.y})`);
        }
      }
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = positions.get(ids[i]!)!;
          const b = positions.get(ids[j]!)!;
          if (
            NODE_W + NODE_GAP - Math.abs(a.x - b.x) > 0 &&
            NODE_H + NODE_GAP - Math.abs(a.y - b.y) > 0
          ) {
            conflicts.push(`floor ${floor}: rooms ${ids[i]} and ${ids[j]} boxes overlap`);
          }
        }
      }
    }
    expect(conflicts).toEqual([]);
  });

  it("renders every real edge with at most one bend (single-bend nonparent edges)", () => {
    const { positions } = computeBfsLayout(world2Rooms, zLevels, 1);
    const { container } = render(<ExitLines rooms={world2Rooms} nodePositions={positions} />);
    const ds = Array.from(container.querySelectorAll("path")).map((p) => p.getAttribute("d") ?? "");
    expect(ds.length).toBeGreaterThan(0);
    const overBent = ds.filter((d) => (d.match(/ L /g) ?? []).length > 2);
    expect(overBent).toEqual([]);
  });
});

/**
 * TASK-016: connecting two EXISTING rooms (POST /api/exits/connect) must
 * yield a cardinal lane — owner + k·offset with k = 1 — straight out of the
 * BFS, before any slot-advance or overlap-relax has anything to do.
 */
describe("connect rooms → cardinal lane", () => {
  it("lands a freshly connected room on the source's cardinal lane before any relax", () => {
    const hub: Room = {
      id: 1, name: "Hub", description: "", exits: {}, isRootRoom: true, isStartingRoom: true, posZ: 0,
    };
    const annex: Room = { id: 2, name: "Annex", description: "", exits: {}, posZ: 0 };
    // POST /api/exits/connect semantics: source 1 east → target 2, reciprocal.
    const connected: Room[] = [
      { ...hub, exits: { east: 2 } },
      { ...annex, exits: { west: 1 } },
    ];
    const zMap = new Map(connected.map((room) => [room.id, room.posZ ?? 0]));
    const { positions } = computeBfsLayout(connected, zMap, 0);
    const hubPos = positions.get(1)!;
    const annexPos = positions.get(2)!;
    // k === 1: the first slot on the lane, untouched by slot-advance/relax.
    expect(annexPos).toEqual({
      x: hubPos.x + DIRECTION_OFFSETS.east.dx,
      y: hubPos.y + DIRECTION_OFFSETS.east.dy,
    });
    // Reciprocal lane owner 2 west → target 1 also holds with k === 1.
    expect(hubPos).toEqual({
      x: annexPos.x + DIRECTION_OFFSETS.west.dx,
      y: annexPos.y + DIRECTION_OFFSETS.west.dy,
    });
  });

  it("completing the room 5 ⇄ 4 half-link on the fixture keeps Sewer Tunnel exactly one north slot", () => {
    // In the snapshot room 4 already exits north to room 5 but room 5 has no
    // way back — the dead-end half-link. The connect writes the reciprocal
    // 5.south = 4 (its east... source slot is a compatible no-op) and the
    // layout must keep 5 pinned at exactly 4 + one north step on the same
    // column, before any relax.
    const connected = world2Rooms.map((room) =>
      room.id === 5 ? { ...room, exits: { south: 4 } } : room,
    );
    const fixtureZ = new Map(connected.map((room) => [room.id, room.posZ ?? 0]));
    const { positions } = computeBfsLayout(connected, fixtureZ, 0);
    const t4 = positions.get(4)!;
    const t5 = positions.get(5)!;
    expect(t5).toEqual({ x: t4.x, y: t4.y + DIRECTION_OFFSETS.north.dy });
    expect((t4.y - t5.y) / Math.abs(DIRECTION_OFFSETS.north.dy)).toBe(1);
  });
});

/**
 * TASK-018 (ADR-0008): the drill-in interior sub-graphs run the exact same
 * pipeline (computeBfsLayout with a synthetic z-level map at level 0), so the
 * layout invariants must hold there too. Exits that cross the enclosure
 * boundary (a child's link back to its entry room) stay out of the interior
 * lane set — the entry is never placed inside the view (door-room
 * convention). The fixtures model the pizzeria pilot: 1418 owns 1419/1420/
 * 1421, and the Chef's Guild (1421, itself pink-visual enclosure material)
 * owns 1422 + annex at level 2.
 */
function interiorLanes(
  interiorRoomList: ReadonlyArray<Room>,
  positions: ReadonlyMap<number, { x: number; y: number }>,
): Lane[] {
  const byId = new Map(interiorRoomList.map((room) => [room.id, room]));
  const lanes: Lane[] = [];
  for (const room of interiorRoomList) {
    if (!positions.has(room.id)) continue;
    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || !CARDINALS.has(dir)) continue;
      if (!byId.has(targetId) || !positions.has(targetId)) continue;
      lanes.push({ owner: room.id, dir, target: targetId });
    }
  }
  return lanes;
}

const interiorFixtureViews: Array<[string, Room[]]> = [
  ["Denrique's Pizzeria (entry 1418)", world2PizzeriaInterior],
  ["The Pizza Chef's Guild (entry 1421)", world2ChefGuildInterior],
];

describe("world-2 enclosure fixtures — interior sub-graph layout invariants (TASK-018)", () => {
  it.each(interiorFixtureViews)("%s: cardinal lanes land at owner + k·offset", (_label, interiorRoomList) => {
    const zMap = new Map(interiorRoomList.map((room) => [room.id, 0]));
    const { positions } = computeBfsLayout(interiorRoomList, zMap, 0);
    const violations: string[] = [];
    for (const lane of interiorLanes(interiorRoomList, positions)) {
      const owner = positions.get(lane.owner)!;
      const target = positions.get(lane.target)!;
      const off = DIRECTION_OFFSETS[lane.dir]!;
      const vertical = off.dy !== 0;
      const stepAbs = vertical ? Math.abs(off.dy) : Math.abs(off.dx);
      const sign = vertical ? (off.dy < 0 ? -1 : 1) : (off.dx < 0 ? -1 : 1);
      const perpOk = vertical ? target.x === owner.x : target.y === owner.y;
      const d = vertical ? (target.y - owner.y) * sign : (target.x - owner.x) * sign;
      const k = Math.round(d / stepAbs);
      if (!(perpOk && k >= 1 && d === k * stepAbs)) {
        violations.push(`${_label}: ${lane.owner} -${lane.dir}-> ${lane.target} owner(${owner.x},${owner.y}) target(${target.x},${target.y}) k=${k}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it.each(interiorFixtureViews)("%s: every placed room is grid-aligned and box-free", (_label, interiorRoomList) => {
    const zMap = new Map(interiorRoomList.map((room) => [room.id, 0]));
    const { positions } = computeBfsLayout(interiorRoomList, zMap, 0);
    const ids = Array.from(positions.keys());
    expect(ids.length).toBe(interiorRoomList.length);
    const conflicts: string[] = [];
    for (const id of ids) {
      const p = positions.get(id)!;
      if (p.x % GRID !== 0 || p.y % GRID !== 0) conflicts.push(`room ${id} off-grid (${p.x},${p.y})`);
    }
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = positions.get(ids[i]!)!;
        const b = positions.get(ids[j]!)!;
        if (NODE_W + NODE_GAP - Math.abs(a.x - b.x) > 0 && NODE_H + NODE_GAP - Math.abs(a.y - b.y) > 0) {
          conflicts.push(`rooms ${ids[i]} and ${ids[j]} boxes overlap`);
        }
      }
    }
    expect(conflicts).toEqual([]);
  });

  it("keeps enclosure-boundary links out of the interior lane set (door-room convention)", () => {
    const zMap = new Map(world2PizzeriaInterior.map((room) => [room.id, 0]));
    const { positions } = computeBfsLayout(world2PizzeriaInterior, zMap, 0);
    // 1418 (the entry) is outside the interior view: it is never placed and
    // the kitchen's north link to it is neither enforced nor rendered inside.
    expect(positions.has(1418)).toBe(false);
    expect(interiorLanes(world2PizzeriaInterior, positions).map((l) => l.target)).not.toContain(1418);
  });
});
