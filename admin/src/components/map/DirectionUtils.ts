import { NODE_W, NODE_H } from "./constants";
import type { Room } from "./types";

export const OPPOSITE_DIR: Record<string, string> = {
  north: "south",
  south: "north",
  east: "west",
  west: "east",
  northeast: "southwest",
  southwest: "northeast",
  northwest: "southeast",
  southeast: "northwest",
  up: "down",
  down: "up",
};

const MIN_GAP_X = NODE_W + 20;
const MIN_GAP_Y = NODE_H + 20;

export const DIRECTION_OFFSETS: Record<string, { dx: number; dy: number }> = {
  north: { dx: 0, dy: -MIN_GAP_Y },
  south: { dx: 0, dy: MIN_GAP_Y },
  east: { dx: MIN_GAP_X, dy: 0 },
  west: { dx: -MIN_GAP_X, dy: 0 },
  northeast: { dx: MIN_GAP_X * 0.7, dy: -MIN_GAP_Y * 0.7 },
  northwest: { dx: -MIN_GAP_X * 0.7, dy: -MIN_GAP_Y * 0.7 },
  southeast: { dx: MIN_GAP_X * 0.7, dy: MIN_GAP_Y * 0.7 },
  southwest: { dx: -MIN_GAP_X * 0.7, dy: MIN_GAP_Y * 0.7 },
};

export const DirectionShortLabels: Record<string, string> = {
  north: "N",
  northeast: "NE",
  east: "E",
  southeast: "SE",
  south: "S",
  southwest: "SW",
  west: "W",
  northwest: "NW",
  up: "▲",
  down: "▼",
};

/**
 * Edge-center anchor for an exit direction, relative to the node's top-left
 * corner. Cardinals leave through the middle of their matching edge
 * (north → top-center, east → right-center, …); ordinals leave through the
 * corner between their two edges (northeast → top-right corner, …).
 * Unknown directions fall back to the east edge.
 */
export function directionAnchor(dir: string, w = NODE_W, h = NODE_H): { dx: number; dy: number } {
  switch (dir) {
    case "north":
      return { dx: w / 2, dy: 0 };
    case "south":
      return { dx: w / 2, dy: h };
    case "east":
      return { dx: w, dy: h / 2 };
    case "west":
      return { dx: 0, dy: h / 2 };
    case "northeast":
      return { dx: w, dy: 0 };
    case "northwest":
      return { dx: 0, dy: 0 };
    case "southeast":
      return { dx: w, dy: h };
    case "southwest":
      return { dx: 0, dy: h };
    default:
      return { dx: w, dy: h / 2 };
  }
}

/**
 * RoomNode only exposes hidden React Flow handles for the four cardinals,
 * so any direction used as a source/target handle must be clamped to one.
 * Ordinals clamp to their vertical component (their DIRECTION_OFFSETS dy
 * sign); unknown directions fall back to "east".
 */
export function cardinalHandle(dir: string): string {
  if (dir === "north" || dir === "south" || dir === "east" || dir === "west") return dir;
  const off = DIRECTION_OFFSETS[dir];
  if (!off) return "east";
  return off.dy < 0 ? "north" : "south";
}

export const ALL_DIRECTIONS = [
  "north",
  "northeast",
  "east",
  "southeast",
  "south",
  "southwest",
  "west",
  "northwest",
  "up",
  "down",
];

/**
 * Pinned node box. Every room claims NODE_W × NODE_H of canvas regardless
 * of how many exits it has or how long its name is. The BFS step is
 * derived from these constants so siblings land at a uniform distance.
 */
export function estimateNodeSize(_room: Room): { w: number; h: number } {
  return { w: NODE_W, h: NODE_H };
}

/**
 * Return the top-left offset needed to place the target room next to the
 * source room in the given direction without the boxes overlapping.
 * The offset is relative to the source room's top-left position.
 * `margin` is the minimum empty gap between the two boxes.
 */
export function getNoOverlapOffset(
  dir: string,
  sourceBox: Readonly<{ w: number; h: number }>,
  targetBox: Readonly<{ w: number; h: number }>,
  margin = 30,
): { dx: number; dy: number } {
  switch (dir) {
    case "north":
      return { dx: 0, dy: -(targetBox.h + margin) };
    case "south":
      return { dx: 0, dy: sourceBox.h + margin };
    case "east":
      return { dx: sourceBox.w + margin, dy: 0 };
    case "west":
      return { dx: -(targetBox.w + margin), dy: 0 };
    case "northeast":
      return { dx: sourceBox.w + margin, dy: -(targetBox.h + margin) };
    case "northwest":
      return { dx: -(targetBox.w + margin), dy: -(targetBox.h + margin) };
    case "southeast":
      return { dx: sourceBox.w + margin, dy: sourceBox.h + margin };
    case "southwest":
      return { dx: -(targetBox.w + margin), dy: sourceBox.h + margin };
    default:
      return { dx: sourceBox.w + margin, dy: 0 };
  }
}
