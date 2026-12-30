/**
 * TASK-018 — the toolbar "+" blank-room modal inside an enclosure drill-in:
 * the title names the enclosure and the hint explains the pre-selected
 * parent_room_id (the actual parent set lives in confirmNewBlankRoom).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NewRoomModal } from "./NewRoomModal";
import type { Room } from "./types";

const pizzeria: Room = { id: 1418, name: "Denrique's Pizzeria", description: "", exits: {}, posZ: 1 };

describe("NewRoomModal — enclosure context (TASK-018)", () => {
  it("titles a plain add without an enclosure", () => {
    render(<NewRoomModal open parentRoom={null} direction={null} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText("Add Room")).toBeInTheDocument();
    expect(screen.queryByTestId("new-room-parent-hint")).toBeNull();
  });

  it("titles the inside-enclosure add and explains the pre-selected parent", () => {
    render(
      <NewRoomModal open parentRoom={null} direction={null} insideEnclosure={pizzeria} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText(/Add Room inside Denrique's Pizzeria/)).toBeInTheDocument();
    expect(screen.getByTestId("new-room-parent-hint").textContent).toContain("parent_room_id");
  });

  it("keeps the direction title when a direction is present", () => {
    render(
      <NewRoomModal open parentRoom={null} direction="north" insideEnclosure={pizzeria} onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.getByText("Add Room to the north")).toBeInTheDocument();
  });

  it("submits through onConfirm", () => {
    const onConfirm = vi.fn();
    render(<NewRoomModal open parentRoom={null} direction={null} onConfirm={onConfirm} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
