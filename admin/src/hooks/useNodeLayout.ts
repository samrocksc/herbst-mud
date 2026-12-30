/* eslint-disable functional/immutable-data, functional/no-let, functional/no-loop-statements */
import { useMemo } from "react";
import { DIRECTION_OFFSETS } from "../components/map/DirectionUtils";
import { GRID, NODE_H, ORPHAN_COLS, NODE_W, NODE_GAP } from "../components/map/constants";
import {
  resolveOverlaps,
  repairCardinalPairs,
  type ParentEdge,
} from "../components/map/ExitLineRenderer";
import type { Room } from "../components/map/types";

export type Position = Readonly<{ x: number; y: number }>;

const ANCHOR_X = 400;
const ANCHOR_Y = 300;

const CARDINAL_DIRS = new Set(["north", "south", "east", "west"]);

function roundToGrid(n: number): number {
  return Math.round(n / GRID) * GRID;
}

/** Snap a canvas position onto the layout grid (multiple of GRID). */
export function snapToGrid(p: Position): Position {
  return { x: roundToGrid(p.x), y: roundToGrid(p.y) };
}

function findFloorAnchor(
  rooms: ReadonlyMap<number, Room>,
  zLevels: ReadonlyMap<number, number>,
  currentZLevel: number,
): Room | undefined {
  const onFloor = Array.from(rooms.values()).filter(
    (r) => (zLevels.get(r.id) ?? 0) === currentZLevel,
  );
  if (onFloor.length === 0) return undefined;

  if (currentZLevel === 0) {
    const root = onFloor.find((r) => r.isRootRoom);
    if (root) return root;
    const start = onFloor.find((r) => r.isStartingRoom);
    if (start) return start;
    return onFloor[0];
  }

  const startId = Array.from(rooms.values()).find((r: Room) => r.isRootRoom)?.id;
  if (startId == null) return onFloor[0];

  const targetDir = currentZLevel > 0 ? "up" : "down";
  const visited = new Set<number>();
  const queue: Array<{ id: number; depth: number }> = [{ id: startId, depth: 0 }];
  visited.add(startId);

  while (queue.length > 0) {
    const { id, depth } = queue.shift()!;
    const room = rooms.get(id);
    if (!room) continue;
    if ((zLevels.get(id) ?? 0) === currentZLevel) return room;

    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || visited.has(targetId)) continue;
      visited.add(targetId);
      queue.push({ id: targetId, depth: depth + 1 });
      if (dir === targetDir && (zLevels.get(targetId) ?? 0) === currentZLevel) {
        return rooms.get(targetId);
      }
    }
  }
  return onFloor[0];
}

function isCardinalOrOrdinal(dir: string): boolean {
  return dir in DIRECTION_OFFSETS && dir !== "up" && dir !== "down";
}

/**
 * Placement step from `parent + step`, derived from DIRECTION_OFFSETS:
 * cardinals adopt the shared per-axis gaps verbatim (already grid-aligned
 * and one full node apart); ordinals use a square-grid diagonal sized so
 * the child box clears the parent — a grid-snapped literal offset
 * (112×84) would collapse onto the parent's row/column and overlap.
 */
function stepOffset(dir: string): { dx: number; dy: number } {
  const off = DIRECTION_OFFSETS[dir] ?? { dx: 0, dy: 0 };
  if (CARDINAL_DIRS.has(dir)) return { dx: off.dx, dy: off.dy };
  const m = roundToGrid((NODE_W + NODE_GAP) / Math.SQRT2);
  return { dx: Math.sign(off.dx) * m, dy: Math.sign(off.dy) * m };
}

type CardinalLane = Readonly<{ owner: number; dir: string; target: number }>;

/** Box-free slot: no placed room's box (plus min gap) reaches the point. */
function isBoxFreeSlot(
  x: number,
  y: number,
  self: number,
  positions: ReadonlyMap<number, Position>,
  minGap = NODE_GAP,
): boolean {
  for (const [id, p] of positions) {
    if (id === self) continue;
    if (NODE_W + minGap - Math.abs(x - p.x) > 0 && NODE_H + minGap - Math.abs(y - p.y) > 0) {
      return false;
    }
  }
  return true;
}

/**
 * Straight-quantized lane check: the target sits at owner + k·step along
 * the exit axis (k ≥ 1) on the owner's perpendicular line.
 */
function laneCheck(
  dir: string,
  owner: Position,
  target: Position,
): { straight: boolean; k: number } {
  const off = DIRECTION_OFFSETS[dir];
  if (!off) return { straight: true, k: 1 };
  const vertical = off.dy !== 0;
  const stepAbs = vertical ? Math.abs(off.dy) : Math.abs(off.dx);
  const sign = vertical ? (off.dy < 0 ? -1 : 1) : (off.dx < 0 ? -1 : 1);
  const perpOk = vertical ? target.x === owner.x : target.y === owner.y;
  const d = vertical ? (target.y - owner.y) * sign : (target.x - owner.x) * sign;
  const k = Math.round(d / stepAbs);
  return { straight: perpOk && k >= 1 && d === k * stepAbs, k };
}

/** Every cardinal exit lane whose owner and target are both placed. */
function collectCardinalLanes(
  roomsById: ReadonlyMap<number, Room>,
  positions: ReadonlyMap<number, Position>,
): CardinalLane[] {
  const lanes: CardinalLane[] = [];
  for (const room of roomsById.values()) {
    if (!positions.has(room.id)) continue;
    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || !CARDINAL_DIRS.has(dir)) continue;
      if (roomsById.has(targetId) && positions.has(targetId)) {
        lanes.push({ owner: room.id, dir, target: targetId });
      }
    }
  }
  return lanes;
}

/**
 * Bidirectional lane walk for rooms the forward BFS could not reach.
 * Forward BFS only follows exits outward, so a room whose exits all point
 * BACK toward settled rooms (the junkyard block's `north` lanes into the
 * street row) is never discovered, lands on the orphan grid, and breaks
 * every lane it owns. This walks both directions of every lane touching a
 * placed room: exiting lanes place the unplaced target ahead, incoming
 * lanes place the unplaced owner behind, each at reference ± a whole
 * DIRECTION_OFFSETS step, advancing along the same axis while the slot is
 * box-conflicted. First visit wins, so lanes stay direction-true (k ≥ 1)
 * by construction and the walk terminates.
 */
function placeUnreachableRooms(
  roomsById: ReadonlyMap<number, Room>,
  zLevels: ReadonlyMap<number, number>,
  currentZLevel: number,
  positions: ReadonlyMap<number, Position>,
): Map<number, Position> {
  const result = new Map<number, Position>(
    Array.from(positions, ([id, p]) => [id, { x: p.x, y: p.y }]),
  );
  if (result.size === 0) return result;

  const onFloor = new Set<number>();
  for (const room of roomsById.values()) {
    if ((zLevels.get(room.id) ?? 0) === currentZLevel) onFloor.add(room.id);
  }

  // Incoming lanes per target: owner exits `dir` toward the target.
  const incoming = new Map<number, Array<{ owner: number; dir: string }>>();
  for (const room of roomsById.values()) {
    if (!onFloor.has(room.id)) continue;
    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || !isCardinalOrOrdinal(dir)) continue;
      if (!onFloor.has(targetId) || !roomsById.has(targetId)) continue;
      const list = incoming.get(targetId) ?? [];
      list.push({ owner: room.id, dir });
      incoming.set(targetId, list);
    }
  }

  const queue: Array<{ id: number; pos: Position }> = Array.from(result, ([id, p]) => ({ id, pos: p }));

  /** Place `id` one whole step from `from`, advancing while box-conflicted. */
  const settle = (id: number, from: Position, step: { dx: number; dy: number }): void => {
    let x = roundToGrid(from.x + step.dx);
    let y = roundToGrid(from.y + step.dy);
    for (let attempt = 0; attempt < 100; attempt++) {
      if (isBoxFreeSlot(x, y, id, result)) break;
      x = roundToGrid(x + step.dx);
      y = roundToGrid(y + step.dy);
    }
    const settledPos: Position = { x, y };
    result.set(id, settledPos);
    queue.push({ id, pos: settledPos });
  };

  const walk = (id: number, pos: Position): void => {
    const room = roomsById.get(id);
    if (!room) return;
    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || !isCardinalOrOrdinal(dir)) continue;
      if (!onFloor.has(targetId) || result.has(targetId)) continue;
      settle(targetId, pos, stepOffset(dir));
    }
    for (const lane of incoming.get(id) ?? []) {
      if (result.has(lane.owner)) continue;
      const step = stepOffset(lane.dir);
      settle(lane.owner, pos, { dx: -step.dx, dy: -step.dy });
    }
  };

  while (queue.length > 0) {
    const next = queue.shift()!;
    walk(next.id, next.pos);
  }
  return result;
}

/**
 * Bounded fixpoint enforcing the full cardinal invariant across every
 * placed lane, tree and non-tree alike: target = owner + k·offset (k ≥ 1)
 * on the owner's perpendicular line. The lane OWNER is the stable end (its
 * axis never moves): the free end is re-pinned onto the pinned end's lane
 * line at the pair's nearest whole-slot offset, with the BFS child taking
 * the reference role when it is the target. Only the siblings
 * box-conflicting a re-pin slot are raised (pushed perpendicular to the
 * lane until box-free, never the lane's owner or target). A lane whose
 * both ends are authoritative (a tree child or the floor anchor) is left
 * for the invariant tests to report.
 */
function enforceCardinalLanes(
  positions: ReadonlyMap<number, Position>,
  lanes: readonly CardinalLane[],
  parentEdges: ReadonlyMap<number, ParentEdge>,
  anchorId: number,
): Map<number, Position> {
  const result = new Map<number, Position>(
    Array.from(positions, ([id, p]) => [id, { x: p.x, y: p.y }]),
  );

  /** Push a box-conflicting sibling perpendicular to the lane until free. */
  const lift = (siblingId: number, vertical: boolean, refPerp: number): void => {
    const from = result.get(siblingId);
    if (!from) return;
    const delta = vertical ? from.x - refPerp : from.y - refPerp;
    const toward = delta > 0 ? 1 : delta < 0 ? -1 : 1;
    for (const lean of [toward, -toward]) {
      for (let step = 1; step <= 100; step++) {
        const x = vertical ? from.x + lean * GRID * step : from.x;
        const y = vertical ? from.y : from.y + lean * GRID * step;
        if (isBoxFreeSlot(x, y, siblingId, result)) {
          result.set(siblingId, { x, y });
          return;
        }
      }
    }
  };

  for (let round = 0; round < 50; round++) {
    const broken: CardinalLane[] = [];
    for (const lane of lanes) {
      const owner = result.get(lane.owner);
      const target = result.get(lane.target);
      if (owner && target && !laneCheck(lane.dir, owner, target).straight) {
        broken.push(lane);
      }
    }
    if (broken.length === 0) return result;

    const pinned = (id: number): boolean => id === anchorId || parentEdges.has(id);

    for (const lane of broken) {
      const owner = result.get(lane.owner);
      const target = result.get(lane.target);
      if (!owner || !target) continue;
      const off = DIRECTION_OFFSETS[lane.dir];
      if (!off) continue;
      const vertical = off.dy !== 0;
      const stepAbs = vertical ? Math.abs(off.dy) : Math.abs(off.dx);
      const sign = vertical ? (off.dy < 0 ? -1 : 1) : (off.dx < 0 ? -1 : 1);
      const ownerPinned = pinned(lane.owner);
      const targetPinned = pinned(lane.target);
      // Both ends carry their own BFS axis: re-pinning either would break
      // its tree lane, a data-level contradiction for the tests to report.
      if (ownerPinned && targetPinned) continue;

      const axial = vertical ? target.y - owner.y : target.x - owner.x;
      const k = Math.max(1, Math.round((sign * axial) / stepAbs));
      // The pinned end is the reference; the free end re-pins onto its
      // lane line, mirrored behind the target when the target is pinned.
      const moverIsOwner = targetPinned;
      const ref = moverIsOwner ? target : owner;
      const moverId = moverIsOwner ? lane.owner : lane.target;
      const dirSign = moverIsOwner ? -1 : 1;
      const moverSlot: Position = vertical
        ? { x: ref.x, y: ref.y + dirSign * sign * k * stepAbs }
        : { x: ref.x + dirSign * sign * k * stepAbs, y: ref.y };

      const refPerp = vertical ? ref.x : ref.y;
      for (const [id, p] of result) {
        if (id === lane.owner || id === lane.target) continue;
        if (
          NODE_W + NODE_GAP - Math.abs(p.x - moverSlot.x) > 0 &&
          NODE_H + NODE_GAP - Math.abs(p.y - moverSlot.y) > 0
        ) {
          lift(id, vertical, refPerp);
        }
      }
      if (!isBoxFreeSlot(moverSlot.x, moverSlot.y, moverId, result)) continue;
      result.set(moverId, moverSlot);
    }
  }
  return result;
}

/**
 * Pure BFS layout. The first encountered position is the final position —
 * revisits are no-ops. The anchor's position is sacred, and dragged room
 * pins (`fixedPositions`) are seeded before BFS so their subtrees re-anchor
 * around them. Neighbors land at parent + a DIRECTION_OFFSETS-derived step;
 * when the implied slot is taken by another room, the target advances one
 * full step further along the same direction axis until a free slot
 * appears. Leftover box overlaps are relaxed corridor-true: cardinal
 * children advance along their own parent-edge axis in whole slots, a
 * blocked room stays put while its colliding sibling moves, ordinals keep
 * the perpendicular diagonal, and a final revalidation re-anchors any
 * cardinal pair left broken. Rooms the forward walk could not reach join the
 * lane grid through the bidirectional walk, true stragglers fall back to the
 * orphan grid, and a bounded fixpoint re-pins every placed cardinal lane
 * (tree and non-tree) onto the full parent + k·offset invariant. All
 * positions snap to GRID.
 */
export function computeBfsLayout(
  rooms: ReadonlyArray<Room>,
  zLevels: ReadonlyMap<number, number>,
  currentZLevel: number,
  fixedPositions?: ReadonlyMap<number, Position>,
): { positions: Map<number, Position>; parentEdges: ReadonlyMap<number, ParentEdge> } {
  const roomsById = new Map(rooms.map((r) => [r.id, r]));
  const anchor = findFloorAnchor(roomsById, zLevels, currentZLevel);
  const positions = new Map<number, Position>();
  const parentEdges = new Map<number, ParentEdge>();

  if (!anchor) return { positions, parentEdges };

  const anchorPos: Position = { x: roundToGrid(ANCHOR_X), y: roundToGrid(ANCHOR_Y) };
  positions.set(anchor.id, anchorPos);
  const queue: Array<{ id: number; pos: Position }> = [{ id: anchor.id, pos: anchorPos }];

  // Dragged positions are pinned: seeded before BFS placements so revisits
  // skip them, slot-advance routes around them, and resolveOverlaps never
  // moves them (they are inserted before BFS children and carry no parent
  // edge). This is what keeps a drag alive across layout passes.
  if (fixedPositions) {
    for (const [id, p] of fixedPositions) {
      // Pins from other floors are invisible here: seeding one would place
      // the room in this floor's map, reserving a phantom slot on canvas
      // where nothing renders.
      if ((zLevels.get(id) ?? 0) !== currentZLevel) continue;
      if (id === anchor.id || positions.has(id)) continue;
      const snapped = snapToGrid(p);
      positions.set(id, snapped);
      queue.push({ id, pos: snapped });
    }
  }

  const slotKey = (p: Position) => `${p.x},${p.y}`;
  const occupied = new Set(Array.from(positions.values(), slotKey));

  while (queue.length > 0) {
    const { id, pos } = queue.shift()!;
    const room = roomsById.get(id);
    if (!room) continue;

    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (!targetId || !isCardinalOrOrdinal(dir)) continue;
      const target = roomsById.get(targetId);
      if (!target) continue;
      if ((zLevels.get(targetId) ?? 0) !== currentZLevel) continue;
      // First-encountered position is final. Revisits are no-ops so the
      // anchor and other cycle nodes stay readable.
      if (positions.has(targetId)) continue;

      // Direction-true placement: parent + DIRECTION_OFFSETS-aligned step.
      // If the implied slot is taken by another room, advance one full step
      // further along the same axis (next free slot on the implied axis).
      const step = stepOffset(dir);
      let candidateX = roundToGrid(pos.x + step.dx);
      let candidateY = roundToGrid(pos.y + step.dy);
      for (let attempt = 0; attempt < 100 && occupied.has(slotKey({ x: candidateX, y: candidateY })); attempt++) {
        candidateX = roundToGrid(candidateX + step.dx);
        candidateY = roundToGrid(candidateY + step.dy);
      }
      const finalPos: Position = { x: candidateX, y: candidateY };
      positions.set(targetId, finalPos);
      occupied.add(slotKey(finalPos));
      parentEdges.set(targetId, { parentId: id, dir });
      queue.push({ id: targetId, pos: finalPos });
    }
  }

  // Relax box overlaps left by converging BFS branches. Cardinal children
  // advance along their own corridor axis (quantized, away from the
  // parent); ordinals push along the perpendicular diagonal; a blocked
  // room never slides along its parent edge axis — its colliding sibling
  // moves instead. A final revalidation pass re-anchors any cardinal pair
  // the relaxer left broken onto its canonical corridor slot.
  const canonical = new Map(
    Array.from(positions, ([id, p]) => [id, { x: p.x, y: p.y }]),
  );
  const repaired = repairCardinalPairs(
    resolveOverlaps(positions, parentEdges),
    parentEdges,
    canonical,
  );

  // Rooms the forward walk missed join the lane grid bidirectionally; true
  // stragglers (no same-floor lane at all) fall back to the orphan grid.
  const laneSettled = placeUnreachableRooms(roomsById, zLevels, currentZLevel, repaired);
  const orphanRooms = Array.from(roomsById.values()).filter(
    (r) => (zLevels.get(r.id) ?? 0) === currentZLevel && !laneSettled.has(r.id),
  );
  orphanRooms.forEach((room, idx) => {
    const col = idx % ORPHAN_COLS;
    const row = Math.floor(idx / ORPHAN_COLS);
    const baseY = (() => {
      let maxY = ANCHOR_Y;
      laneSettled.forEach((p) => {
        if (p.y > maxY) maxY = p.y;
      });
      return maxY + NODE_W;
    })();
    laneSettled.set(room.id, {
      x: roundToGrid(ANCHOR_X + col * (NODE_W + GRID * 3)),
      y: roundToGrid(baseY + row * NODE_W),
    });
  });

  // Full cardinal invariant across every placed lane (tree and non-tree).
  const enforced = enforceCardinalLanes(
    laneSettled,
    collectCardinalLanes(roomsById, laneSettled),
    parentEdges,
    anchor.id,
  );

  return { positions: enforced, parentEdges };
}

/**
 * Pure z-level derivation: BFS from the root/starting room rides up/down
 * exits, every room's own `posZ` overwrites its level last. Exported so
 * callers building multiple layouts (outside plane + enclosure interiors,
 * TASK-018) share ONE complete zLevels map — floor deletion, the Z toolbar
 * and the interior views all need levels of every room, even rooms excluded
 * from a specific layout.
 */
export function computeZLevels(rooms: ReadonlyArray<Room>): ReadonlyMap<number, number> {
  const roomsById = new Map(rooms.map((r) => [r.id, r]));

  const assign = (id: number, z: number, visited: ReadonlySet<number>, zMap: Map<number, number>): Map<number, number> => {
    if (visited.has(id)) return zMap;
    const room = roomsById.get(id);
    if (!room) return zMap;

    const newVisited = new Set(visited).add(id);
    const newZMap = new Map(zMap).set(id, room.posZ != null ? room.posZ : z);

    const exits = room.exits || {};
    return Object.entries(exits).reduce((acc, [dir, targetId]) => {
      if (!targetId) return acc;
      const tz = dir === "up" ? z + 1 : dir === "down" ? z - 1 : z;
      return assign(targetId, tz, newVisited, acc);
    }, newZMap);
  };

  const start = rooms.find((r) => r.isRootRoom) || rooms.find((r) => r.isStartingRoom) || rooms[0];
  const initialMap = start ? assign(start.id, 0, new Set(), new Map()) : new Map<number, number>();

  return rooms.reduce(
    (acc, r) => (acc.has(r.id) ? acc : new Map(acc).set(r.id, r.posZ ?? 0)),
    initialMap,
  );
}

/** z-levels of every room — complete no matter which planes are being laid out. */
export function useZLevels(rooms: ReadonlyArray<Room>) {
  return useMemo(() => computeZLevels(rooms), [rooms]);
}

export function useNodeLayout(
  rooms: Room[],
  currentZLevel: number,
  fixedPositions?: ReadonlyMap<number, Position>,
) {
  const zLevels = useZLevels(rooms);

  const layout = useMemo(
    () => computeBfsLayout(rooms, zLevels, currentZLevel, fixedPositions),
    [rooms, zLevels, currentZLevel, fixedPositions],
  );

  return { zLevels, nodePositions: layout.positions, parentEdges: layout.parentEdges };
}
