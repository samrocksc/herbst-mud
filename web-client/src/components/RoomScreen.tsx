import { useState } from "react";
import { type RoomScreenPayload, type RoomCharacter, type RoomItem } from "../lib/types";
import { ActionExpand, type EntityAction } from "../ui";
import { MovePad } from "./MovePad";
import { buildPadLayout } from "../lib/padLayout";

type Props = {
  room: RoomScreenPayload;
  onTapExit: (exit: { direction: string; label: string }) => void;
  onCommand: (cmd: string) => void;
  expandedId: string | null;
  onToggleExpand: (id: string) => void;
  pendingTargets: Set<number>;
  onTogglePending: (id: number) => void;
  onConfirmAttack: (char: RoomCharacter) => void;
  /** The player's own character id — excluded from attack/trade actions. */
  selfCharacterId?: number;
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

  const characterActions = (char: RoomCharacter): EntityAction[] => {
    const actions: EntityAction[] = [];
    // A player can never target their own character: only Examine is offered.
    if (selfCharacterId != null && char.id === selfCharacterId) {
      actions.push({ label: "Examine", variant: "secondary", onClick: () => onCommand(`examine ${char.name}`) });
      return actions;
    }
    if (char.hostile) {
      if (pendingTargets.has(char.id)) {
        actions.push({ label: "Confirm", variant: "danger", onClick: () => onConfirmAttack(char), keepOpen: true });
      } else {
        actions.push({ label: "Attack", variant: "danger", onClick: () => onTogglePending(char.id), keepOpen: true });
      }
    } else {
      if (pendingTargets.has(char.id)) {
        actions.push({ label: "Confirm", variant: "danger", onClick: () => onConfirmAttack(char), keepOpen: true });
      } else {
        actions.push({ label: "Attack", variant: "danger", onClick: () => onTogglePending(char.id), keepOpen: true });
      }
      actions.push({ label: "Talk", variant: "success", onClick: () => onCommand(`talk ${char.name}`) });
      actions.push({ label: "Trade", variant: "secondary", onClick: () => onCommand(`shop ${char.name}`) });
    }
    actions.push({ label: "Examine", variant: "secondary", onClick: () => onCommand(`examine ${char.name}`) });
    return actions;
  };

  const itemActions = (item: RoomItem): EntityAction[] => {
    const actions: EntityAction[] = [
      { label: "Examine", variant: "secondary", onClick: () => onCommand(`examine ${item.name}`) },
    ];
    if (item.takeable) {
      actions.push({ label: "Take", variant: "primary", onClick: () => onCommand(`take ${item.name}`) });
    }
    return actions;
  };

  return (
    <div className="shrink-0 bg-surface border-t border-border">
      {/* Room title + description — full width */}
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

      {/* 2x2 Quadrant Grid */}
      <div className="grid grid-cols-1 grid-rows-2 gap-px bg-border">
        {/* Top Left: Characters */}
        <div className="bg-surface p-2 overflow-y-auto" style={{ maxHeight: "154px" }}>
          <div className="text-[10px] text-muted mb-1 uppercase tracking-wider">Characters</div>
          {room.characters?.length ? (
            <div className="flex gap-2 flex-wrap">
              {room.characters.map((char) => (
                <ActionExpand
                  key={char.id}
                  isOpen={expandedId === `char-${char.id}`}
                  onToggle={() => onToggleExpand(`char-${char.id}`)}
                  label={char.name}
                  triggerClassName={char.hostile ? "text-danger" : "text-foreground"}
                  actions={characterActions(char)}
                />
              ))}
            </div>
          ) : (
            <span className="text-[11px] text-muted italic">None</span>
          )}
        </div>


        {/* Bottom Left: Items */}
        <div className="bg-surface p-2 overflow-y-auto" style={{ maxHeight: "200px" }}>
          <div className="text-[10px] text-muted mb-1 uppercase tracking-wider">Items</div>
          {room.items?.length ? (
            <div className="flex gap-2 flex-wrap">
              {room.items.map((item) => (
                <ActionExpand
                  key={item.id}
                  isOpen={expandedId === `item-${item.id}`}
                  onToggle={() => onToggleExpand(`item-${item.id}`)}
                  label={item.name}
                  triggerClassName={item.takeable ? "text-success" : "text-muted"}
                  actions={itemActions(item)}
                />
              ))}
            </div>
          ) : (
            <span className="text-[11px] text-muted italic">None</span>
          )}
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
