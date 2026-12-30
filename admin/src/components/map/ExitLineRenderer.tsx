import { useState, memo } from "react";
import { NODE_W, NODE_H, NODE_GAP, GRID } from "./constants";
import { DIRECTION_OFFSETS, directionAnchor, OPPOSITE_DIR } from "./DirectionUtils";
import type { Room } from "./types";

type ExitLinesProps = {
  rooms: ReadonlyArray<Room>
  nodePositions: ReadonlyMap<number, { x: number; y: number }>
}

type Point = Readonly<{ x: number; y: number }>

type Segment = Readonly<{
  key: string
  points: ReadonlyArray<Point>
  fwdDir: string
  phantom: boolean
}>

// Angles for the short dashed phantom indicator. The exit is drawn from the
// direction's anchor edge outward at the direction's compass angle.
const PHANTOM_ANGLE: Record<string, number> = {
  north: -Math.PI / 2, south: Math.PI / 2,
  east: 0, west: Math.PI,
  northeast: -Math.PI / 4, northwest: -3 * Math.PI / 4,
  southeast: Math.PI / 4, southwest: 3 * Math.PI / 4,
};

// Directions whose travel starts on the vertical axis: north/south always,
// plus ordinals — their elbow leaves the corner and runs the vertical leg
// first so both legs head into the diagonal's quadrant. East/west exits run
// the horizontal leg first.
const VERTICAL_FIRST_DIRS = new Set([
  "north", "south", "northeast", "northwest", "southeast", "southwest",
]);

// Parent-edge directions whose child is locked onto a straight, quantized
// corridor (parent + k · DIRECTION_OFFSETS step). Their relaxer rule is the
// quantized corridor push; every other direction keeps the legacy rules.
const CARDINAL_EDGE_DIRS = new Set(["north", "south", "east", "west"]);

type Box = Readonly<{ x: number; y: number; w: number; h: number }>

/**
 * Orthogonal route between the direction anchors with one 90° bend.
 * Cardinals travel the axis of the exit direction first, then the
 * perpendicular axis; straight whenever the anchors already share the exit
 * axis, so aligned corridors render as a single segment, never a step.
 *
 * For misaligned endpoints the bend sits at the corner of the shortest
 * legal detour: both single-bend candidates span the same rectangle (equal
 * leg length), so legality — neither leg cutting through another room's
 * box — picks the route, and the direction-first corner wins ties. The
 * route is never given a second bend.
 */
function elbowPoints(
  dir: string,
  s: Point,
  t: Point,
  blockers: ReadonlyArray<Box> = [],
): ReadonlyArray<Point> {
  if (VERTICAL_FIRST_DIRS.has(dir)) {
    if (s.x === t.x) return [s, t];
    return legalRoute([s, { x: s.x, y: t.y }, t], [s, { x: t.x, y: s.y }, t], blockers);
  }
  if (s.y === t.y) return [s, t];
  return legalRoute([s, { x: t.x, y: s.y }, t], [s, { x: s.x, y: t.y }, t], blockers);
}

/** Neither leg of the single-bend route may cut another room's box. */
function legalRoute(
  primary: ReadonlyArray<Point>,
  alternate: ReadonlyArray<Point>,
  blockers: ReadonlyArray<Box>,
): ReadonlyArray<Point> {
  if (blockers.length === 0) return primary;
  const crosses = (route: ReadonlyArray<Point>): boolean => {
    const [first, bend, last] = route;
    return blockers.some(
      (box) => legCrossesBox(first!, bend!, box) || legCrossesBox(bend!, last!, box),
    );
  };
  return crosses(primary) && !crosses(alternate) ? alternate : primary;
}

/**
 * Axis-aligned leg vs room box: a vertical leg crosses when its x sits
 * strictly inside the box and the y-ranges overlap with positive length;
 * horizontal legs mirror that. Touching an edge is legal.
 */
function legCrossesBox(a: Point, b: Point, box: Box): boolean {
  if (a.x === b.x) {
    if (a.x <= box.x || a.x >= box.x + box.w) return false;
    return Math.min(a.y, b.y) < box.y + box.h && Math.max(a.y, b.y) > box.y;
  }
  if (a.y !== b.y) return false;
  if (a.y <= box.y || a.y >= box.y + box.h) return false;
  return Math.min(a.x, b.x) < box.x + box.w && Math.max(a.x, b.x) > box.x;
}

function pathData(points: ReadonlyArray<Point>): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

export type Position = Readonly<{ x: number; y: number }>

/** The BFS parent edge that placed a room: roomId → { parentId, dir }. */
export type ParentEdge = Readonly<{ parentId: number; dir: string }>

function roundUpToGrid(n: number): number {
  return Math.ceil(n / GRID) * GRID;
}

/**
 * Relax overlapping room boxes without breaking the layout's axis
 * discipline. For every overlapping pair the later-discovered room (the
 * deeper BFS node — the anchor is inserted first and is never a mover)
 * moves first, through the rule of its own parent edge:
 *
 *   cardinal edge → quantized corridor push: the child advances whole
 *     DIRECTION_OFFSETS slots along its OWN parent-edge axis, away from
 *     its parent, landing only on box-free slots, so the pair stays a
 *     straight, quantized corridor. A blocked room is left in place — it
 *     never slides along its parent edge axis — and instead the earlier
 *     room of the pair (the sibling) is pushed through its own edge's
 *     rules. Edgeless rooms (anchor, drag pins) are never pushed as
 *     siblings.
 *   ordinal edge  → push along the diagonal perpendicular to the edge,
 *                   clamped so the child stays in its quadrant
 *   no edge       → fall back to the axis with the smaller overlap
 *
 * Pushes round up to GRID so placements stay grid-aligned. The input map
 * is copied and never mutated.
 */
// eslint-disable-next-line react-refresh/only-export-components -- resolveOverlaps is consumed by layout modules (e.g. useNodeLayout)
export function resolveOverlaps(
  positions: ReadonlyMap<number, Position>,
  parentEdges: ReadonlyMap<number, ParentEdge> = new Map(),
  minGap = NODE_GAP,
  maxIterations = 50,
): Map<number, Position> {
  // Deep copy so caller-side maps and their position objects stay untouched.
  const result = new Map<number, { x: number; y: number }>(
    Array.from(positions, ([id, p]) => [id, { x: p.x, y: p.y }]),
  );

  // Hot relaxation loop: imperative with early-exit is the correct
  // algorithm shape; a structural copy per iteration is O(n^2) overhead.
  /* eslint-disable functional/no-loop-statements, functional/no-let -- hot relaxation loop, imperative is intentional */
  for (let iter = 0; iter < maxIterations; iter++) {
    const ids = Array.from(result.keys());
    let moved = false;
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        // Map insertion order is BFS discovery order, so ids[j] is the
        // later-discovered room and always the mover.
        const pa = result.get(ids[i]);
        const pb = result.get(ids[j]);
        if (!pa || !pb) continue;

        const overlapX = NODE_W + minGap - Math.abs(pa.x - pb.x);
        const overlapY = NODE_H + minGap - Math.abs(pa.y - pb.y);
        if (overlapX <= 0 || overlapY <= 0) continue;

        const moverEdge = parentEdges.get(ids[j]);
        const siblingEdge = parentEdges.get(ids[i]);
        if (moverEdge && CARDINAL_EDGE_DIRS.has(moverEdge.dir)) {
          // Cross-branch collisions push the later-placed room along its
          // own corridor axis only; a blocked room is left in place.
          if (pushAlongCorridor(ids[j], moverEdge, result, minGap, maxIterations)) {
            moved = true;
          } else if (siblingEdge) {
            // Blocked: the earlier room of the pair (the sibling) moves
            // through its own edge's legal axis instead. Edgeless rooms
            // (anchor, drag pins) are never pushed as siblings.
            const sibling = result.get(ids[i]);
            if (sibling) {
              if (CARDINAL_EDGE_DIRS.has(siblingEdge.dir)) {
                if (pushAlongCorridor(ids[i], siblingEdge, result, minGap, maxIterations)) {
                  moved = true;
                }
              } else {
                pushAlongPerpendicularDiagonal(sibling, pb, siblingEdge, overlapX, overlapY, result, minGap);
                moved = true;
              }
            }
          }
          continue;
        }
        if (moverEdge) {
          pushAlongPerpendicularDiagonal(pb, pa, moverEdge, overlapX, overlapY, result, minGap);
        } else {
          pushOnSmallerAxis(pb, pa, overlapX, overlapY);
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
  /* eslint-enable functional/no-loop-statements, functional/no-let */

  return result;
}

/** True when no other room's box comes within `minGap` of the slot. */
function slotFree(
  x: number,
  y: number,
  moverId: number,
  result: ReadonlyMap<number, { x: number; y: number }>,
  minGap: number,
): boolean {
  for (const [id, p] of result) {
    if (id === moverId) continue;
    if (NODE_W + minGap - Math.abs(x - p.x) > 0 && NODE_H + minGap - Math.abs(y - p.y) > 0) {
      return false;
    }
  }
  return true;
}

/**
 * Quantized corridor push for a cardinal child: slide whole
 * DIRECTION_OFFSETS slots along the parent edge's own axis, always away
 * from the parent, landing only on box-free slots — the pair stays a
 * straight, quantized corridor (k only grows). Candidate slots sit exactly
 * on the corridor line through the parent, so the push also re-snaps any
 * drifted child. Returns false when every candidate slot is blocked.
 */
/* eslint-disable functional/prefer-immutable-types, functional/immutable-data -- the mover's box inside the copied result map */
function pushAlongCorridor(
  moverId: number,
  edge: ParentEdge,
  result: ReadonlyMap<number, { x: number; y: number }>,
  minGap: number,
  maxAttempts: number,
): boolean {
  const pb = result.get(moverId);
  const parent = result.get(edge.parentId);
  if (!pb || !parent) return false;
  const off = DIRECTION_OFFSETS[edge.dir];
  if (!off) return false;
  const vertical = off.dy !== 0;
  const stepAbs = vertical ? Math.abs(off.dy) : Math.abs(off.dx);
  const sign = vertical ? Math.sign(off.dy) : Math.sign(off.dx);
  const current = vertical ? pb.y - parent.y : pb.x - parent.x;
  const currentK = Math.max(1, Math.round((sign * current) / stepAbs));

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const k = currentK + attempt;
    const x = vertical ? parent.x : parent.x + sign * k * stepAbs;
    const y = vertical ? parent.y + sign * k * stepAbs : parent.y;
    if (!slotFree(x, y, moverId, result, minGap)) continue;
    pb.x = x;
    pb.y = y;
    return true;
  }
  return false;
}

function pushOnSmallerAxis(
  pb: { x: number; y: number },
  pa: Readonly<{ x: number; y: number }>,
  overlapX: number,
  overlapY: number,
): void {
  if (overlapX <= overlapY) {
    pb.x += (Math.sign(pb.x - pa.x) || 1) * roundUpToGrid(overlapX);
  } else {
    pb.y += (Math.sign(pb.y - pa.y) || 1) * roundUpToGrid(overlapY);
  }
}

function pushAlongPerpendicularDiagonal(
  pb: { x: number; y: number },
  pa: Readonly<{ x: number; y: number }>,
  edge: ParentEdge,
  overlapX: number,
  overlapY: number,
  result: ReadonlyMap<number, { x: number; y: number }>,
  minGap: number,
): void {
  const off = DIRECTION_OFFSETS[edge.dir];
  if (!off) {
    pushOnSmallerAxis(pb, pa, overlapX, overlapY);
    return;
  }
  // Perpendicular to the ±45° edge diagonal is the other diagonal:
  // NE/SW edges → ±(1, 1); NW/SE edges → ±(1, -1).
  const b = -Math.sign(off.dx) * Math.sign(off.dy);
  const parent = result.get(edge.parentId);
  const qx = Math.sign(off.dx);
  const qy = Math.sign(off.dy);

  /* eslint-disable functional/no-loop-statements -- first feasible diagonal wins */
  for (const [sx, sy] of [[1, b], [-1, -b]] as const) {
    const dX = Math.abs(pb.x - pa.x);
    const dY = Math.abs(pb.y - pa.y);
    // Travel along this diagonal until one axis reaches full separation:
    // moving away needs only the deficit, moving across must first cross
    // the collider's centerline.
    const tX = Math.sign(sx * (pb.x - pa.x)) >= 0 ? overlapX : dX + overlapX;
    const tY = Math.sign(sy * (pb.y - pa.y)) >= 0 ? overlapY : dY + overlapY;
    const t = Math.min(roundUpToGrid(tX), roundUpToGrid(tY));
    if (t <= 0) continue;

    const nx = pb.x + sx * t;
    const ny = pb.y + sy * t;
    // Never leave the quadrant relative to the parent.
    if (parent && (qx * (nx - parent.x) <= 0 || qy * (ny - parent.y) <= 0)) continue;
    // One fully separated axis de-overlaps the pair.
    if (Math.abs(nx - pa.x) >= NODE_W + minGap || Math.abs(ny - pa.y) >= NODE_H + minGap) {
      pb.x = nx;
      pb.y = ny;
      return;
    }
  }
  /* eslint-enable functional/no-loop-statements */
  // Neither diagonal resolves the pair inside the quadrant: leave it to a
  // later iteration or partner (bounded by maxIterations).
}
/* eslint-enable functional/immutable-data */

/**
 * Post-relax revalidation of the cardinal invariant: every cardinal
 * parent-child pair must sit on a straight, quantized corridor — the
 * perpendicular coordinate equal to the parent's, the axial offset a whole
 * DIRECTION_OFFSETS step × k (k ≥ 1). A pair the relaxer left broken
 * (behind a drifted ordinal parent, for example) is re-anchored at its
 * canonical pre-relax quantization relative to the parent's CURRENT
 * position, and the overlaps that re-anchoring creates are settled through
 * the normal mover rules — the repaired child itself is never the pushed
 * room.
 */
/* eslint-disable functional/no-let, functional/no-loop-statements, functional/immutable-data -- bounded repair loop, imperative is intentional */
// eslint-disable-next-line react-refresh/only-export-components -- repairCardinalPairs is consumed by layout modules (e.g. useNodeLayout)
export function repairCardinalPairs(
  positions: ReadonlyMap<number, Position>,
  parentEdges: ReadonlyMap<number, ParentEdge>,
  canonical: ReadonlyMap<number, Position>,
  minGap = NODE_GAP,
  maxIterations = 10,
): Map<number, Position> {
  let result = new Map<number, { x: number; y: number }>(
    Array.from(positions, ([id, p]) => [id, { x: p.x, y: p.y }]),
  );

  for (let iter = 0; iter < maxIterations; iter++) {
    const broken: Array<{ child: number; x: number; y: number }> = [];
    for (const [child, edge] of parentEdges) {
      if (!CARDINAL_EDGE_DIRS.has(edge.dir)) continue;
      const off = DIRECTION_OFFSETS[edge.dir];
      if (!off) continue;
      const vertical = off.dy !== 0;
      const stepAbs = vertical ? Math.abs(off.dy) : Math.abs(off.dx);
      const sign = vertical ? Math.sign(off.dy) : Math.sign(off.dx);
      const parent = result.get(edge.parentId);
      const childBox = result.get(child);
      if (!parent || !childBox) continue;
      const perpOk = vertical ? childBox.x === parent.x : childBox.y === parent.y;
      const d = vertical ? (childBox.y - parent.y) * sign : (childBox.x - parent.x) * sign;
      const k = Math.round(d / stepAbs);
      if (perpOk && k >= 1 && d === k * stepAbs) continue;

      // Re-anchor at the canonical quantization relative to the parent's
      // current position, restoring the pair's corridor line.
      const cChild = canonical.get(child);
      const cParent = canonical.get(edge.parentId);
      if (!cChild || !cParent) continue;
      const cDelta = vertical ? cChild.y - cParent.y : cChild.x - cParent.x;
      const kc = Math.max(1, Math.round((sign * cDelta) / stepAbs));
      broken.push({
        child,
        x: vertical ? parent.x : parent.x + sign * kc * stepAbs,
        y: vertical ? parent.y + sign * kc * stepAbs : parent.y,
      });
    }
    if (broken.length === 0) return result;

    for (const b of broken) {
      const childBox = result.get(b.child);
      if (!childBox) continue;
      childBox.x = b.x;
      childBox.y = b.y;
    }
    // Settle the overlaps the re-anchoring created through the normal
    // mover rules.
    result = resolveOverlaps(result, parentEdges, minGap, maxIterations);
  }
  /* eslint-enable functional/no-let, functional/no-loop-statements, functional/immutable-data */

  return result;
}

 
export const ExitLines = memo(function ExitLines({ rooms, nodePositions }: ExitLinesProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const roomIds = new Set(rooms.map((r) => r.id));
  const drawn = new Set<string>();
  const segments: Segment[] = [];

  /* eslint-disable functional/no-loop-statements, functional/immutable-data -- builder for the segments array uses imperative loops for early-exit + dedup */
  // Room boxes for elbow legality: every placed room on the floor is an
  // obstacle the edge legs must not cut.
  const boxes = new Map<number, Box>();
  for (const [id, p] of nodePositions) {
    boxes.set(id, { x: p.x, y: p.y, w: NODE_W, h: NODE_H });
  }

  for (const room of rooms) {
    const pos = nodePositions.get(room.id);
    if (!pos) continue;

    for (const [dir, targetId] of Object.entries(room.exits || {})) {
      if (dir === "up" || dir === "down") continue;
      const targetPos = nodePositions.get(targetId);

      // Phantom exit: target room doesn't exist — dashed danger line drawn
      // from the direction's anchor edge outward.
      if (!roomIds.has(targetId)) {
        const anchor = directionAnchor(dir);
        const start = { x: pos.x + anchor.dx, y: pos.y + anchor.dy };
        const angle = PHANTOM_ANGLE[dir] ?? 0;
        const len = 60;
        segments.push({
          key: `phantom-${room.id}-${dir}`,
          points: [
            start,
            { x: start.x + Math.cos(angle) * len, y: start.y + Math.sin(angle) * len },
          ],
          fwdDir: dir,
          phantom: true,
        });
        continue;
      }

      if (!targetPos) continue;

      const [lo, hi] = room.id < targetId ? [room.id, targetId] : [targetId, room.id];
      const canon = `${lo}-${hi}`;
      if (drawn.has(canon)) continue;
      drawn.add(canon);

      // Direction-aware anchoring: the exit leaves the center of its
      // cardinal edge (or the ordinal corner) and enters the target on the
      // opposite edge, so geometry matches the direction label instead of
      // the room-to-room angle.
      const sourceAnchor = directionAnchor(dir);
      const targetAnchor = directionAnchor(OPPOSITE_DIR[dir] ?? dir);
      const s = { x: pos.x + sourceAnchor.dx, y: pos.y + sourceAnchor.dy };
      const t = { x: targetPos.x + targetAnchor.dx, y: targetPos.y + targetAnchor.dy };

      // Non-parenting edges route around other rooms' boxes when the
      // direction-first corner would cut through one (still a single bend).
      const blockers = Array.from(boxes)
        .filter(([id]) => id !== room.id && id !== targetId)
        .map(([, box]) => box);

      segments.push({
        key: canon,
        points: elbowPoints(dir, s, t, blockers),
        fwdDir: dir,
        phantom: false,
      });
    }
  }
  /* eslint-enable functional/no-loop-statements, functional/immutable-data */

  return (
    <svg className="absolute top-0 left-0 w-full h-full pointer-events-none">
      {segments.map((seg) => {
        const isHovered = hoveredKey === seg.key;
        const d = pathData(seg.points);

        if (seg.phantom) {
          const start = seg.points[0]!;
          const end = seg.points[1]!;
          return (
            <line
              key={seg.key}
              x1={start.x} y1={start.y}
              x2={end.x} y2={end.y}
              stroke="var(--color-danger, #ef4444)"
              strokeWidth={2}
              strokeDasharray="6 4"
              opacity={0.7}
            />
          );
        }

        const strokeColor = isHovered ? "var(--color-accent)" : "var(--color-text-muted)";
        const strokeWidth = isHovered ? 3 : 2;

        return (
          <g
            key={seg.key}
            className="pointer-events-auto"
            onMouseEnter={() => setHoveredKey(seg.key)}
            onMouseLeave={() => setHoveredKey(null)}
            style={{ cursor: "pointer" }}
          >
            <path d={d} stroke="transparent" strokeWidth={14} fill="none" />
            <path
              d={d}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
              style={{ transition: "stroke 0.15s, stroke-width 0.15s" }}
            />
          </g>
        );
      })}
    </svg>
  );
});
