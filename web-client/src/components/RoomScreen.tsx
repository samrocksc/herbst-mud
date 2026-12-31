import { useState } from "react";
import { type RoomScreenPayload, type RoomCharacter } from "../lib/types";
import { MovePad } from "./MovePad";
import { OccupantList } from "./room/OccupantList";
import { ItemList } from "./room/ItemList";
import { buildPadLayout } from "../lib/padLayout";

type Props = {
  readonly room: RoomScreenPayload;
  readonly onTapExit: (exit: { direction: string; label: string }) => void;
  readonly onCommand: (cmd: string) => void;
  readonly expandedId: string | null;
  readonly onToggleExpand: (id: string) => void;
  readonly pendingTargets: ReadonlySet<number>;
  readonly onTogglePending: (id: number) => void;
  readonly onConfirmAttack: (char: RoomCharacter) => void;
  readonly selfCharacterId?: number;
};

export default function RoomScreen({
  room,
  onTapExit,
  onCommand,
  expandedId,
  onToggleExpand,
  pendingTargets,
  onTogglePending,
  onConfirmAttack,
  selfCharacterId,
}: Props) {
  const [descHidden, setDescHidden] = useState(false);

  return (
    <div className="shrink-0 bg-surface border-t border-border">
      <div className="px-3 py-2 border-b border-border">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-sm text-accent">{room.title}</h2>
          <button
            type="button"
            onClick={() => setDescHidden((v) => !v)}
            className="text-[10px] text-muted hover:text-foreground px-1"
            title={descHidden ? "Show description" : "Hide description"}
          >
            {descHidden ? "[+]" : "[-]"}
          </button>
        </div>
        {!descHidden && <p className="text-[11px] text-muted leading-relaxed">{room.description}</p>}
      </div>

      <div className="grid grid-cols-1 grid-rows-2 gap-px bg-border">
        <div className="bg-surface p-2 overflow-y-auto" style={{ maxHeight: "154px" }}>
          <OccupantList
            occupants={room.characters ?? []}
            expandedId={expandedId}
            onToggleExpand={onToggleExpand}
            pendingTargets={pendingTargets}
            onTogglePending={onTogglePending}
            onConfirmAttack={onConfirmAttack}
            onCommand={onCommand}
            selfCharacterId={selfCharacterId}
          />
        </div>

        <div className="bg-surface p-2 overflow-y-auto" style={{ maxHeight: "200px" }}>
          <ItemList
            items={room.items ?? []}
            expandedId={expandedId}
            onToggleExpand={onToggleExpand}
            onCommand={onCommand}
          />
        </div>
      </div>

      {room.exits?.length ? (
        <MovePad layout={buildPadLayout(room.exits ?? [])} onTapExit={onTapExit} />
      ) : (
        <div className="px-3 py-2 text-[11px] text-muted italic">No exits</div>
      )}
    </div>
  );
}
