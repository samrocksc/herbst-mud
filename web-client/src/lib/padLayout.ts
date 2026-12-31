import { type RoomExit } from "./types";

export type PadSlot = Readonly<{
  direction: string;
  exit: RoomExit | null;
  enabled: boolean;
}>;

export type PadLayout = Readonly<{
  north: PadSlot;
  east: PadSlot;
  south: PadSlot;
  west: PadSlot;
  up: RoomExit | null;
  down: RoomExit | null;
  overflow: readonly RoomExit[];
}>;

const cardinals = ["north", "east", "south", "west"] as const;
const shoulders = ["up", "down"] as const;

function sameDirection(exit: RoomExit, value: string): boolean {
  return exit.direction.toLowerCase() === value;
}

export function buildPadLayout(exits: readonly RoomExit[]): PadLayout {
  const used = new Set<RoomExit>();
  const cardinalSlots = Object.fromEntries(
    cardinals.map((direction) => {
      const exit = exits.find((candidate) => sameDirection(candidate, direction));
      if (exit) used.add(exit);
      return [direction, { direction, exit: exit ?? null, enabled: exit !== undefined }];
    }),
  ) as Record<(typeof cardinals)[number], PadSlot>;

  const up = exits.find((exit) => sameDirection(exit, "up")) ?? null;
  const down = exits.find((exit) => sameDirection(exit, "down")) ?? null;
  if (up) used.add(up);
  if (down) used.add(down);

  const overflow = exits.filter((exit) => !used.has(exit));

  return {
    north: cardinalSlots.north,
    east: cardinalSlots.east,
    south: cardinalSlots.south,
    west: cardinalSlots.west,
    up,
    down,
    overflow,
  };
}

export const PAD_CARDINALS = cardinals;
export const PAD_SHOULDERS = shoulders;
