import { type EntityAction } from "../ui";
import { type RoomCharacter, type RoomItem } from "./types";

/** Callbacks and read-only state the room action builders close over. */
export type RoomActionDeps = {
  readonly send: (cmd: string) => void;
  readonly toggleAttackPending: (id: number) => void;
  readonly confirmAttack: (char: RoomCharacter) => void;
  readonly pendingTargets: ReadonlySet<number>;
  /** The player's own character id — excluded from attack/talk/trade. */
  readonly selfCharacterId?: number;
};

export function characterActions(char: RoomCharacter, deps: RoomActionDeps): readonly EntityAction[] {
  const examine: EntityAction = { label: "Examine", variant: "secondary", onClick: () => deps.send(`examine ${char.name}`) };
  if (deps.selfCharacterId != null && char.id === deps.selfCharacterId) return [examine];
  const attack: EntityAction = deps.pendingTargets.has(char.id)
    ? { label: "Confirm", variant: "danger", onClick: () => deps.confirmAttack(char) }
    : { label: "Attack", variant: "danger", onClick: () => deps.toggleAttackPending(char.id), keepOpen: true };
  const social: readonly EntityAction[] = char.hostile
    ? []
    : [
        { label: "Talk", variant: "success", onClick: () => deps.send(`talk ${char.name}`) },
        { label: "Trade", variant: "secondary", onClick: () => deps.send(`shop ${char.name}`) },
      ];
  return [attack, ...social, examine];
}

export function itemActions(item: RoomItem, send: (cmd: string) => void): readonly EntityAction[] {
  const actions: EntityAction[] = [{ label: "Examine", variant: "secondary", onClick: () => send(`examine ${item.name}`) }];
  if (item.takeable) actions.push({ label: "Take", variant: "primary", onClick: () => send(`take ${item.name}`) });
  return actions;
}
