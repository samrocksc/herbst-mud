import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MapToolbar } from "./MapToolbar";

function renderToolbar(overrides: Partial<Parameters<typeof MapToolbar>[0]> = {}) {
  const props = {
    currentZLevel: 0,
    zLevels: [0],
    zoom: 1,
    onZoom: vi.fn(),
    onGoToFloor: vi.fn(),
    onAddFloor: vi.fn(),
    onDeleteFloor: vi.fn(),
    ...overrides,
  };
  render(<MapToolbar {...props} />);
  return props;
}

describe("MapToolbar", () => {
  it("hides the + add menu when neither action handler is wired", () => {
    renderToolbar();
    expect(screen.queryByRole("button", { name: "Add room or connect rooms" })).toBeNull();
  });

  it("opens the + menu offering New Room and Connect Rooms", () => {
    renderToolbar({ onNewRoom: vi.fn(), onConnectRooms: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Add room or connect rooms" }));
    expect(screen.getByRole("button", { name: /New Room/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Connect Rooms/ })).toBeTruthy();
  });

  it("fires the New Room handler and closes the menu on pick", () => {
    const onNewRoom = vi.fn();
    const onConnectRooms = vi.fn();
    renderToolbar({ onNewRoom, onConnectRooms });
    fireEvent.click(screen.getByRole("button", { name: "Add room or connect rooms" }));
    fireEvent.click(screen.getByRole("button", { name: /New Room/ }));
    expect(onNewRoom).toHaveBeenCalledTimes(1);
    expect(onConnectRooms).not.toHaveBeenCalled();
    // The menu closes after a pick; the + control stays.
    expect(screen.queryByRole("button", { name: /Connect Rooms/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Add room or connect rooms" })).toBeTruthy();
  });

  it("routes the Connect Rooms entry to the connect handler", () => {
    const onConnectRooms = vi.fn();
    renderToolbar({ onConnectRooms });
    fireEvent.click(screen.getByRole("button", { name: "Add room or connect rooms" }));
    fireEvent.click(screen.getByRole("button", { name: /Connect Rooms/ }));
    expect(onConnectRooms).toHaveBeenCalledTimes(1);
  });
});
