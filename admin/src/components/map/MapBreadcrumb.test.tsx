/**
 * TASK-018 — breadcrumb `World ▸ Floor ▸ [Enclosure ▸ interior]` in the map
 * header. Segments jump back up the drill stack without a reload; the
 * trailing "⬅ Back" button pops one level (or returns to the floor at the
 * outermost enclosure, per the binding "⬅ Back to floor" label).
 *
 * Queries target accessible names (aria-labels) — text matchers would also
 * hit the wrapping strip, whose textContent contains every segment.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MapBreadcrumb } from "./MapBreadcrumb";
import type { Room } from "./types";

const pizzeria: Room = { id: 1418, name: "Denrique's Pizzeria", description: "", exits: {}, posZ: 1 };
const guild: Room = { id: 1421, name: "The Pizza Chef's Guild", description: "", exits: {}, posZ: 1, parent_room_id: 1418 };

function renderCrumb(drillStack: Room[] = [], onExitToIndexFn = vi.fn(), worldLabel = "Ooze Surfers") {
  return {
    onExitToIndex: onExitToIndexFn,
    ...render(
      <MapBreadcrumb worldLabel={worldLabel} currentZLevel={1} drillStack={drillStack} onExitToIndex={onExitToIndexFn} />,
    ),
  };
}

describe("MapBreadcrumb (TASK-018)", () => {
  it("renders the World and Floor segments on the floor view", () => {
    renderCrumb();
    expect(screen.getByRole("button", { name: "Back to world view" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to floor +1" })).toBeInTheDocument();
  });

  it("renders the Enclosure ▸ interior chain one level deep with the Back-to-floor label", () => {
    renderCrumb([pizzeria]);
    expect(screen.getByTestId("breadcrumb-enclosure")).toHaveTextContent("Denrique's Pizzeria");
    expect(screen.getAllByText(/▸ interior/).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "⬅ Back to floor" })).toBeInTheDocument();
    // Non-current stack segments are clickable jumps (here: the only one is
    // current, so no segment button is rendered at depth 1).
    expect(screen.getAllByRole("button").length).toBe(3);
  });

  it("renders a nested stack with a Back to {parent} label", () => {
    renderCrumb([pizzeria, guild]);
    // Only the CURRENT (innermost) segment renders as text; every outer
    // segment is a jump button back up the stack.
    expect(screen.getByTestId("breadcrumb-enclosure")).toHaveTextContent("The Pizza Chef's Guild");
    expect(screen.getByRole("button", { name: "Back to Denrique's Pizzeria" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "⬅ Back to Denrique's Pizzeria" })).toBeInTheDocument();
  });

  it("clicking World or Floor clears back to the floor view", () => {
    const onExitToIndex = vi.fn();
    renderCrumb([pizzeria], onExitToIndex);
    fireEvent.click(screen.getByRole("button", { name: "Back to world view" }));
    expect(onExitToIndex).toHaveBeenCalledWith(-1);
    fireEvent.click(screen.getByRole("button", { name: "Back to floor +1" }));
    expect(onExitToIndex).toHaveBeenCalledWith(-1);
  });

  it("the Back button pops one level at depth 1 (⬅ Back to floor)", () => {
    const onExitToIndex = vi.fn();
    renderCrumb([pizzeria], onExitToIndex);
    fireEvent.click(screen.getByRole("button", { name: "⬅ Back to floor" }));
    expect(onExitToIndex).toHaveBeenCalledWith(-1);
  });

  it("nested Back pops to the parent enclosure index", () => {
    const onExitToIndex = vi.fn();
    renderCrumb([pizzeria, guild], onExitToIndex);
    fireEvent.click(screen.getByRole("button", { name: "⬅ Back to Denrique's Pizzeria" }));
    expect(onExitToIndex).toHaveBeenCalledWith(0);
  });
});
