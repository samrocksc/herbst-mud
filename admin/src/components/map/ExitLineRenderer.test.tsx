/* eslint-disable functional/immutable-data, functional/prefer-immutable-types */
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { ExitLines, resolveOverlaps } from "./ExitLineRenderer";
import { directionAnchor, OPPOSITE_DIR } from "./DirectionUtils";
import { NODE_W, NODE_H, NODE_GAP } from "./constants";
import type { Room } from "./types";

describe("ExitLineRenderer", () => {
  describe("direction-aware anchors", () => {
    it("anchors north exits at the top-center edge", () => {
      expect(directionAnchor("north")).toEqual({ dx: NODE_W / 2, dy: 0 });
    });

    it("anchors south exits at the bottom-center edge", () => {
      expect(directionAnchor("south")).toEqual({ dx: NODE_W / 2, dy: NODE_H });
    });

    it("anchors east exits at the right-center edge", () => {
      expect(directionAnchor("east")).toEqual({ dx: NODE_W, dy: NODE_H / 2 });
    });

    it("anchors west exits at the left-center edge", () => {
      expect(directionAnchor("west")).toEqual({ dx: 0, dy: NODE_H / 2 });
    });

    it("anchors ordinal exits at the corner between their two edges", () => {
      expect(directionAnchor("northeast")).toEqual({ dx: NODE_W, dy: 0 });
      expect(directionAnchor("northwest")).toEqual({ dx: 0, dy: 0 });
      expect(directionAnchor("southeast")).toEqual({ dx: NODE_W, dy: NODE_H });
      expect(directionAnchor("southwest")).toEqual({ dx: 0, dy: NODE_H });
    });

    it("falls back to the east edge for unknown directions", () => {
      expect(directionAnchor("portal")).toEqual({ dx: NODE_W, dy: NODE_H / 2 });
    });

    it("exits the source and enters the target on opposite edges", () => {
      expect(OPPOSITE_DIR["north"]).toBe("south");
      expect(OPPOSITE_DIR["south"]).toBe("north");
      expect(OPPOSITE_DIR["east"]).toBe("west");
      expect(OPPOSITE_DIR["west"]).toBe("east");
      expect(OPPOSITE_DIR["northeast"]).toBe("southwest");

      // A north exit leaves the source's top-center and enters the target's
      // bottom-center, so geometry matches the direction label.
      const sourceEdge = directionAnchor("north");
      const targetEdge = directionAnchor(OPPOSITE_DIR["north"]!);
      expect(targetEdge).toEqual({ dx: NODE_W / 2, dy: NODE_H });
      expect(targetEdge.dy).toBeGreaterThan(sourceEdge.dy);
    });
  });

  describe("resolveOverlaps", () => {
    it("should resolve overlapping positions", () => {
      // Two rooms that are too close (60px apart, minimum is 170px)
      const positions = new Map<number, { x: number; y: number }>([
        [1, { x: 0, y: 0 }],
        [2, { x: 60, y: 0 }],
      ]);

      const result = resolveOverlaps(positions, new Map(), 50, 10);

      const p1 = result.get(1);
      const p2 = result.get(2);

      // After resolution, the x distance should be at least NODE_W + minGap = 170
      const distance = Math.abs(p1!.x - p2!.x);
      expect(distance).toBeGreaterThanOrEqual(170);
    });

    it("should handle non-overlapping positions without changes", () => {
      const positions = new Map<number, { x: number; y: number }>([
        [1, { x: 0, y: 0 }],
        [2, { x: 300, y: 0 }], // Well separated
      ]);

      const result = resolveOverlaps(positions, new Map(), 50, 10);
      expect(result.get(1)).toEqual({ x: 0, y: 0 });
      expect(result.get(2)).toEqual({ x: 300, y: 0 });
    });

    it("pushes a cardinal child along its own corridor axis, not perpendicular", () => {
      // Room 3 is room 1's north child; room 2 is an edgeless room
      // overlapping 3's box. The child advances one whole corridor slot
      // further out — still exactly on the straight line through its
      // parent — instead of being shoved sideways off the corridor.
      const positions = new Map<number, { x: number; y: number }>([
        [1, { x: 0, y: 0 }],
        [2, { x: 60, y: -120 }],
        [3, { x: 0, y: -120 }],
      ]);
      const edges = new Map([[3, { parentId: 1, dir: "north" }]]);

      const result = resolveOverlaps(positions, edges);

      expect(result.get(3)).toEqual({ x: 0, y: -240 });
      expect(result.get(1)).toEqual({ x: 0, y: 0 });
      expect(result.get(2)).toEqual({ x: 60, y: -120 });
    });

    it("leaves a corridor-blocked cardinal child in place (no axial shove)", () => {
      // Rooms 2 and 4 edgelessly occupy the next two corridor slots. With
      // corridor attempts bounded to 2 the corridor is blocked, so the
      // child never slides along its parent edge axis — and edgeless
      // siblings (anchor, drag pins) are never pushed either.
      const positions = new Map<number, { x: number; y: number }>([
        [1, { x: 0, y: 0 }],
        [2, { x: 60, y: -180 }],
        [3, { x: 0, y: -120 }],
        [4, { x: 60, y: -300 }],
      ]);
      const edges = new Map([[3, { parentId: 1, dir: "north" }]]);

      const result = resolveOverlaps(positions, edges, NODE_GAP, 2);

      expect(result.get(3)).toEqual({ x: 0, y: -120 });
      expect(result.get(1)).toEqual({ x: 0, y: 0 });
      expect(result.get(2)).toEqual({ x: 60, y: -180 });
      expect(result.get(4)).toEqual({ x: 60, y: -300 });
    });
  });
});

describe("ExitLines component", () => {
  function room(id: number, exits: Record<string, number>): Room {
    return { id, name: `Room ${id}`, description: "", exits, isStartingRoom: false, isRootRoom: false };
  }

  /** Render one source room with a single `dir` exit to a target at `sourcePos + targetOffset`. */
  function renderPair(dir: string, targetOffset: { x: number; y: number }) {
    const sourcePos = { x: 200, y: 300 };
    const targetPos = { x: sourcePos.x + targetOffset.x, y: sourcePos.y + targetOffset.y };
    const rooms: Room[] = [room(1, { [dir]: 2 }), room(2, {})];
    const nodePositions = new Map([
      [1, sourcePos],
      [2, targetPos],
    ]);
    const { container } = render(<ExitLines rooms={rooms} nodePositions={nodePositions} />);
    return { container, sourcePos, targetPos };
  }

  /** Anchor for `dir` on a node whose top-left corner sits at `pos`. */
  function anchorAt(pos: { x: number; y: number }, dir: string) {
    const a = directionAnchor(dir);
    return { x: pos.x + a.dx, y: pos.y + a.dy };
  }

  /** The visible (non hit-area) path d attribute, one per real exit segment. */
  function visiblePathDs(container: HTMLElement): string[] {
    return Array.from(container.querySelectorAll("svg path"))
      .filter((p) => p.getAttribute("stroke") !== "transparent")
      .map((p) => p.getAttribute("d") ?? "");
  }

  /** Parse "M x y L x y …" into its polyline points. */
  function parsePoints(d: string): Array<{ x: number; y: number }> {
    const tokens = d.match(/[ML]\s*-?[\d.]+(?:e[+-]?\d+)?\s+-?[\d.]+(?:e[+-]?\d+)?/g) ?? [];
    return tokens.map((tok) => {
      const [x, y] = tok.slice(1).trim().split(/\s+/).map(Number);
      return { x: x!, y: y! };
    });
  }

  function expectNumber(el: Element | null, attr: string): number {
    return Number(el?.getAttribute(attr));
  }

  function expectAxisAligned(points: Array<{ x: number; y: number }>): void {
    points.slice(1).forEach((p, i) => {
      const prev = points[i]!;
      expect(prev.x === p.x || prev.y === p.y).toBe(true);
    });
  }

  const CORRIDOR_GAP = 40;
  const cardinalCases = [
    { dir: "north", opposite: "south", straight: { x: 0, y: -(NODE_H + CORRIDOR_GAP) }, elbow: { x: 60, y: -(NODE_H + CORRIDOR_GAP) }, verticalFirst: true },
    { dir: "south", opposite: "north", straight: { x: 0, y: NODE_H + CORRIDOR_GAP }, elbow: { x: 60, y: NODE_H + CORRIDOR_GAP }, verticalFirst: true },
    { dir: "east", opposite: "west", straight: { x: NODE_W + CORRIDOR_GAP, y: 0 }, elbow: { x: NODE_W + CORRIDOR_GAP, y: 60 }, verticalFirst: false },
    { dir: "west", opposite: "east", straight: { x: -(NODE_W + CORRIDOR_GAP), y: 0 }, elbow: { x: -(NODE_W + CORRIDOR_GAP), y: 60 }, verticalFirst: false },
  ];

  describe.each(cardinalCases)("$dir exit", ({ dir, opposite, straight, elbow, verticalFirst }) => {
    it("draws the aligned corridor as a single segment between edge-center anchors", () => {
      const { container, sourcePos, targetPos } = renderPair(dir, straight);
      const ds = visiblePathDs(container);
      expect(ds).toHaveLength(1);

      const points = parsePoints(ds[0]!);
      expectAxisAligned(points);
      // Anchors share the exit axis, so the corridor renders straight, never stepped.
      expect(points).toHaveLength(2);
      expect(points).toEqual([anchorAt(sourcePos, dir), anchorAt(targetPos, opposite)]);
    });

    it("elbows with exactly one 90° bend, first leg along the exit axis", () => {
      const { container, sourcePos, targetPos } = renderPair(dir, elbow);
      const ds = visiblePathDs(container);
      expect(ds).toHaveLength(1);

      const points = parsePoints(ds[0]!);
      expectAxisAligned(points); // every leg is axis-aligned: orthogonal route
      expect(points).toHaveLength(3); // exactly one 90° bend

      const s = anchorAt(sourcePos, dir);
      const t = anchorAt(targetPos, opposite);
      expect(points[0]).toEqual(s);
      expect(points[2]).toEqual(t);
      // North/south leave vertically first; east/west leave horizontally first.
      expect(points[0]!.x === points[1]!.x).toBe(verticalFirst);
      expect(points).toEqual(
        verticalFirst ? [s, { x: s.x, y: t.y }, t] : [s, { x: t.x, y: s.y }, t],
      );
    });
  });

  it("routes ordinal exits from corner anchors with a vertical-first elbow", () => {
    const { container, sourcePos, targetPos } = renderPair("northeast", { x: NODE_W + 20, y: -(NODE_H + 40) });
    const ds = visiblePathDs(container);
    expect(ds).toHaveLength(1);

    const points = parsePoints(ds[0]!);
    expectAxisAligned(points);
    const s = anchorAt(sourcePos, "northeast");
    const t = anchorAt(targetPos, "southwest");
    expect(points).toEqual([s, { x: s.x, y: t.y }, t]);
  });

  it("swaps to the other single-bend corner when the preferred bend cuts a room box", () => {
    // Room 2 sits across the vertical-first route's horizontal leg, so the
    // edge legal-routes at the target end instead — still exactly one bend.
    const rooms: Room[] = [room(1, { north: 3 }), room(2, {}), room(3, {})];
    const nodePositions = new Map([
      [1, { x: 200, y: 300 }],
      [2, { x: 300, y: 200 }],
      [3, { x: 470, y: 140 }],
    ]);
    const { container } = render(<ExitLines rooms={rooms} nodePositions={nodePositions} />);

    expect(parsePoints(visiblePathDs(container)[0]!)).toEqual([
      { x: 270, y: 300 }, // source's north edge-center anchor
      { x: 540, y: 300 }, // legal bend at the target end
      { x: 540, y: 240 }, // target's south edge-center anchor
    ]);
  });

  it("renders edges between connected rooms as orthogonal segments", () => {
    const rooms: Room[] = [
      room(1, { north: 2, east: 3 }),
      room(2, { south: 1 }),
      room(3, { west: 1 }),
    ];
    const nodePositions = new Map([
      [1, { x: 100, y: 100 }],
      [2, { x: 100, y: 200 }],
      [3, { x: 300, y: 100 }],
    ]);
    const { container } = render(<ExitLines rooms={rooms} nodePositions={nodePositions} />);

    // Reciprocal exits (1↔2, 1↔3) are deduped to one segment per pair.
    expect(container.querySelectorAll("svg g")).toHaveLength(2);
    visiblePathDs(container).forEach((d) => expectAxisAligned(parsePoints(d)));
  });

  it("renders phantom exits as dashed lines leaving the direction anchor", () => {
    const pos = { x: 200, y: 300 };
    const { container } = render(
      <ExitLines rooms={[room(1, { north: 999 })]} nodePositions={new Map([[1, pos]])} />,
    );

    const line = container.querySelector("svg line");
    expect(line).not.toBeNull();
    expect(line).toHaveAttribute("stroke-dasharray", "6 4");
    // A north phantom leaves the node's top-center edge and the short dashed
    // danger indicator points away from the node (upward).
    const s = anchorAt(pos, "north");
    expect(expectNumber(line, "x1")).toBeCloseTo(s.x, 6);
    expect(expectNumber(line, "y1")).toBeCloseTo(s.y, 6);
    expect(expectNumber(line, "x2")).toBeCloseTo(s.x, 6);
    expect(expectNumber(line, "y2")).toBeLessThan(expectNumber(line, "y1"));
  });
});
