import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { RoomOccupants } from "./RoomOccupants";
import type { NPCInstance } from "../../hooks/useNPCInstances";
import type { Character } from "../../hooks/useCharacters";

const {
  useNPCInstancesMock,
  useCharactersInRoomMock,
  useNPCTemplatesMock,
  spawnMutateMock,
  showToastMock,
  currentWorldMock,
} = vi.hoisted(() => ({
  useNPCInstancesMock: vi.fn(),
  useCharactersInRoomMock: vi.fn(),
  useNPCTemplatesMock: vi.fn(),
  spawnMutateMock: vi.fn(),
  showToastMock: vi.fn(),
  currentWorldMock: vi.fn(() => "2"),
}));

vi.mock("../../hooks/useNPCInstances", () => ({
  useNPCInstances: useNPCInstancesMock,
  useSpawnNPCInstance: () => ({ mutate: spawnMutateMock, isPending: false }),
}));
vi.mock("../../hooks/useCharactersInRoom", () => ({ useCharactersInRoom: useCharactersInRoomMock }));
vi.mock("../../hooks/useNPCTemplates", () => ({ useNPCTemplates: useNPCTemplatesMock }));
vi.mock("../../contexts/WorldStoreContext", () => ({
  useWorldStore: () => ({ currentWorld: currentWorldMock(), setWorld: vi.fn() }),
}));
vi.mock("../Toast", () => ({ showToast: showToastMock }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children }: { to: string; params?: Record<string, string | number>; children?: ReactNode }) => (
    <a
      data-to={to}
      href={to.replace(/\$([A-Za-z]+)/g, (_match, key: string) => String(params?.[key] ?? `$${key}`))}
    >
      {children}
    </a>
  ),
}));

const npcInstance: NPCInstance = {
  id: 501,
  name: "Guild Recruiter",
  npc_template_id: "guild_recruiter",
  instance_number: 1,
  room_id: 1419,
  starting_room_id: 1419,
  level: 5,
  race: "human",
  hitpoints: 100,
  max_hitpoints: 100,
  stamina: 50,
  max_stamina: 50,
  mana: 25,
  max_mana: 25,
  isNPC: true,
  is_instance: true,
};

const characterBase: Character = {
  id: 9,
  name: "Sam",
  isNPC: false,
  currentRoomId: 1419,
  startingRoomId: 1419,
  respawnRoomId: 1419,
  is_admin: false,
  is_immortal: false,
  is_test: false,
  currentWorld: "2",
  hitpoints: 50,
  max_hitpoints: 50,
  stamina: 30,
  max_stamina: 30,
  mana: 10,
  max_mana: 10,
  race: "human",
  class: "warrior",
  gender: "male",
  description: "",
  level: 3,
  xp: 0,
  gold_credits: 0,
  strength: 10,
  dexterity: 10,
  constitution: 10,
  intelligence: 10,
  wisdom: 10,
  charisma: 10,
  lastSeenAt: null,
};

const npcRow: Character = { ...characterBase, id: 12, name: "Template Row", isNPC: true };

const templatesState = () => ({
  data: [{ id: "guild_recruiter", name: "Guild Recruiter Template", world_id: "2" }],
  isLoading: false,
  isError: false,
  error: null,
});

const instancesState = (instances: NPCInstance[] = [npcInstance], isLoading = false, isError = false) => ({
  data: instances,
  isLoading,
  isError,
  error: null,
});

const charactersState = (characters: Character[] = [characterBase, npcRow], isLoading = false, isError = false) => ({
  data: characters,
  isLoading,
  isError,
  error: null,
});

const renderSection = () => render(<RoomOccupants roomId={1419} />);

beforeEach(() => {
  useNPCInstancesMock.mockReset();
  useCharactersInRoomMock.mockReset();
  useNPCTemplatesMock.mockReset();
  spawnMutateMock.mockReset();
  showToastMock.mockReset();
  currentWorldMock.mockReturnValue("2");
  useNPCTemplatesMock.mockReturnValue(templatesState());
  useNPCInstancesMock.mockReturnValue(instancesState());
  useCharactersInRoomMock.mockReturnValue(charactersState());
});

describe("RoomOccupants — room edit occupants (ticket #467)", () => {
  describe("occupants list", () => {
    it("lists NPC occupants with a kind badge, template name and instance link", () => {
      renderSection();
      const link = screen.getByRole("link", { name: "Guild Recruiter" });
      expect(link).toHaveAttribute("href", "/npcs/guild_recruiter/instances/501");
      expect(screen.getByText("Guild Recruiter Template")).toBeInTheDocument();
      expect(screen.getByText("NPC")).toBeInTheDocument();
      // NPC-shaped characters from /characters are excluded from the player list.
      expect(screen.queryByText("Template Row")).not.toBeInTheDocument();
      expect(screen.getByText("Sam")).toBeInTheDocument();
      expect(screen.getByText("Player")).toBeInTheDocument();
    });

    it("shows the empty state when nobody is in the room", () => {
      useNPCInstancesMock.mockReturnValue(instancesState([]));
      useCharactersInRoomMock.mockReturnValue(charactersState([]));
      renderSection();
      expect(screen.getByText("Nobody is in this room.")).toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
    });

    it("shows a loading state while occupants load", () => {
      useNPCInstancesMock.mockReturnValue(instancesState([], true));
      useCharactersInRoomMock.mockReturnValue(charactersState([], true));
      renderSection();
      expect(screen.getByText("Loading occupants…")).toBeInTheDocument();
      expect(screen.queryByText("Nobody is in this room.")).not.toBeInTheDocument();
    });

    it("shows an error state when an occupants query fails", () => {
      useCharactersInRoomMock.mockReturnValue({
        data: undefined,
        isLoading: false,
        isError: true,
        error: new Error("boom"),
      });
      renderSection();
      expect(screen.getByText("Failed to load occupants.")).toBeInTheDocument();
    });
  });

  describe("spawn NPC flow", () => {
    it("posts the picked template, room and active world, then toasts success", async () => {
      spawnMutateMock.mockImplementationOnce(
        (_input: unknown, opts: { onSuccess: (created: NPCInstance) => void }) => {
          opts.onSuccess(npcInstance);
        },
      );
      renderSection();
      fireEvent.click(screen.getByRole("button", { name: "Spawn NPC" }));
      expect(screen.getByTestId("spawn-picker")).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("NPC template"), { target: { value: "guild_recruiter" } });
      fireEvent.click(screen.getByRole("button", { name: "Spawn" }));
      await waitFor(() => expect(spawnMutateMock).toHaveBeenCalledTimes(1));
      expect(spawnMutateMock.mock.calls[0][0]).toEqual({
        template_id: "guild_recruiter",
        room_id: 1419,
        world_id: "2",
      });
      expect(showToastMock).toHaveBeenCalledWith("Guild Recruiter spawned into the room", "success");
    });

    it("keeps the Spawn button disabled until a template is picked", async () => {
      renderSection();
      fireEvent.click(screen.getByRole("button", { name: "Spawn NPC" }));
      expect(screen.getByRole("button", { name: "Spawn" })).toBeDisabled();
    });

    it("toasts the error message when spawning fails", async () => {
      spawnMutateMock.mockImplementationOnce(
        (_input: unknown, opts: { onError: (err: Error) => void }) => {
          opts.onError(new Error("template not found"));
        },
      );
      renderSection();
      fireEvent.click(screen.getByRole("button", { name: "Spawn NPC" }));
      fireEvent.change(screen.getByLabelText("NPC template"), { target: { value: "guild_recruiter" } });
      fireEvent.click(screen.getByRole("button", { name: "Spawn" }));
      await waitFor(() => expect(spawnMutateMock).toHaveBeenCalledTimes(1));
      expect(showToastMock).toHaveBeenCalledWith("template not found", "error");
    });

    it("maps an unpicked world (default) to world 1 for the spawn call", async () => {
      currentWorldMock.mockReturnValue("default");
      spawnMutateMock.mockImplementationOnce(
        (_input: unknown, opts: { onSuccess: (created: NPCInstance) => void }) => {
          opts.onSuccess(npcInstance);
        },
      );
      renderSection();
      fireEvent.click(screen.getByRole("button", { name: "Spawn NPC" }));
      fireEvent.change(screen.getByLabelText("NPC template"), { target: { value: "guild_recruiter" } });
      fireEvent.click(screen.getByRole("button", { name: "Spawn" }));
      await waitFor(() => expect(spawnMutateMock).toHaveBeenCalledTimes(1));
      expect(spawnMutateMock.mock.calls[0][0]).toMatchObject({ world_id: "1", room_id: 1419 });
    });
  });
});
