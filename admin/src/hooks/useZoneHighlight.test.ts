// useZoneHighlight tests — the ?zone=<id>&hl=1 dimming contract.
// QA gate assertion: legend highlight state === /zones deep-link state ==

import { describe, it, expect } from "vitest";
import { computeZoneHighlight } from "./useZoneHighlight";
import type { Zone } from "./useZones";

const zones: Zone[] = [
  {
    id: "pizzeria",
    world_id: "2",
    name: "Denriques Pizzeria",
    min_level: 0,
    combat_policy: "free",
    color: "#d97706",
    room_ids: [1418, 1419, 1420, 1421],
  },
  {
    id: "kitchen",
    world_id: "2",
    name: "The Kitchen",
    min_level: 0,
    combat_policy: "no_combat",
    color: "#b91c1c",
    room_ids: [1419],
  },
];

describe("computeZoneHighlight", () => {
  it("is inactive without hl=1", () => {
    const h = computeZoneHighlight({ zone: "pizzeria" }, zones);
    expect(h.active).toBe(false);
    expect(h.isDimmed({ id: 1418, zoneIds: ["pizzeria"] })).toBe(false);
  });

  it("is inactive when zone param is missing", () => {
    const h = computeZoneHighlight({ hl: "1" }, zones);
    expect(h.active).toBe(false);
  });

  it("active: members lit, non-members dimmed", () => {
    const h = computeZoneHighlight({ zone: "pizzeria", hl: "1" }, zones);
    expect(h.active).toBe(true);
    expect(h.zone?.name).toBe("Denriques Pizzeria");
    expect(h.memberRoomIds.has(1418)).toBe(true);
    expect(h.isDimmed({ id: 1418, zoneIds: ["pizzeria"] })).toBe(false);
    expect(h.isDimmed({ id: 205, zoneIds: [] })).toBe(true);
  });

  it("respects multi-zone membership (intersecting zones stay lit)", () => {
    const h = computeZoneHighlight({ zone: "pizzeria", hl: "1" }, zones);
    // 1419 is in both pizzeria and kitchen → member of highlighted zone.
    expect(h.isDimmed({ id: 1419, zoneIds: ["denriques", "pizzeria"] })).toBe(false);
  });

  it("unknown zone id → highlight mode no-ops rather than dimming everything", () => {
    const h = computeZoneHighlight({ zone: "nope", hl: "1" }, zones);
    expect(h.zone).toBeNull();
    expect(h.memberRoomIds.size).toBe(0);
    expect(h.isDimmed({ id: 205, zoneIds: [] })).toBe(false);
  });

  it("zone param without hl=1 stays inactive (query contract)", () => {
    const h = computeZoneHighlight({ zone: "kitchen" }, zones);
    expect(h.active).toBe(false);
  });

  it("accepts URL-encoded quote variants of hl=1 (TanStack JSON encoding)", () => {
    for (const variant of ["1", "'1'", '"1"'] as const) {
      const h = computeZoneHighlight({ zone: "pizzeria", hl: variant }, zones);
      expect(h.active).toBe(true);
      expect(h.zone?.id).toBe("pizzeria");
    }
  });
});
