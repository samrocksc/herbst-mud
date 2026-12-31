import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MapEditPage } from "./MapEditPage";
import type { Room } from "./types";

const { useRoomsMock, showToastMock, updateRoomAsyncMock } = vi.hoisted(() => ({
  useRoomsMock: vi.fn(),
  showToastMock: vi.fn(),
  updateRoomAsyncMock: vi.fn(),
}));

vi.mock("../../hooks/useRooms", () => ({ useRooms: useRoomsMock }));
vi.mock("../Toast", () => ({ showToast: showToastMock }));
vi.mock("../../hooks/useZones", () => ({ useZones: () => ({ zones: [], isLoading: false }) }));
vi.mock("./RoomOccupants", () => ({ RoomOccupants: () => <div data-testid="room-occupants-mock" /> }));

const room1419: Room = {
  id: 1419,
  name: "Pizzeria Front",
  description: "Entry hall.",
  isStartingRoom: false,
  isRootRoom: false,
  exits: { north: 1420 },
  atmosphere: "air",
  posZ: 3,
  version: 7,
  zoneIds: ["denriques_pizzeria"],
};

const room1420: Room = {
  id: 1420,
  name: "The Kitchen",
  description: "Hot.",
  isStartingRoom: false,
  isRootRoom: false,
  exits: {},
  posZ: 3,
  version: 2,
};

const mockRoomsState = (rooms: Room[] = [room1419, room1420], isLoading = false) =>
  useRoomsMock.mockReturnValue({
    rooms,
    isLoading,
    isError: false,
    error: null,
    updateRoomAsync: updateRoomAsyncMock,
    isUpdating: false,
    createBidirectionalExit: vi.fn(),
    removeBidirectionalExit: vi.fn(),
  });

const onNavigateBack = vi.fn();

const renderPage = (overrides: Partial<React.ComponentProps<typeof MapEditPage>> = {}) =>
  render(<MapEditPage roomIdRaw="1419" onNavigateBack={onNavigateBack} {...overrides} />);

beforeEach(() => {
  onNavigateBack.mockReset();
  showToastMock.mockReset();
  updateRoomAsyncMock.mockReset();
  mockRoomsState();
});

describe("MapEditPage — routed room edit (TASK-020)", () => {
  describe("deep-link load by id", () => {
    it("loads the room keyed by the URL id straight into the editor", () => {
      renderPage();
      expect(screen.getByRole("heading", { name: "Edit Room" })).toBeInTheDocument();
      expect(screen.getByText("Edit Room — Pizzeria Front (#1419)")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Pizzeria Front")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Entry hall.")).toBeInTheDocument();
      expect(screen.getByText("Pizzeria Front (#1419)")).toBeInTheDocument();
      expect(screen.getByText(/Floor 3 · version 7/)).toBeInTheDocument();
      expect(screen.getByText(/deep-linkable/)).toBeInTheDocument();
    });

    it("renders the World ▸ Floor origin crumbs for the room's floor", () => {
      renderPage();
      expect(screen.getByRole("button", { name: "World" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Floor 3" })).toBeInTheDocument();
    });

    it("shows a loading state while rooms load", () => {
      mockRoomsState([room1419, room1420], true);
      renderPage();
      expect(screen.getByText(/Loading room #1419/)).toBeInTheDocument();
      expect(onNavigateBack).not.toHaveBeenCalled();
    });

    it("renders the occupants section under the editor (ticket #467)", () => {
      renderPage();
      expect(screen.getByTestId("room-occupants-mock")).toBeInTheDocument();
    });
  });

  describe("invalid / unknown ids", () => {
    it("non-numeric id renders the inline error, not a crash", () => {
      renderPage({ roomIdRaw: "banana" });
      expect(screen.getByText(/Invalid room id/)).toBeInTheDocument();
      expect(screen.queryByText(/Edit Room — /)).not.toBeInTheDocument();
    });

    it("unknown numeric id renders the inline not-found error", () => {
      renderPage({ roomIdRaw: "9999" });
      expect(screen.getByText(/Room #9999 was not found/)).toBeInTheDocument();
      expect(screen.queryByText(/Edit Room — /)).not.toBeInTheDocument();
    });

    it("does not render the occupants section for an unknown room", () => {
      renderPage({ roomIdRaw: "9999" });
      expect(screen.queryByTestId("room-occupants-mock")).not.toBeInTheDocument();
    });
  });

  describe("Save — version-guarded PUT and return", () => {
    it("saves via updateRoomAsync and returns to the map with the room selected", async () => {
      updateRoomAsyncMock.mockResolvedValueOnce({});
      renderPage();
      fireEvent.change(screen.getByDisplayValue("Pizzeria Front"), { target: { value: "Renamed Front" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(updateRoomAsyncMock).toHaveBeenCalledTimes(1));
      const call = updateRoomAsyncMock.mock.calls[0][0];
      expect(call.id).toBe(1419);
      expect(call.update).toMatchObject({
        name: "Renamed Front",
        posZ: 3,
        version: 7,
        zoneIds: ["denriques_pizzeria"],
      });
      expect(onNavigateBack).toHaveBeenCalledWith({ room: 1419, floor: 3 });
      expect(showToastMock).toHaveBeenCalledWith("Room updated", "success");
    });

    it("reads the live version from the rooms cache, not the mount snapshot", async () => {
      mockRoomsState([{ ...room1419, version: 9 }, room1420]);
      updateRoomAsyncMock.mockResolvedValueOnce({});
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(updateRoomAsyncMock).toHaveBeenCalledTimes(1));
      expect(updateRoomAsyncMock.mock.calls[0][0].update.version).toBe(9);
    });

    it("a failed (stale-version 409) save surfaces the inline error and stays on the page", async () => {
      updateRoomAsyncMock.mockRejectedValueOnce(new Error("version conflict: expected 7, found 8"));
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      expect(await screen.findByText(/version conflict/)).toBeInTheDocument();
      expect(onNavigateBack).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeEnabled());
    });

    it("returns to the floor the room now lives on after a posZ edit", async () => {
      updateRoomAsyncMock.mockResolvedValueOnce({});
      renderPage();
      fireEvent.change(screen.getByDisplayValue("3"), { target: { value: "1" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(onNavigateBack).toHaveBeenCalledWith({ room: 1419, floor: 1 }));
    });
  });

  describe("Cancel — clean and dirty", () => {
    it("Cancel without changes returns to the map with room + floor immediately", () => {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(onNavigateBack).toHaveBeenCalledWith({ room: 1419, floor: 3 });
      expect(screen.queryByRole("heading", { name: "Discard changes?" })).not.toBeInTheDocument();
    });

    it("origin floor param wins for the return when provided", () => {
      renderPage({ returnFloor: 1 });
      expect(screen.getByRole("button", { name: "Floor 1" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(onNavigateBack).toHaveBeenCalledWith({ room: 1419, floor: 1 });
    });

    it("Cancel with dirty fields prompts the confirm; discarding returns without saving", () => {
      renderPage();
      fireEvent.change(screen.getByDisplayValue("Pizzeria Front"), { target: { value: "Dirty Name" } });
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.getByRole("heading", { name: "Discard changes?" })).toBeInTheDocument();
      expect(updateRoomAsyncMock).not.toHaveBeenCalled();
      expect(onNavigateBack).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
      expect(onNavigateBack).toHaveBeenCalledWith({ room: 1419, floor: 3 });
    });

    it("the confirm's keep-editing choice stays on the page", () => {
      renderPage();
      fireEvent.change(screen.getByDisplayValue("Pizzeria Front"), { target: { value: "Dirty Name" } });
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
      expect(onNavigateBack).not.toHaveBeenCalled();
      expect(screen.queryByRole("heading", { name: "Discard changes?" })).not.toBeInTheDocument();
    });
  });

  describe("breadcrumb / back navigation", () => {
    it("Back to map with dirty fields prompts; discard returns with the room selected", () => {
      renderPage();
      fireEvent.change(screen.getByDisplayValue("Pizzeria Front"), { target: { value: "Dirty Name" } });
      fireEvent.click(screen.getByRole("button", { name: /Back to map/ }));
      expect(screen.getByRole("heading", { name: "Discard changes?" })).toBeInTheDocument();
      expect(onNavigateBack).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Discard changes" }));
      expect(onNavigateBack).toHaveBeenCalledWith({ room: 1419, floor: 3 });
    });

    it("Floor crumb abandons the edit without a room selection", () => {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Floor 3" }));
      expect(onNavigateBack).toHaveBeenCalledWith({ floor: 3 });
    });

    it("World crumb abandons the edit entirely", () => {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "World" }));
      expect(onNavigateBack).toHaveBeenCalledWith({});
    });
  });
});

describe("mobile-first room editing layout (TASK-029)", () => {
  it("the Save/Cancel action bar is sticky on <lg and static on desktop", () => {
    renderPage();
    const bar = screen.getByRole("button", { name: "Save" }).closest("div");
    expect(bar).toHaveClass("sticky", "bottom-0", "lg:static");
  });

  it("Save/Cancel are touch-sized (≥44px) and fill the mobile bar", () => {
    renderPage();
    const save = screen.getByRole("button", { name: "Save" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(save).toHaveClass("max-lg:min-h-[44px]", "max-lg:grow");
    expect(cancel).toHaveClass("max-lg:min-h-[44px]", "max-lg:grow");
  });

  it("the form card is full-width below lg and keeps the 720px column on desktop", () => {
    const { container } = renderPage();
    const section = container.querySelector("section");
    expect(section).toHaveClass("w-full", "lg:max-w-[720px]", "lg:mx-auto");
  });

  it("the page container is full-width with tighter mobile padding", () => {
    const { container } = renderPage();
    const root = container.firstElementChild;
    expect(root).toHaveClass("w-full", "p-3", "lg:p-4");
  });

  it("inputs, selects and textareas grow to touch height below lg (scoped variant)", () => {
    renderPage();
    const fieldsDiv = screen.getByDisplayValue("Pizzeria Front").closest("div.px-4.pb-4");
    expect(fieldsDiv).not.toBeNull();
    expect(fieldsDiv).toHaveClass("max-lg:[&_input:not([type='checkbox'])]:min-h-[44px]");
    expect(fieldsDiv).toHaveClass("max-lg:[&_select]:min-h-[44px]");
    expect(fieldsDiv).toHaveClass("max-lg:[&_textarea]:min-h-[96px]");
  });

  it("Back to map restores floor + selection (mobile path, unchanged contract)", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Back to map/ }));
    expect(onNavigateBack).toHaveBeenCalledWith({ room: 1419, floor: 3 });
  });
});
