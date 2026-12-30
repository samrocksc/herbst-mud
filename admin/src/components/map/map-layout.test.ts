/**
 * Unit tests for the BFS layout algorithm.
 *
 * After dropping posx/posy, room positions are derived from the exits graph
 * via `computeBfsLayout` in `useNodeLayout`. Each neighbor is placed at
 * `parent + stepOffset(dir)`, a direction-derived step from
 * DIRECTION_OFFSETS (one full NODE_W/NODE_H + NODE_GAP apart, snapped to
 * GRID). Room/room-stack revisits are no-ops (first visit wins), and
 * occupied slots advance one step further along the same parent axis.
 * Overlap relaxation is corridor-true: cardinal children advance along
 * their own parent-edge axis in whole slots (a blocked room is left in
 * place and its colliding sibling moves instead), ordinal children push
 * along the perpendicular diagonal, and a final revalidation pass
 * re-anchors any cardinal pair the relaxer left broken onto its canonical
 * corridor slot. Dragged positions are pinned grid-snapped across layout
 * passes; the floor ±1 anchor walk-up and the orphan grid below the layout
 * are preserved. Rooms the forward walk cannot reach join the lane grid
 * through a bidirectional walk, and a bounded fixpoint re-pins every
 * placed cardinal lane (tree and non-tree) onto the full parent + k·offset
 * invariant.
 */
import { describe, it, expect } from "vitest";
import { computeBfsLayout } from "../../hooks/useNodeLayout";
import { GRID, NODE_W, NODE_H, NODE_GAP } from "./constants";
import type { Room } from "./types";

const STEP_CARDINAL_X = NODE_W + NODE_GAP;
const STEP_CARDINAL_Y = NODE_H + NODE_GAP;
const STEP_ORDINAL = Math.round((NODE_W + NODE_GAP) / Math.SQRT2 / GRID) * GRID;

const makeRoom = (id: number, exits: Record<string, number> = {}, opts: Partial<Room> = {}): Room => ({
  id,
  name: `Room ${id}`,
  description: "",
  exits,
  isRootRoom: opts.isRootRoom,
  isStartingRoom: opts.isStartingRoom,
  posZ: opts.posZ ?? 0,
});

const flatZLevels = (rooms: Room[]) =>
  new Map(rooms.map((r) => [r.id, r.posZ ?? 0]));

describe("computeBfsLayout", () => {
  it("places a target directly north of the source for a `north` exit", () => {
    const src = makeRoom(1, { north: 2 }, { isRootRoom: true });
    const tgt = makeRoom(2, { south: 1 });
    const layout = computeBfsLayout([src, tgt], flatZLevels([src, tgt]), 0).positions;
    const p1 = layout.get(1)!;
    const p2 = layout.get(2)!;
    expect(p2.x).toBe(p1.x);
    expect(p1.y - p2.y).toBe(STEP_CARDINAL_Y);
  });

  it("places a target directly south of the source for a `south` exit", () => {
    const src = makeRoom(1, { south: 2 }, { isRootRoom: true });
    const tgt = makeRoom(2, { north: 1 });
    const layout = computeBfsLayout([src, tgt], flatZLevels([src, tgt]), 0).positions;
    const p1 = layout.get(1)!;
    const p2 = layout.get(2)!;
    expect(p2.x).toBe(p1.x);
    expect(p2.y - p1.y).toBe(STEP_CARDINAL_Y);
  });

  it("places a target directly east of the source for an `east` exit", () => {
    const src = makeRoom(1, { east: 2 }, { isRootRoom: true });
    const tgt = makeRoom(2, { west: 1 });
    const layout = computeBfsLayout([src, tgt], flatZLevels([src, tgt]), 0).positions;
    const p1 = layout.get(1)!;
    const p2 = layout.get(2)!;
    expect(p2.y).toBe(p1.y);
    expect(p2.x - p1.x).toBe(STEP_CARDINAL_X);
  });

  it("places a target directly west of the source for a `west` exit", () => {
    const src = makeRoom(1, { west: 2 }, { isRootRoom: true });
    const tgt = makeRoom(2, { east: 1 });
    const layout = computeBfsLayout([src, tgt], flatZLevels([src, tgt]), 0).positions;
    const p1 = layout.get(1)!;
    const p2 = layout.get(2)!;
    expect(p2.y).toBe(p1.y);
    expect(p1.x - p2.x).toBe(STEP_CARDINAL_X);
  });

  it("places a 45° NE target for a `northeast` exit", () => {
    const src = makeRoom(1, { northeast: 2 }, { isRootRoom: true });
    const tgt = makeRoom(2, { southwest: 1 });
    const layout = computeBfsLayout([src, tgt], flatZLevels([src, tgt]), 0).positions;
    const p1 = layout.get(1)!;
    const p2 = layout.get(2)!;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    expect(Math.abs(Math.abs(dx) - Math.abs(dy))).toBeLessThan(GRID);
    expect(dx).toBe(STEP_ORDINAL);
    expect(dy).toBe(-STEP_ORDINAL);
  });

  it("snaps every placed position to the grid", () => {
    const src = makeRoom(1, { east: 2, north: 3, south: 4 }, { isRootRoom: true });
    const layout = computeBfsLayout(
      [src, makeRoom(2), makeRoom(3), makeRoom(4)],
      flatZLevels([src, makeRoom(2), makeRoom(3), makeRoom(4)]),
      0,
    ).positions;
    layout.forEach((p) => {
      expect(p.x % GRID).toBe(0);
      expect(p.y % GRID).toBe(0);
    });
  });

  it("leaves a revisited room at its first-encountered position (cycles are no-ops)", () => {
    // Cycle: 1 -> 2 (east), 2 -> 3 (south), 3 -> 1 (west). The BFS places
    // 1 at the anchor, 2 east of 1, 3 south of 2. The 3 -> 1 revisit hits
    // the anchor and is skipped. Final layout: 1 at (anchor), 2 east,
    // 3 south of 2.
    const r1 = makeRoom(1, { east: 2 }, { isRootRoom: true });
    const r2 = makeRoom(2, { south: 3 });
    const r3 = makeRoom(3, { west: 1 });
    const layout = computeBfsLayout([r1, r2, r3], flatZLevels([r1, r2, r3]), 0).positions;
    const p1 = layout.get(1)!;
    const p2 = layout.get(2)!;
    const p3 = layout.get(3)!;
    expect(p2.x - p1.x).toBe(STEP_CARDINAL_X);
    expect(p3.y - p2.y).toBe(STEP_CARDINAL_Y);
    // Room 1 is the anchor and is never moved.
    expect(p1.x).toBe(400);
    expect(p1.y).toBe(300);
  });

  it("places orphan rooms (no exits, not reachable) in a 5-column grid below the main layout", () => {
    const r1 = makeRoom(1, {}, { isRootRoom: true });
    const r2 = makeRoom(2, {});
    const r3 = makeRoom(3, {});
    const r4 = makeRoom(4, {});
    const r5 = makeRoom(5, {});
    const r6 = makeRoom(6, {});
    const layout = computeBfsLayout([r1, r2, r3, r4, r5, r6], flatZLevels([r1, r2, r3, r4, r5, r6]), 0).positions;
    const anchorY = layout.get(1)!.y;
    for (let i = 2; i <= 6; i++) {
      expect(layout.get(i)!.y).toBeGreaterThan(anchorY);
    }
    expect(layout.get(6)!.y - layout.get(2)!.y).toBeGreaterThan(0);
    for (let i = 2; i <= 6; i++) {
      expect(layout.get(i)!.x % GRID).toBe(0);
      expect(layout.get(i)!.y % GRID).toBe(0);
    }
  });

  it("uses the root room as the anchor on floor 0", () => {
    const r1 = makeRoom(1, { east: 2 });
    const r2 = makeRoom(2, {}, { isRootRoom: true });
    const layout = computeBfsLayout([r1, r2], flatZLevels([r1, r2]), 0).positions;
    expect(layout.get(2)!.x).toBe(400);
    expect(layout.get(2)!.y).toBe(300);
  });

  it("walks up the chain to anchor floor +1 at the room reachable via the shortest up chain", () => {
    const r1 = makeRoom(1, { up: 2 }, { isRootRoom: true, posZ: 0 });
    const r2 = makeRoom(2, { up: 3 }, { posZ: 1 });
    const r3 = makeRoom(3, {}, { posZ: 2 });
    const rooms = [r1, r2, r3];
    const layout = computeBfsLayout(rooms, flatZLevels(rooms), 1).positions;
    expect(layout.get(2)!.x).toBe(400);
    expect(layout.get(2)!.y).toBe(300);
  });

  it("ignores `up` and `down` exits when placing rooms on the same floor", () => {
    const r1 = makeRoom(1, { up: 2 }, { isRootRoom: true, posZ: 0 });
    const r2 = makeRoom(2, {}, { posZ: 1 });
    const layout = computeBfsLayout([r1, r2], flatZLevels([r1, r2]), 0).positions;
    expect(layout.has(2)).toBe(false);
  });

  it("places target rooms with a non-overlapping buffer regardless of exit count", () => {
    // Each target's box ends strictly past the source's box on the relevant
    // axis, with the constant NODE_W/NODE_H + NODE_GAP step.
    const src = makeRoom(1, { east: 2, north: 3, south: 4, west: 5 }, { isRootRoom: true });
    const layout = computeBfsLayout(
      [src, makeRoom(2), makeRoom(3), makeRoom(4), makeRoom(5)],
      flatZLevels([src, makeRoom(2), makeRoom(3), makeRoom(4), makeRoom(5)]),
      0,
    ).positions;
    const p1 = layout.get(1)!;
    const p2 = layout.get(2)!;
    const p3 = layout.get(3)!;
    const p4 = layout.get(4)!;
    const p5 = layout.get(5)!;
    expect(p2.x - p1.x).toBe(STEP_CARDINAL_X);
    expect(p1.y - p3.y).toBe(STEP_CARDINAL_Y);
    expect(p4.y - p1.y).toBe(STEP_CARDINAL_Y);
    expect(p1.x - p5.x).toBe(STEP_CARDINAL_X);
  });

  it("advances a target to the next free slot along the implied axis when the slot is occupied", () => {
    // 1 --east--> 2; 2 --west--> 3. The implied slot for 3 is the anchor's
    // own slot, so placement slides one further step west along the same axis.
    const r1 = makeRoom(1, { east: 2 }, { isRootRoom: true });
    const r2 = makeRoom(2, { west: 3 });
    const r3 = makeRoom(3, {});
    const rooms = [r1, r2, r3];
    const layout = computeBfsLayout(rooms, flatZLevels(rooms), 0).positions;
    const p1 = layout.get(1)!;
    const p3 = layout.get(3)!;
    expect(p3.y).toBe(p1.y);
    expect(p3.x).toBe(p1.x - STEP_CARDINAL_X);
  });

  it("resolves converging-branch overlaps by pushing perpendicular to the parent edge", () => {
    // 1's north and northeast children claim the row band above the anchor;
    // the ordinal child is pushed along the diagonal perpendicular to its
    // northeast edge and stays strictly northeast of the anchor.
    const r1 = makeRoom(1, { north: 2, northeast: 3 }, { isRootRoom: true });
    const rooms = [r1, makeRoom(2), makeRoom(3)];
    const layout = computeBfsLayout(rooms, flatZLevels(rooms), 0).positions;
    expect(layout.get(1)).toEqual({ x: 400, y: 300 });
    expect(layout.get(2)).toEqual({ x: 400, y: 180 });
    expect(layout.get(3)).toEqual({ x: 560, y: 220 });
    const p1 = layout.get(1)!;
    const p3 = layout.get(3)!;
    expect(p3.x).toBeGreaterThan(p1.x);
    expect(p3.y).toBeLessThan(p1.y);
    // No pair's boxes overlap after relaxation.
    const ids = Array.from(layout.keys());
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = layout.get(ids[i])!;
        const b = layout.get(ids[j])!;
        expect(Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H).toBe(true);
      }
    }
  });

  it("pins dragged positions (grid-snapped) and lays their subtree out around them", () => {
    const r1 = makeRoom(1, { east: 2 }, { isRootRoom: true });
    const r2 = makeRoom(2, {});
    const r9 = makeRoom(9, { north: 10 });
    const r10 = makeRoom(10, {});
    const rooms = [r1, r2, r9, r10];
    const fixed = new Map([[9, { x: 905, y: 1005 }]]);
    const layout = computeBfsLayout(rooms, flatZLevels(rooms), 0, fixed).positions;
    // Off-grid drag coordinates snap onto the layout grid...
    expect(layout.get(9)).toEqual({ x: 900, y: 1000 });
    // ...and BFS places the pinned room's subtree around its pinned slot.
    expect(layout.get(10)).toEqual({ x: 900, y: 880 });
  });

  it("ignores pinned positions for rooms on another floor", () => {
    // A pin dragged on floor 1 must not reserve a slot on floor 0, where
    // the room never renders — otherwise BFS routes and relaxation push
    // floor-0 rooms away from empty canvas space.
    const r1 = makeRoom(1, {}, { isRootRoom: true, posZ: 0 });
    const r2 = makeRoom(2, {}, { posZ: 0 });
    const r3 = makeRoom(3, {}, { posZ: 1 });
    const rooms = [r1, r2, r3];
    const fixed = new Map([[3, { x: 400, y: 300 }]]);
    const layout = computeBfsLayout(rooms, flatZLevels(rooms), 0, fixed).positions;
    expect(layout.has(3)).toBe(false);
    // The anchor slot stays free of the foreign-floor pin.
    expect(layout.get(1)).toEqual({ x: 400, y: 300 });
    // Room 2 is a floor-0 orphan and keeps its grid slot below the anchor.
    const p2 = layout.get(2)!;
    expect(p2.y).toBeGreaterThan(300);
    expect(p2.x % GRID).toBe(0);
  });

  it("keeps every cardinal pair on a straight quantized corridor after relax", () => {
    // Gnarly fixture: a converging branch (an ordinal and a cardinal child
    // colliding above the anchor), an ordinal-placed parent whose own
    // cardinal children must survive the relax, and a revalidation case —
    // the corridor advance moves room 3, breaking room 6's pair until the
    // repair pass re-anchors it exactly one corridor slot east of room 3.
    const r1 = makeRoom(1, { north: 4, northeast: 2 }, { isRootRoom: true });
    const r2 = makeRoom(2, { north: 3, east: 5 });
    const r3 = makeRoom(3, { east: 6 });
    const r4 = makeRoom(4, {});
    const r5 = makeRoom(5, {});
    const r6 = makeRoom(6, {});
    const rooms = [r1, r2, r3, r4, r5, r6];
    const { positions, parentEdges } = computeBfsLayout(rooms, flatZLevels(rooms), 0);

    // Anchor and its direct cardinal child never moved.
    expect(positions.get(1)).toEqual({ x: 400, y: 300 });
    expect(positions.get(4)).toEqual({ x: 400, y: 180 });

    for (const [child, edge] of parentEdges) {
      if (!["north", "south", "east", "west"].includes(edge.dir)) continue;
      const p = positions.get(edge.parentId)!;
      const c = positions.get(child)!;
      const vertical = edge.dir === "north" || edge.dir === "south";
      const step = vertical ? STEP_CARDINAL_Y : STEP_CARDINAL_X;
      const sign = edge.dir === "north" || edge.dir === "west" ? -1 : 1;
      if (vertical) {
        expect(c.x).toBe(p.x); // straight corridor
        expect((c.y - p.y) * sign).toBeGreaterThan(0); // direction-true
        expect(((c.y - p.y) * sign) % step).toBe(0); // quantized, k ≥ 1
      } else {
        expect(c.y).toBe(p.y);
        expect((c.x - p.x) * sign).toBeGreaterThan(0);
        expect(((c.x - p.x) * sign) % step).toBe(0);
      }
    }

    // Revalidation repaired room 3 onto room 2's corridor after 2's
    // diagonal drift; the settle pass then advanced room 6 one further
    // east slot from room 3 (its re-anchored box met 6's). Either way the
    // pair stays a straight, quantized corridor.
    const p3 = positions.get(3)!;
    const p6 = positions.get(6)!;
    expect(parentEdges.get(6)).toEqual({ parentId: 3, dir: "east" });
    expect(p6.y).toBe(p3.y); // straight
    expect(p6.x).toBeGreaterThan(p3.x); // direction-true east
    expect((p6.x - p3.x) % STEP_CARDINAL_X).toBe(0); // quantized, k ≥ 1

    // No pair's boxes overlap after relax + repair.
    const ids = Array.from(positions.keys());
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = positions.get(ids[i])!;
        const b = positions.get(ids[j])!;
        expect(Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H).toBe(true);
      }
    }
  });

  it("places backward-reachable rooms (only their own exits point inward) lane-true", () => {
    // 1 --east--> 2 is forward BFS; room 3 is never discovered because only
    // its own exits point inward (3 --north--> 2). The bidirectional lane
    // walk settles 3 one step south of 2, so the 3-north->2 lane is a
    // straight, quantized corridor by construction.
    const r1 = makeRoom(1, { east: 2 }, { isRootRoom: true });
    const r2 = makeRoom(2, { east: 1 });
    const r3 = makeRoom(3, { north: 2 });
    const rooms = [r1, r2, r3];
    const layout = computeBfsLayout(rooms, flatZLevels(rooms), 0).positions;
    expect(layout.get(2)).toEqual({ x: 400 + STEP_CARDINAL_X, y: 300 });
    expect(layout.get(3)).toEqual({ x: 400 + STEP_CARDINAL_X, y: 300 + STEP_CARDINAL_Y });
  });

  it("advances a backward-reachable room past a blocked slot along its lane axis", () => {
    // Same shape as above, but a drag pin occupies the slot the 3-north->2
    // lane would claim first; the walk advances room 3 one further whole
    // south step (k=2) instead of disturbing the pin.
    const r1 = makeRoom(1, { east: 2 }, { isRootRoom: true });
    const r2 = makeRoom(2, {});
    const r3 = makeRoom(3, { north: 2 });
    const r4 = makeRoom(4);
    const rooms = [r1, r2, r3, r4];
    const fixed = new Map([[4, { x: 560, y: 420 }]]);
    const layout = computeBfsLayout(rooms, flatZLevels(rooms), 0, fixed).positions;
    expect(layout.get(4)).toEqual({ x: 560, y: 420 }); // pin respected
    expect(layout.get(3)).toEqual({ x: 560, y: 420 + STEP_CARDINAL_Y }); // k=2
  });
});
