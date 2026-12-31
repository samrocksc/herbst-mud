import { type EntityAction } from "../ui";

export type ContextAction = Readonly<{
  label: string;
  command: string;
  variant: NonNullable<EntityAction["variant"]>;
}>;

/** Look rests in the slot out of combat; Flee replaces it while combat is active. */
export function contextActionSlot(combatActive: boolean): readonly ContextAction[] {
  return combatActive
    ? [{ label: "Flee", command: "flee", variant: "danger" }]
    : [{ label: "Look", command: "look", variant: "secondary" }];
}
