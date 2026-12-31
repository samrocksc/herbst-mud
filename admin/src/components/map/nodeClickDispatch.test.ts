/**
 * TASK-029 breakpoint tests for the map node click dispatch (the
 * map.index.tsx onNodeClick contract). Paint mode wins over everything
 * (navigation would kill the paint session); ≥lg keeps
 * tap → select → detail panel → "Edit Room"; below the lg breakpoint the
 * detail panel is hidden, so the tap navigates straight to the routed editor
 * through onEdit (navigateToEditRoom with the floor search riding along).
 */
import { describe, it, expect, vi } from "vitest";
import { resolveNodeClickAction } from "./nodeClickDispatch";
import type { Room } from "./types";

const dockside: Room = {
  id: 7,
  name: "Dockside",
  description: "A wet dock.",
  isStartingRoom: false,
  isRootRoom: false,
  exits: {},
  posZ: 0,
  atmosphere: "air",
  version: 1,
};

type DispatchOverrides = Partial<Parameters<typeof resolveNodeClickAction>[0]>;

function runTap(overrides: DispatchOverrides = {}) {
  const onPaint = vi.fn();
  const onSelect = vi.fn();
  const onEdit = vi.fn();
  const action = resolveNodeClickAction({
    room: dockside,
    paintActive: false,
    isDesktop: true,
    onPaint,
    onSelect,
    onEdit,
    ...overrides,
  });
  return { action, onPaint, onSelect, onEdit };
}

describe("resolveNodeClickAction — mobile-first breakpoint dispatch (TASK-029)", () => {
  it("desktop ≥lg keeps tap → select (the detail panel provides Edit Room)", () => {
    const { action, onSelect, onEdit } = runTap({ isDesktop: true });
    expect(action).toBe("select");
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(dockside);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("below the lg breakpoint the tap navigates straight to the editor", () => {
    const { action, onEdit, onSelect } = runTap({ isDesktop: false });
    expect(action).toBe("edit");
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(dockside);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    "paint mode wins at isDesktop=%s: membership toggle + feedback select, never a navigation",
    (isDesktop) => {
      const { action, onPaint, onSelect, onEdit } = runTap({ isDesktop, paintActive: true });
      expect(action).toBe("paint");
      expect(onPaint).toHaveBeenCalledWith(dockside);
      expect(onSelect).toHaveBeenCalledWith(dockside);
      expect(onEdit).not.toHaveBeenCalled();
    },
  );

  it("an unknown room id dispatches nothing", () => {
    const onPaint = vi.fn();
    const onSelect = vi.fn();
    const onEdit = vi.fn();
    const action = resolveNodeClickAction({
      room: undefined,
      paintActive: true,
      isDesktop: false,
      onPaint,
      onSelect,
      onEdit,
    });
    expect(action).toBe("none");
    expect(onPaint).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(onEdit).not.toHaveBeenCalled();
  });
});
