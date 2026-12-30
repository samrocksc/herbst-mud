import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ZonesPanel } from "./ZonesPanel";

// ZonesPanel pulls its data through hooks; the panel-level world context and
// rooms query are not injectable, so the hook modules are mocked wholesale.
const zoneMocks = vi.hoisted(() => ({
  createZone: vi.fn().mockResolvedValue(undefined),
  updateZoneAsync: vi.fn().mockResolvedValue(undefined),
  deleteZone: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../hooks/useZones", () => ({
  useZones: () => ({
    zones: [
      {
        id: "pizzeria_kitchen",
        world_id: "2",
        name: "The Kitchen",
        min_level: 1,
        combat_policy: "no_combat",
      },
      {
        id: "denriques_pizzeria",
        world_id: "2",
        name: "Denriques Pizzeria",
        min_level: 1,
        combat_policy: "free",
        required_faction: 7,
      },
    ],
    isLoading: false,
    createZone: zoneMocks.createZone,
    createZoneAsync: vi.fn(),
    updateZoneAsync: zoneMocks.updateZoneAsync,
    isCreating: false,
    isUpdating: false,
    deleteZone: zoneMocks.deleteZone,
    isDeleting: false,
  }),
  useZoneRooms: () => ({
    rooms: [],
    isLoading: false,
    addRooms: vi.fn(),
    isAdding: false,
    removeRoom: vi.fn(),
    isRemoving: false,
  }),
}));

vi.mock("../../hooks/useRooms", () => ({
  useRooms: () => ({ rooms: [{ id: 1418, name: "Dining Floor" }] }),
}));

vi.mock("../../hooks/useFactions", () => ({
  useFactions: () => ({
    factions: [
      { id: 7, name: "ooze_surfers", display_name: "Ooze Surfers" },
      { id: 9, name: "rat_kings", display_name: "Rat Kings" },
    ],
    isLoading: false,
  }),
}));

function openPanel() {
  render(<ZonesPanel />);
  fireEvent.click(screen.getByText("Zones").closest("button")!);
}

describe("ZonesPanel combat controls", () => {
  it("passes combat_policy and required_faction through zone creation", async () => {
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "+ New zone" }));

    // Textboxes in the create form: ID, Name, Description, faction search.
    const textboxes = screen.getAllByRole("textbox");
    fireEvent.change(textboxes[1], { target: { value: "Denrique's Backroom" } });
    fireEvent.change(screen.getByLabelText("Combat policy"), {
      target: { value: "no_combat" },
    });

    const factionInput = screen.getByLabelText("Required faction");
    fireEvent.focus(factionInput);
    fireEvent.click(screen.getByRole("option", { name: /Ooze Surfers \(7\)/ }));

    fireEvent.click(screen.getByRole("button", { name: "Create zone" }));

    await waitFor(() =>
      expect(zoneMocks.createZone).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Denrique's Backroom",
          combat_policy: "no_combat",
          required_faction: 7,
        }),
      ),
    );
  });

  it("flags a no_combat zone with a chip and saves policy changes from the row editor", async () => {
    openPanel();
    expect(screen.getByText("🚫 no_combat")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /The Kitchen \(/ }));
    fireEvent.change(screen.getByLabelText("Combat policy for The Kitchen"), {
      target: { value: "free" },
    });

    await waitFor(() =>
      expect(zoneMocks.updateZoneAsync).toHaveBeenCalledWith({
        id: "pizzeria_kitchen",
        update: { combat_policy: "free" },
      }),
    );
  });

  it("picks a required faction from searchable options and clears it back via the open entry", async () => {
    openPanel();
    // The gated zone shows the faction lock chip in its collapsed header.
    expect(screen.getByText(/Ooze Surfers/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Denriques Pizzeria \(/ }));
    const factionInput = screen.getByLabelText("Required faction") as HTMLInputElement;
    expect(factionInput.value).toBe("Ooze Surfers (7)");

    fireEvent.focus(factionInput);
    fireEvent.click(screen.getByRole("option", { name: /Rat Kings \(9\)/ }));
    await waitFor(() =>
      expect(zoneMocks.updateZoneAsync).toHaveBeenCalledWith({
        id: "denriques_pizzeria",
        update: { required_faction: 9 },
      }),
    );

    fireEvent.focus(factionInput);
    fireEvent.click(screen.getByRole("option", { name: /No faction requirement/ }));
    await waitFor(() =>
      expect(zoneMocks.updateZoneAsync).toHaveBeenCalledWith({
        id: "denriques_pizzeria",
        update: { required_faction: 0 },
      }),
    );
  });
});
