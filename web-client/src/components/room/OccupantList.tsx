import { ActionExpand } from "../../ui";
import { characterActions, type RoomActionDeps } from "../../lib/entityActions";
import { type RoomCharacter } from "../../lib/types";

type OccupantListProps = {
  readonly occupants: readonly RoomCharacter[];
  readonly expandedId: string | null;
  readonly onToggleExpand: (id: string) => void;
  readonly pendingTargets: ReadonlySet<number>;
  readonly onTogglePending: (id: number) => void;
  readonly onConfirmAttack: (char: RoomCharacter) => void;
  readonly onCommand: (cmd: string) => void;
  readonly selfCharacterId?: number;
};

export function OccupantList({
  occupants,
  expandedId,
  onToggleExpand,
  pendingTargets,
  onTogglePending,
  onConfirmAttack,
  onCommand,
  selfCharacterId,
}: Readonly<OccupantListProps>) {
  const deps: RoomActionDeps = {
    send: onCommand,
    toggleAttackPending: onTogglePending,
    confirmAttack: onConfirmAttack,
    pendingTargets,
    selfCharacterId,
  };
  return (
    <div>
      <div className="text-[10px] text-muted mb-1 uppercase tracking-wider">Characters</div>
      {occupants.length ? (
        <div role="group" aria-label="Room occupants" className="flex gap-2 flex-wrap">
          {occupants.map((char) => (
            <ActionExpand
              key={char.id}
              isOpen={expandedId === `char-${char.id}`}
              onToggle={() => onToggleExpand(`char-${char.id}`)}
              label={char.name}
              triggerClassName={char.hostile ? "text-danger" : "text-foreground"}
              actions={characterActions(char, deps)}
            />
          ))}
        </div>
      ) : (
        <span className="text-[11px] text-muted italic">None</span>
      )}
    </div>
  );
}
