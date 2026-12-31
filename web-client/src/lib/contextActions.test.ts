import { describe, expect, it } from "vitest";
import { contextActionSlot } from "./contextActions";

describe("contextActionSlot", () => {
  it("offers Look while out of combat", () => {
    const slot = contextActionSlot(false);
    expect(slot).toHaveLength(1);
    expect(slot[0]).toEqual({ label: "Look", command: "look", variant: "secondary" });
  });

  it("swaps the slot to Flee while combat is active", () => {
    const slot = contextActionSlot(true);
    expect(slot).toHaveLength(1);
    expect(slot[0]).toEqual({ label: "Flee", command: "flee", variant: "danger" });
  });

  it("returns a fresh readonly array in both states", () => {
    expect(contextActionSlot(false)).not.toBe(contextActionSlot(false));
    expect(contextActionSlot(true)).not.toBe(contextActionSlot(true));
    expect(contextActionSlot(false)).not.toEqual(contextActionSlot(true));
  });
});
