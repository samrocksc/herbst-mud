/* eslint-disable functional/prefer-immutable-types -- picker state, functional-lite */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useNPCInstances, useSpawnNPCInstance } from "../../hooks/useNPCInstances";
import { useCharactersInRoom } from "../../hooks/useCharactersInRoom";
import { useNPCTemplates } from "../../hooks/useNPCTemplates";
import { useWorldStore } from "../../contexts/WorldStoreContext";
import { Button } from "../Button";
import { showToast } from "../Toast";

type RoomOccupantsProps = Readonly<{
  /** Room being edited; occupants are fetched for its id. */
  roomId: number
}>;

/**
 * Occupants section of the room-edit page (ticket #467): lists NPC instances
 * and player characters currently in the room, and spawns NPCs from
 * world-scoped templates via POST /api/npc-instances.
 */
export function RoomOccupants({ roomId }: RoomOccupantsProps) {
  const { currentWorld } = useWorldStore();
  const instancesQuery = useNPCInstances(roomId);
  const charactersQuery = useCharactersInRoom(roomId);
  const templatesQuery = useNPCTemplates();
  const spawn = useSpawnNPCInstance();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [templateId, setTemplateId] = useState("");

  const instances = instancesQuery.data ?? [];
  const players = (charactersQuery.data ?? []).filter((character) => !character.isNPC);
  const isLoading = instancesQuery.isLoading || charactersQuery.isLoading;
  const isError = instancesQuery.isError || charactersQuery.isError;
  const canRenderList = !isLoading && !isError && (instances.length > 0 || players.length > 0);

  const templateName = (id: string): string =>
    templatesQuery.data?.find((template) => template.id === id)?.name ?? id;

  const handleSpawn = () => {
    if (!templateId) return;
    // "default" is the initial localStorage value before a world is picked;
    // map it to world 1 (herbst-mud) like useCharacters does.
    const worldId = currentWorld === "default" ? "1" : currentWorld;
    spawn.mutate(
      { template_id: templateId, room_id: roomId, world_id: worldId },
      {
        onSuccess: (created) => {
          showToast(`${created.name} spawned into the room`, "success");
          setTemplateId("");
          setPickerOpen(false);
        },
        onError: (err) => {
          showToast(err instanceof Error ? err.message : "Failed to spawn NPC", "error");
        },
      },
    );
  };

  return (
    <section
      aria-label="Occupants"
      className="bg-surface border border-border rounded-lg w-full lg:max-w-[720px] lg:mx-auto"
    >
      <div className="px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-base font-semibold text-text">Occupants</h2>
          <Button variant="secondary" size="sm" onClick={() => setPickerOpen((open) => !open)}>
            {pickerOpen ? "Close picker" : "Spawn NPC"}
          </Button>
        </div>

        {pickerOpen && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 mt-3" data-testid="spawn-picker">
            <select
              aria-label="NPC template"
              className="grow border border-border rounded px-2 py-1.5 bg-surface text-sm text-text max-sm:min-h-[44px]"
              value={templateId}
              onChange={(event) => setTemplateId(event.target.value)}
            >
              <option value="">Choose a template…</option>
              {(templatesQuery.data ?? []).map((template) => (
                <option key={template.id} value={template.id}>{template.name}</option>
              ))}
            </select>
            <Button size="sm" onClick={handleSpawn} disabled={!templateId || spawn.isPending}>
              {spawn.isPending ? "Spawning…" : "Spawn"}
            </Button>
          </div>
        )}

        {isLoading && <p className="text-text-muted text-sm mt-3">Loading occupants…</p>}
        {isError && <p className="text-danger text-sm mt-3">Failed to load occupants.</p>}
        {!isLoading && !isError && !canRenderList && (
          <p className="text-text-muted text-sm mt-3">Nobody is in this room.</p>
        )}

        {canRenderList && (
          <ul className="mt-3 mb-0 p-0 list-none space-y-1.5">
            {instances.map((instance) => (
              <li key={`npc-${instance.id}`} className="flex items-center gap-2 text-sm">
                <span className="bg-accent text-[#7c2d12] text-[10px] font-semibold rounded px-1.5 py-0.5">
                  NPC
                </span>
                <Link
                  to="/npcs/$npcId/instances/$instanceId"
                  params={{ npcId: instance.npc_template_id, instanceId: String(instance.id) }}
                  className="text-primary hover:underline"
                >
                  {instance.name}
                </Link>
                <span className="text-text-muted text-[11px]">{templateName(instance.npc_template_id)}</span>
              </li>
            ))}
            {players.map((player) => (
              <li key={`player-${player.id}`} className="flex items-center gap-2 text-sm">
                <span className="bg-primary/15 border border-primary text-primary text-[10px] font-semibold rounded px-1.5 py-0.5">
                  Player
                </span>
                <span className="text-text">{player.name}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
