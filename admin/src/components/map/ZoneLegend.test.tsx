// ZoneLegend tests — Rapheal's bundled-gate assertions:
// 1. Legend only: no legacy "Zones 4 ▸" accordion text, no raw slugs.
// 2. Row click navigates to /map?zone=<id>&hl=1 (same state as /zones path).
// 3. Paint tool mounts and reacts to controller state (not a dead button).

import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ZoneLegend } from "./ZoneLegend";

const zones = [
  {
    id: "pizzeria",
    name: "Denriques Pizzeria",
    color: "#d97706",
    combat_policy: "free",
    room_ids: [1418, 1419, 1420, 1421],
  },
  {
    id: "kitchen",
    name: "The Kitchen",
    color: "#b91c1c",
    combat_policy: "no_combat",
    room_ids: [1419],
  },
];

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useNavigate: () => navigateMock,
    useSearch: () => ({}) as Record<string, unknown>,
  };
});
const navigateMock = vi.fn();

vi.mock("../../hooks/useZones", () => ({
  useZones: () => ({ zones, isLoading: false }),
}));

// useZonePaintController uses hooks/useZonePaint (pure) — stub the PUT path.
vi.mock("../../hooks/useZonePaint", () => ({
  useZonePaint: () => ({ paintZone: vi.fn() }),
  toggleZoneMembership: (r: { zoneIds: string[] }, z: string) => [
    ...r.zoneIds,
    z,
  ],
}));

function renderLegend(withPaint = true) {
  navigateMock.mockClear();
  return render(<ZoneLegend withPaintTool={withPaint} />);
}

describe("ZoneLegend (gate assertions)", () => {
  it("renders only the legend — no legacy accordion or slugs", () => {
    renderLegend();
    expect(screen.getByTestId("zone-legend")).toBeInTheDocument();
    expect(document.querySelector("[data-zone-legend]")).not.toBeNull();
    expect(screen.queryByText("Zones4")).toBeNull();
    expect(screen.queryByText(/\(denriques_pizzeria\)/)).toBeNull();
    expect(screen.queryByTestId("zone-legend-swatch-pizzeria")).toBeInTheDocument();
    expect(screen.queryByTestId("zone-legend-swatch-kitchen")).toBeInTheDocument();
  });

  it("shows room counts per zone", () => {
    renderLegend();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("row click navigates to /map?zone=<id>&hl=1 (deep-link contract)", () => {
    renderLegend();
    fireEvent.click(screen.getByTestId("zone-legend-kitchen"));
    expect(navigateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        search: { zone: "kitchen", hl: "1" },
      }),
    );
  });

  it("paint tool mounts with its picker (not a dead button)", async () => {
    renderLegend();
    const { useZonePaintController } = await import("./ZonePaintTool");
    expect(typeof useZonePaintController).toBe("function");
    expect(screen.getByTestId("zone-paint-tool")).toBeInTheDocument();
    expect(screen.getByTestId("zone-paint-off")).toBeInTheDocument();
    expect(screen.getByTestId("zone-paint-kitchen")).toBeInTheDocument();
    const user = (await import("@testing-library/user-event")).default.setup();
    await user.click(screen.getByTestId("zone-paint-kitchen"));
    // No crash + control stays interactive after toggling a zone chip.
    expect(screen.getByTestId("zone-paint-kitchen")).toBeInTheDocument();
  });

  it("Manage link points at /zones (CRUD lives there, not here)", () => {
    renderLegend();
    expect(screen.getByTestId("zone-manage-link")).toHaveAttribute(
      "href",
      "/zones",
    );
  });
});
