import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ConnectRoomsModal } from "./ConnectRoomsModal";
import { ALL_DIRECTIONS } from "./DirectionUtils";
import type { Room } from "./types";

const rooms: Room[] = [
  { id: 1, name: "Hub", description: "", isRootRoom: true, isStartingRoom: true, exits: {}, posZ: 0 },
  { id: 2, name: "Annex", description: "", exits: {}, posZ: 0 },
  { id: 3, name: "The Basement", description: "", exits: {}, posZ: -1 },
];

function renderModal(overrides: Partial<Parameters<typeof ConnectRoomsModal>[0]> = {}) {
  const onConnect = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  const props = {
    isOpen: true,
    onClose,
    rooms,
    selectedRoomId: 1,
    connecting: false,
    onConnect,
    ...overrides,
  };
  render(<ConnectRoomsModal {...props} />);
  return { onConnect, onClose };
}

/** Pick a room in the target SearchableSelect by typing and clicking its row. */
function searchPickTarget(query: string, id: number) {
  const input = screen.getByPlaceholderText(/Search target room/);
  fireEvent.change(input, { target: { value: query } });
  const rows = screen.getAllByRole("option");
  const row = rows.find((opt) => opt.textContent?.includes(`(${id})`));
  if (!row) throw new Error(`option (${id}) not rendered`);
  fireEvent.click(row);
}

describe("ConnectRoomsModal", () => {
  it("seeds the source from the selected room and lists all ten layout directions", () => {
    renderModal();
    const sourceInput = screen.getByPlaceholderText(/Search source room/) as HTMLInputElement;
    expect(sourceInput.value).toBe("Hub (1)");
    const directionSelect = screen.getByLabelText("Exit direction") as HTMLSelectElement;
    expect(directionSelect.options.length).toBe(ALL_DIRECTIONS.length);
    expect((directionSelect.options[0] as HTMLOptionElement).value).toBe("north");
    expect(Array.from(directionSelect.options).some((o) => o.value === "up")).toBe(true);
    expect(Array.from(directionSelect.options).some((o) => o.value === "down")).toBe(true);
  });

  it("connects two rooms through the searchable select and submits reciprocal by default", async () => {
    const { onConnect, onClose } = renderModal();
    searchPickTarget("annex", 2);
    fireEvent.click(screen.getByRole("button", { name: "Connect rooms" }));
    expect(onConnect).toHaveBeenCalledWith({
      sourceRoomId: 1,
      direction: "north",
      targetRoomId: 2,
      oneWay: false,
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("sends a one-way payload when the reciprocal checkbox is unchecked", () => {
    const { onConnect } = renderModal();
    searchPickTarget("annex", 2);
    fireEvent.click(screen.getByRole("checkbox", { name: /Create reciprocal exit/ }));
    fireEvent.click(screen.getByRole("button", { name: "Connect rooms" }));
    expect(onConnect).toHaveBeenCalledWith({
      sourceRoomId: 1,
      direction: "north",
      targetRoomId: 2,
      oneWay: true,
    });
  });

  it("surfaces server conflict messages inline and keeps the modal open", async () => {
    const onConnect = vi.fn().mockRejectedValue(
      new Error("exit slot already occupied: room 2 already exits north to room 3"),
    );
    renderModal({ onConnect });
    searchPickTarget("annex", 2);
    fireEvent.click(screen.getByRole("button", { name: "Connect rooms" }));
    const errorLine = await screen.findByTestId("connect-error");
    expect(errorLine.textContent).toContain("room 2 already exits north to room 3");
    // Modal stays open: the connect button is still actionable.
    expect(screen.getByRole("button", { name: "Connect rooms" })).toBeTruthy();
  });

  it("restricts targets to the source floor for cardinal directions and flags floors via u/d", async () => {
    renderModal();
    // North (cardinal): the basement on floor -1 is not offered.
    const targetInput = screen.getByPlaceholderText(/Search target room/);
    fireEvent.change(targetInput, { target: { value: "basement" } });
    expect(screen.getByText("No results")).toBeTruthy();

    // Up (vertical): every floor is offered, labeled with its floor.
    fireEvent.change(screen.getByLabelText("Exit direction"), { target: { value: "up" } });
    searchPickTarget("basement", 3);
    const indicator = await screen.findByTestId("floor-indicator");
    expect(indicator.textContent).toContain("floor -1");
    expect(indicator.textContent).toContain("floor 0");
  });
});
