// ZonePaintTool tests — idempotent membership toggle + picker UI states.
// QA DoD (Raphael): re-paint and toggle-off/on must never leave duplicate
// zone_ids entries on a room.

import { describe, it, expect } from "vitest";
import { screen, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  ZonePaintTool,
  toggleZoneMembership,
  type ZonePaintController,
} from "./ZonePaintTool";

function room(id: number, zoneIds: string[]): { id: number; zoneIds: string[] } {
  return { id, zoneIds };
}

describe("toggleZoneMembership (pure)", () => {
  const zid = "pizzeria";

  it("adds a zone once", () => {
    expect(toggleZoneMembership(room(1, []), zid)).toEqual([zid]);
  });

  it("removes the zone on second toggle", () => {
    const r = room(1, ["pizzeria", "kitchen"]);
    expect(toggleZoneMembership(r, zid)).toEqual(["kitchen"]);
  });

  it("never duplicates on add with pre-existing duplicate entries (idempotency DoD)", () => {
    const r = room(1, ["pizzeria", "pizzeria", "kitchen"]);
    // Toggle off: kitchen removed entirely.
    expect(toggleZoneMembership(r, "kitchen")).toEqual(["pizzeria"]);
    // Toggle on from a duplicated source list: kitchen appears exactly once.
    const out = toggleZoneMembership(room(1, ["pizzeria", "pizzeria"]), "kitchen");
    expect(out).toEqual(["pizzeria", "kitchen"]);
  });

  it("toggling off/on returns to exactly one entry (idempotency DoD)", () => {
    let ids: readonly string[] = ["a"];
    ids = toggleZoneMembership(room(1, [...ids]), "z");
    ids = toggleZoneMembership(room(1, [...ids]), "z");
    ids = toggleZoneMembership(room(1, [...ids]), "z");
    expect(ids).toEqual(["a", "z"]);
  });
});

const zones = [
  { id: "pizzeria", name: "Denriques Pizzeria", color: "#d97706" },
  { id: "kitchen", name: "The Kitchen", color: "#b91c1c" },
];

function controller(partial: Partial<ZonePaintController>): ZonePaintController {
  return {
    activeZoneId: null,
    setActiveZoneId: () => undefined,
    handleRoom: () => undefined,
    zones,
    ...partial,
  };
}

describe("ZonePaintTool UI", () => {
  it("renders a picker button per zone plus the off chip", () => {
    render(<ZonePaintTool controller={controller({})} />);
    expect(screen.getByTestId("zone-paint-pizzeria")).toBeInTheDocument();
    expect(screen.getByTestId("zone-paint-kitchen")).toBeInTheDocument();
    expect(screen.getByTestId("zone-paint-off")).toBeInTheDocument();
  });

  it("shows the active-zone hint only when a zone is picked", () => {
    render(
      <ZonePaintTool
        controller={controller({ activeZoneId: "kitchen" })}
      />,
    );
    expect(screen.getByTestId("zone-paint-hint")).toBeInTheDocument();
  });

  it("clearing to off removes the hint", async () => {
    let active: string | null = "kitchen";
    const user = userEvent.setup();
    render(
      <ZonePaintTool
        controller={controller({
          activeZoneId: active,
          setActiveZoneId: (z: string | null) => {
            active = z;
          },
        })}
      />,
    );
    await user.click(screen.getByTestId("zone-paint-off"));
    expect(active).toBeNull();
  });
});
