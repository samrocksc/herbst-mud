import type { Room } from "./types";

/** ADR-0008: a room is an enclosure when the rooms list carries children that name it as parent. */
export function isEnclosure(room: Room, childCountById: ReadonlyMap<number, number>): boolean {
  return (childCountById.get(room.id) ?? 0) > 0;
}

/**
 * TASK-018 (Sam's binding decision): the light-pink enclosure visual applies
 * ONLY to the Chef's Guild enclosure — identified by name so the rule stays
 * content-agnostic (no hardcoded world/room id from the pilot). The pink is
 * an enclosure visual, not a faction-gate visual; the room must actually own
 * interior rooms to qualify.
 */
export function isChefGuildEnclosure(room: Room, childCountById: ReadonlyMap<number, number>): boolean {
  return /chef'?s?\s+guild/i.test(room.name) && isEnclosure(room, childCountById);
}

/** Count of direct interior rooms per enclosure room (parent_room_id link). */
export function childCountById(rooms: ReadonlyArray<Room>): ReadonlyMap<number, number> {
  const counts = new Map<number, number>();
  for (const room of rooms) {
    if (room.parent_room_id == null) continue;
    counts.set(room.parent_room_id, (counts.get(room.parent_room_id) ?? 0) + 1);
  }
  return counts;
}

/**
 * The drill chain for an enclosure id, outermost → innermost, walking
 * parent_room_id upward (v1 allows at most two enclosure levels, so the
 * walk is short and its visited guard only guards corrupt data).
 */
export function drillStackFor(
  rooms: ReadonlyArray<Room>,
  innermostId: number | null,
): Room[] {
  if (innermostId == null) return [];
  const roomsById = new Map(rooms.map((room) => [room.id, room]));
  const stack: Room[] = [];
  const visited = new Set<number>();
  let current = roomsById.get(innermostId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    stack.unshift(current);
    current = current.parent_room_id != null ? roomsById.get(current.parent_room_id) : undefined;
  }
  return stack;
}

/**
 * Connect tool scope (ADR-0008 + TASK-018 scope 4): inside an enclosure,
 * link targets are limited to the enclosure's interior rooms plus the
 * entry room itself (the door-room convention: interior→outside links are
 * legal only toward the entry).
 */
export function connectScopeFor(
  enclosureRoom: Room,
  interiorRooms: ReadonlyArray<Room>,
): { rooms: Room[]; label: string } {
  return {
    rooms: [...interiorRooms, enclosureRoom],
    label: `Inside ${enclosureRoom.name} — targets are limited to this enclosure's interior rooms plus the entry room (door-room convention; the server refuses other crossings with 409)`,
  };
}
