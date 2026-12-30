import { describe, it, expect } from "vitest";
import {
  isChefGuildEnclosure,
  childCountById,
  drillStackFor,
  connectScopeFor,
} from "./enclosureUtils";
import type { Room } from "./types";

const entry: Room = { id: 1418, name: "Denrique's Pizzeria", description: "", exits: { south: 1419 }, posZ: 1 };
const kitchen: Room = { id: 1419, name: "The Kitchen", description: "", exits: { north: 1418 }, posZ: 1, parent_room_id: 1418 };
const guild: Room = { id: 1421, name: "The Pizza Chef's Guild", description: "", exits: {}, posZ: 1, parent_room_id: 1418 };
const realKitchen: Room = { id: 1422, name: "The REAL Kitchen", description: "", exits: { west: 1421 }, posZ: 1, parent_room_id: 1421 };

describe("childCountById", () => {
  it("counts direct interior rooms per enclosure", () => {
    const counts = childCountById([entry, kitchen, guild, realKitchen]);
    expect(counts.get(1418)).toBe(2);
    expect(counts.get(1421)).toBe(1);
    expect(counts.has(1419)).toBe(false);
    expect(counts.has(1422)).toBe(false);
  });

  it("ignores rooms without a parent", () => {
    expect(childCountById([entry]).size).toBe(0);
  });
});

// TASK-018 (Sam's binding decision): the light-pink visual applies ONLY to
// the Chef's Guild enclosure — detected by name so no world/room id is
// hardcoded, and only when it actually owns interior rooms.
describe("isChefGuildEnclosure", () => {
  it("flags only the Chef's Guild enclosure that owns children", () => {
    const rooms = [entry, kitchen, guild, realKitchen];
    const counts = childCountById(rooms);
    expect(isChefGuildEnclosure(guild, counts)).toBe(true);
    expect(isChefGuildEnclosure(entry, counts)).toBe(false);
    expect(isChefGuildEnclosure(kitchen, counts)).toBe(false);
  });

  it("does not flag a Chefs-Guild-named room without interior rooms", () => {
    expect(isChefGuildEnclosure(guild, new Map())).toBe(false);
  });

  it("accepts the apostrophe-less spelling", () => {
    const plain: Room = { ...guild, id: 9, name: "Chefs Guild" };
    expect(isChefGuildEnclosure(plain, new Map([[9, 1]]))).toBe(true);
  });
});

describe("drillStackFor", () => {
  it("walks parent_room_id upward, outermost first", () => {
    expect(drillStackFor([entry, guild, realKitchen], realKitchen.id)).toEqual([entry, guild, realKitchen]);
  });

  it("returns just the entry for a top-level enclosure", () => {
    expect(drillStackFor([entry, kitchen], 1418)).toEqual([entry]);
  });

  it("answers empty for an unknown target", () => {
    expect(drillStackFor([entry], 999)).toEqual([]);
  });
});

describe("connectScopeFor", () => {
  it("scopes the connect tool to the interior rooms plus the entry room", () => {
    const scope = connectScopeFor(entry, [kitchen, guild]);
    expect(scope.rooms).toEqual([kitchen, guild, entry]);
    expect(scope.label).toContain("Denrique's Pizzeria");
    expect(scope.label).toContain("door-room convention");
  });
});
