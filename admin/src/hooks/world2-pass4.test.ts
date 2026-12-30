// @vitest-environment node
/**
 * Permanent world-2 (Ooze Surfers) invariant for the full cardinal rule
 * (TASK-011 Pass 4). After the complete pipeline — BFS placement, overlap
 * relax, tree-pair repair, bidirectional lane walk, orphan grid fallback
 * and the all-lane enforce fixpoint — every cardinal exit lane between two
 * placed rooms of a floor must sit at owner + k·DIRECTION_OFFSETS[dir]
 * (k ≥ 1) on the owner's perpendicular line, tree lane or not, and no two
 * room boxes may overlap. Runs over the real 53-room topology across
 * floors -1, 0 and 1.
 */
import { describe, it, expect } from "vitest";
import { computeBfsLayout } from "./useNodeLayout";
import type { Position } from "./useNodeLayout";
import { world2Rooms } from "../__fixtures__/world2-rooms";
import { DIRECTION_OFFSETS } from "../components/map/DirectionUtils";
import { GRID, NODE_W, NODE_H, NODE_GAP } from "../components/map/constants";

const zLevels = new Map(world2Rooms.map((r) => [r.id, r.posZ ?? 0]));
const CARDINALS = new Set(["north", "south", "east", "west"]);
const STEP_X = NODE_W + NODE_GAP;
const STEP_Y = NODE_H + NODE_GAP;

type Lane = Readonly<{ owner: number; dir: string; target: number }>;

/** Every cardinal exit lane whose owner and target were both placed. */
function cardinalLanes(positions: ReadonlyMap<number, Position>): Lane[] {
  const lanes: Lane[] = [];
  for (const room of world2Rooms) {
    if (!positions.has(room.id)) continue;
    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || !CARDINALS.has(dir) || !positions.has(targetId)) continue;
      lanes.push({ owner: room.id, dir, target: targetId });
    }
  }
  return lanes;
}

/** Null when the lane is straight + quantized (k ≥ 1), else a report string. */
function laneProblem(
  lane: Lane,
  floor: number,
  positions: ReadonlyMap<number, Position>,
): string | null {
  const off = DIRECTION_OFFSETS[lane.dir]!;
  const vertical = off.dy !== 0;
  const stepAbs = vertical ? Math.abs(off.dy) : Math.abs(off.dx);
  const sign = vertical ? (off.dy < 0 ? -1 : 1) : (off.dx < 0 ? -1 : 1);
  const p = positions.get(lane.owner)!;
  const c = positions.get(lane.target)!;
  const perpOk = vertical ? c.x === p.x : c.y === p.y;
  const d = vertical ? (c.y - p.y) * sign : (c.x - p.x) * sign;
  const k = Math.round(d / stepAbs);
  const straight = perpOk && k >= 1 && d === k * stepAbs;
  return straight
    ? null
    : `floor ${floor}: ${lane.owner} -${lane.dir}-> ${lane.target}`
      + ` owner(${p.x},${p.y}) child(${c.x},${c.y}) k=${k} perpOk=${perpOk}`;
}

const layoutFloor = (floor: number) => computeBfsLayout(world2Rooms, zLevels, floor);

describe("world2 (Ooze Surfers) full cardinal invariant", () => {
  it("keeps every cardinal lane on every floor straight, quantized and direction-true", () => {
    const broken: string[] = [];
    let laneCount = 0;
    for (const floor of [-1, 0, 1]) {
      const { positions } = layoutFloor(floor);
      const lanes = cardinalLanes(positions);
      laneCount += lanes.length;
      for (const lane of lanes) {
        const problem = laneProblem(lane, floor, positions);
        if (problem) broken.push(problem);
      }
    }
    // Mutual lanes count once per exit direction: 91 on floor 1, 6 on
    // floor 0 (snapshot locked so the invariant's scope stays explicit).
    expect(laneCount).toBe(97);
    expect(broken).toEqual([]);
  });

  it("keeps every floor free of overlapping room boxes (gap-separated)", () => {
    const clashes: string[] = [];
    for (const floor of [-1, 0, 1]) {
      const { positions } = layoutFloor(floor);
      const ids = Array.from(positions.keys());
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = positions.get(ids[i]!)!;
          const b = positions.get(ids[j]!)!;
          const separated =
            Math.abs(a.x - b.x) >= NODE_W + NODE_GAP ||
            Math.abs(a.y - b.y) >= NODE_H + NODE_GAP;
          if (!separated) clashes.push(`floor ${floor}: ${ids[i]}~${ids[j]}`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it("snaps every placed position to the layout grid", () => {
    const offGrid: string[] = [];
    for (const floor of [-1, 0, 1]) {
      const { positions } = layoutFloor(floor);
      positions.forEach((p, id) => {
        // Compare with === (not toBe/Object.is): `%` on a negative grid
        // multiple yields -0, which Object.is treats as unequal to +0.
        if (p.x % GRID !== 0 || p.y % GRID !== 0) {
          offGrid.push(`floor ${floor}: room ${id} at (${p.x},${p.y})`);
        }
      });
    }
    expect(offGrid).toEqual([]);
  });

  it("anchors the street row 79-90-91-92 collinear at whole east steps", () => {
    const { positions } = layoutFloor(1);
    const p79 = positions.get(79)!;
    const p90 = positions.get(90)!;
    const p91 = positions.get(91)!;
    const p92 = positions.get(92)!;
    expect(p90.y).toBe(p79.y);
    expect(p91.y).toBe(p79.y);
    expect(p92.y).toBe(p79.y);
    expect(p90.x - p79.x).toBe(STEP_X);
    expect(p91.x - p90.x).toBe(STEP_X);
    expect(p92.x - p91.x).toBe(STEP_X);
  });

  it("keeps the scrap-heap non-tree lane 83 -> 84 straight at k=1 (and the reverse)", () => {
    const { positions } = layoutFloor(1);
    const p83 = positions.get(83)!;
    const p84 = positions.get(84)!;
    // 83 -east-> 84 (non-tree)
    expect(p84.y).toBe(p83.y);
    expect(p84.x - p83.x).toBe(STEP_X);
    // 84 -west-> 83 (non-tree reverse)
    expect(p83.y).toBe(p84.y);
    expect(p83.x).toBe(p84.x - STEP_X);
  });

  it("pins the pizzeria block 1418-1422 on a straight south spine with an east hook", () => {
    const { positions } = layoutFloor(1);
    const p1418 = positions.get(1418)!;
    const p1419 = positions.get(1419)!;
    const p1420 = positions.get(1420)!;
    const p1421 = positions.get(1421)!;
    const p1422 = positions.get(1422)!;
    expect(p1419.x).toBe(p1418.x);
    expect(p1419.y - p1418.y).toBe(STEP_Y);
    expect(p1420.x).toBe(p1418.x);
    expect(p1420.y - p1419.y).toBe(STEP_Y);
    expect(p1421.x).toBe(p1418.x);
    expect(p1421.y - p1420.y).toBe(STEP_Y);
    // 1421 -east-> 1422 hook
    expect(p1422.y).toBe(p1421.y);
    expect(p1422.x - p1421.x).toBe(STEP_X);
  });
});
