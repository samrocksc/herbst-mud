import { describe, expect, it } from "vitest";
import { characterActions, itemActions, type RoomActionDeps } from "./entityActions";
import { type EntityAction } from "../ui";
import { type RoomCharacter, type RoomItem } from "./types";

const goblin: RoomCharacter = { name: "Goblin", type: "npc", id: 1, hostile: true };
const merchant: RoomCharacter = { ...goblin, name: "Merchant", id: 5, hostile: false };
const sword: RoomItem = { id: 2, name: "Rusty Sword", takeable: true, examinable: true };

type Recorders = {
  readonly sent: string[];
  readonly toggled: number[];
  readonly confirmed: RoomCharacter[];
};

const recorders = (): Recorders => ({ sent: [], toggled: [], confirmed: [] });

const depsWith = (rec: Recorders, pending: readonly number[] = [], selfId = 99): RoomActionDeps => ({
  send: (cmd) => { rec.sent.push(cmd); },
  toggleAttackPending: (id) => { rec.toggled.push(id); },
  confirmAttack: (c) => { rec.confirmed.push(c); },
  pendingTargets: new Set(pending),
  selfCharacterId: selfId,
});

const labelsOf = (actions: readonly EntityAction[]): string[] => actions.map((a) => a.label);

describe("characterActions", () => {
  it("offers only Examine for the player's own character", () => {
    const rec = recorders();
    const actions = characterActions(goblin, depsWith(rec, [], goblin.id));
    expect(labelsOf(actions)).toStrictEqual(["Examine"]);
    actions[0]?.onClick();
    expect(rec.sent).toStrictEqual(["examine Goblin"]);
    expect(rec.toggled).toStrictEqual([]);
  });

  it("opens the attack two-step and keeps the panel open for pending confirmation", () => {
    const rec = recorders();
    const [attack, examine] = characterActions(goblin, depsWith(rec));
    expect(labelsOf([attack, examine])).toStrictEqual(["Attack", "Examine"]);
    expect(attack.variant).toBe("danger");
    expect(attack.keepOpen).toBe(true);
    attack.onClick();
    expect(rec.toggled).toStrictEqual([goblin.id]);
    expect(rec.confirmed).toStrictEqual([]);
  });

  it("collapses after Confirm fires the attack", () => {
    const rec = recorders();
    const confirm = characterActions(goblin, depsWith(rec, [goblin.id]))[0];
    expect(confirm.label).toBe("Confirm");
    expect(confirm.variant).toBe("danger");
    expect(confirm.keepOpen).toBeUndefined();
    confirm.onClick();
    expect(rec.confirmed).toStrictEqual([goblin]);
    expect(rec.toggled).toStrictEqual([]);
  });

  it("excludes talk and trade for hostile characters", () => {
    const rec = recorders();
    const actions = characterActions(goblin, depsWith(rec));
    expect(labelsOf(actions)).toStrictEqual(["Attack", "Examine"]);
  });

  it("offers attack, talk and trade for non-hostile characters", () => {
    const rec = recorders();
    const actions = characterActions(merchant, depsWith(rec));
    expect(labelsOf(actions)).toStrictEqual(["Attack", "Talk", "Trade", "Examine"]);
    actions[1].onClick();
    actions[2].onClick();
    expect(rec.sent).toStrictEqual(["talk Merchant", "shop Merchant"]);
  });

  it("keeps social actions around a pending Confirm for non-hostile characters", () => {
    const rec = recorders();
    const actions = characterActions(merchant, depsWith(rec, [merchant.id]));
    expect(labelsOf(actions)).toStrictEqual(["Confirm", "Talk", "Trade", "Examine"]);
    expect(actions[0].keepOpen).toBeUndefined();
  });
});

describe("itemActions", () => {
  it("offers Examine then Take for takeable items and collapses after Take", () => {
    const rec = recorders();
    const actions = itemActions(sword, (cmd) => { rec.sent.push(cmd); });
    expect(labelsOf(actions)).toStrictEqual(["Examine", "Take"]);
    expect(actions[1].variant).toBe("primary");
    expect(actions[1].keepOpen).toBeUndefined();
    actions[1].onClick();
    expect(rec.sent).toStrictEqual(["take Rusty Sword"]);
  });

  it("offers no Take for fixed items", () => {
    const rec = recorders();
    const anvil = { ...sword, name: "Anvil", takeable: false };
    const actions = itemActions(anvil, (cmd) => { rec.sent.push(cmd); });
    expect(labelsOf(actions)).toStrictEqual(["Examine"]);
    actions[0].onClick();
    expect(rec.sent).toStrictEqual(["examine Anvil"]);
  });
});
