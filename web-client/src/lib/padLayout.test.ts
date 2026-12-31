import { describe, expect, it } from "vitest";
import { buildPadLayout } from "./padLayout";
import { type RoomExit } from "./types";

const exit = (direction: string, label = direction): RoomExit => ({
  direction,
  target: 0,
  label,
});

describe("buildPadLayout", () => {
  it("maps cardinal exits into fixed N/E/S/W slots", () => {
    const north = exit("north", "front gate");
    const south = exit("south", "back gate");
    const layout = buildPadLayout([north, south]);
    expect(layout.north).toMatchObject({ direction: "north", exit: north, enabled: true });
    expect(layout.south.exit).toBe(south);
    expect(layout.east.exit).toBeNull();
    expect(layout.east.enabled).toBe(false);
    expect(layout.west.exit).toBeNull();
    expect(layout.west.enabled).toBe(false);
  });

  it("passes up/down through as shoulders", () => {
    const up = exit("up", "stairs");
    const down = exit("down", "cavern");
    const layout = buildPadLayout([up, down]);
    expect(layout.up).toBe(up);
    expect(layout.down).toBe(down);
  });

  it("puts non-cardinal exits into overflow with original objects", () => {
    const gate = exit("gate", "service hatch");
    const east = exit("east", "courtyard");
    const layout = buildPadLayout([gate, east]);
    expect(layout.overflow).toStrictEqual([gate]);
    expect(layout.overflow[0]).toBe(gate);
  });

  it("keeps empty exits as a valid all-disabled layout", () => {
    const layout = buildPadLayout([]);
    expect(layout.north.exit).toBeNull();
    expect(layout.north.enabled).toBe(false);
    expect(layout.east.exit).toBeNull();
    expect(layout.south.exit).toBeNull();
    expect(layout.west.exit).toBeNull();
    expect(layout.up).toBeNull();
    expect(layout.down).toBeNull();
    expect(layout.overflow).toStrictEqual([]);
  });

  it("maps cardinal exits case-insensitively", () => {
    const east = exit("EAST", "yard");
    const layout = buildPadLayout([east]);
    expect(layout.east.exit?.direction).toBe("EAST");
    expect(layout.east.enabled).toBe(true);
  });
});
