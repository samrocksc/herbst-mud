import { useState } from "react";
import { type RoomScreenPayload, type RoomCharacter } from "../lib/types";
import { buildPadLayout } from "../lib/padLayout";
import { contextActionSlot } from "../lib/contextActions";
import { MovePad } from "./MovePad";
import { OccupantList } from "./room/OccupantList";
import { ItemList } from "./room/ItemList";
import { ContextButtons } from "./room/ContextButtons";
import { RoomFooter } from "./room/RoomFooter";

type Props = {
  readonly room: RoomScreenPayload;
  readonly inCombat: boolean;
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
  inCombat,
  onTapExit,
  onCommand,
  expandedId,
  onToggleExpand,
  pendingTargets,
  onTogglePending,
  onConfirmAttack,
  selfCharacterId,
}: Readonly<Props>) {
  const [descHidden, setDescHidden] = useState(false);
  const exits = room.exits ?? [];
  const contextActions = contextActionSlot(inCombat);

  return (
    <section className="shrink-0 bg-surface border-t border-border">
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

      <RoomFooter
        leadingSlot={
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
        }
        padSlot={
          exits.length ? (
            <MovePad layout={buildPadLayout(exits)} onTapExit={onTapExit} variant="compact" />
          ) : (
            <span className="text-[11px] text-muted italic">No exits</span>
          )
        }
        trailingSlot={
          <ItemList
            items={room.items ?? []}
            expandedId={expandedId}
            onToggleExpand={onToggleExpand}
            onCommand={onCommand}
          />
        }
        contextSlot={<ContextButtons actions={contextActions} onCommand={onCommand} />}
      />
    </section>
  );
}
