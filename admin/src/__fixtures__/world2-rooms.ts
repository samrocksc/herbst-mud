import type { Room } from "../components/map/types";

/**
 * Live Ooze Surfers (world_id 2) topology snapshot, fetched from
 * GET /api/rooms?world_id=2 on 2026-12-04 (53 rooms across floors -1, 0, 1).
 * Source of truth for the map-layout world-2 invariant tests.
 */
export const world2Rooms: Room[] = [
  { id: 75, name: "New Room", description: "", exits: {"up":4}, posZ: -1 },
  { id: 1, name: "A Dank Ass Closet", description: "", exits: {"east":4}, isRootRoom: true, isStartingRoom: true, posZ: 0 },
  { id: 4, name: "A T-Junction", description: "", exits: {"up":8,"down":75,"east":7,"west":1,"north":5}, posZ: 0 },
  { id: 5, name: "Sewer Tunnel", description: "", exits: {}, posZ: 0 },
  { id: 6, name: "Sewer Tunnel", description: "", exits: {"north":4}, posZ: 0 },
  { id: 7, name: "Sewer Tunnel", description: "", exits: {"west":4}, posZ: 0 },
  { id: 8, name: "A dusty street.....", description: "", exits: {"down":4,"east":9,"north":11}, posZ: 1 },
  { id: 9, name: "A dusty road", description: "", exits: {"east":10,"west":8}, posZ: 1 },
  { id: 10, name: "A Dusty Road", description: "", exits: {"west":9,"south":1418}, posZ: 1 },
  { id: 11, name: "It...looks like a dump?", description: "", exits: {"north":12}, posZ: 1 },
  { id: 12, name: "There are crushed cars lining the street on both sides.", description: "", exits: {"north":14}, posZ: 1 },
  { id: 14, name: "A road", description: "", exits: {"north":79}, posZ: 1 },
  { id: 79, name: "Arch of Smashed Cars", description: "", exits: {"east":90,"north":202}, posZ: 1 },
  { id: 80, name: "Southwest Scrap Heap", description: "", exits: {"east":81,"north":85}, posZ: 1 },
  { id: 81, name: "Southeast Scrap Heap", description: "", exits: {"east":82,"west":80,"north":86}, posZ: 1 },
  { id: 82, name: "Pile of Twisted Frames", description: "", exits: {"east":83,"west":81,"north":87}, posZ: 1 },
  { id: 83, name: "North of the Heap", description: "", exits: {"east":84,"west":82,"north":88}, posZ: 1 },
  { id: 84, name: "Northwest Junk Pile", description: "", exits: {"west":83,"north":89}, posZ: 1 },
  { id: 85, name: "Western Wreck Row", description: "", exits: {"east":86,"north":90}, posZ: 1 },
  { id: 86, name: "Southern Yard Edge", description: "", exits: {"east":87,"west":85,"north":91}, posZ: 1 },
  { id: 87, name: "Central Junk Flat", description: "", exits: {"east":88,"west":86,"north":92}, posZ: 1 },
  { id: 88, name: "Eastern Flat", description: "", exits: {"east":89,"west":87,"north":93}, posZ: 1 },
  { id: 89, name: "Northeast Wreck Row", description: "", exits: {"west":88,"north":94}, posZ: 1 },
  { id: 90, name: "Archway Approach", description: "", exits: {"east":91,"west":79,"north":95}, posZ: 1 },
  { id: 91, name: "Southern Clearing", description: "", exits: {"east":92,"west":90,"north":96}, posZ: 1 },
  { id: 92, name: "Junkyard Center", description: "", exits: {"east":93,"west":91,"north":97}, posZ: 1 },
  { id: 93, name: "Eastern Clearing", description: "", exits: {"east":94,"west":92,"north":98}, posZ: 1 },
  { id: 94, name: "Far Eastern Flat", description: "", exits: {"west":93,"north":99}, posZ: 1 },
  { id: 95, name: "Northwest Clearing", description: "", exits: {"east":96,"north":100}, posZ: 1 },
  { id: 96, name: "Western Flat", description: "", exits: {"east":97,"west":95,"north":101}, posZ: 1 },
  { id: 97, name: "Northern Yard Center", description: "", exits: {"east":98,"west":96,"north":102}, posZ: 1 },
  { id: 98, name: "Eastern Heap", description: "", exits: {"east":99,"west":97,"north":103}, posZ: 1 },
  { id: 99, name: "Northeast Heap", description: "", exits: {"west":98,"north":104}, posZ: 1 },
  { id: 100, name: "Northwest Corner", description: "", exits: {"east":101}, posZ: 1 },
  { id: 101, name: "North Edge", description: "", exits: {"east":102,"west":100}, posZ: 1 },
  { id: 102, name: "Northern Center", description: "", exits: {"east":103,"west":101}, posZ: 1 },
  { id: 103, name: "Northeast Edge", description: "", exits: {"east":104,"west":102}, posZ: 1 },
  { id: 104, name: "Far Northeast Corner", description: "", exits: {"west":103}, posZ: 1 },
  { id: 202, name: "There is what looks like a neighborhood to the north...", description: "", exits: {"north":203}, posZ: 1 },
  { id: 203, name: "A paved street", description: "", exits: {"north":204}, posZ: 1 },
  { id: 204, name: "A paved street, the last of the junkyard can be seen to the east", description: "", exits: {"north":205}, posZ: 1 },
  { id: 205, name: "A paved street, to the east there are blocked off areas due to what looks like landslides.", description: "", exits: {"north":206}, posZ: 1 },
  { id: 206, name: "A paved street with collapsed roads to the east", description: "", exits: {"north":207}, posZ: 1 },
  { id: 207, name: "An old villa appears to the west with many shops in it.", description: "", exits: {"west":208,"northeast":540}, posZ: 1 },
  { id: 208, name: "Entrance to a parking lot", description: "", exits: {"east":207,"west":209}, posZ: 1 },
  { id: 209, name: "The parking lot of a strip mall", description: "", exits: {"east":208,"north":210}, posZ: 1 },
  { id: 210, name: "The parking lot of a strip mall", description: "", exits: {}, posZ: 1 },
  { id: 540, name: "A branch in the road.", description: "", exits: {"southwest":207}, posZ: 1 },
  { id: 1418, name: "Denrique's Pizzeria", description: "", exits: {"north":10,"south":1419}, posZ: 1 },
  { id: 1419, name: "The Kitchen", description: "", exits: {"north":1418,"south":1420}, posZ: 1 },
  { id: 1420, name: "The Freezer", description: "", exits: {"north":1419,"south":1421}, posZ: 1 },
  { id: 1421, name: "The Pizza Chef's Guild", description: "", exits: {"east":1422,"north":1420}, posZ: 1 },
  { id: 1422, name: "The REAL Kitchen", description: "", exits: {"west":1421}, posZ: 1 },
];

/**
 * TASK-018 (ADR-0008): the enclosure fixtures — the pizzeria block (1418–1422)
 * as it sits once its rooms are re-parented via parent_room_id. world2Rooms
 * above stays the untouched live snapshot for the flat-plane invariant tests;
 * these arrays carry the enclosure links.
 *
 * 1418 "Denrique's Pizzeria" is the enclosure ENTRY (outside plane). Its
 * children chain south: The Kitchen → The Freezer → The Pizza Chef's Guild.
 * The guild itself is an enclosure at level 2 (it owns The REAL Kitchen —
 * plus a modelled annex so the second drill level has a real lane to
 * enforce). The drill-in canvas feeds these subsets to the same
 * computeBfsLayout pipeline, so the interior invariant tests cover them.
 */
export const world2PizzeriaInterior: Room[] = [
  { id: 1419, name: "The Kitchen", description: "", exits: {"north":1418,"south":1420}, posZ: 1, parent_room_id: 1418 },
  { id: 1420, name: "The Freezer", description: "", exits: {"north":1419,"south":1421}, posZ: 1, parent_room_id: 1418 },
  { id: 1421, name: "The Pizza Chef's Guild", description: "", exits: {"east":1422,"north":1420}, posZ: 1, parent_room_id: 1418 },
];

export const world2ChefGuildInterior: Room[] = [
  { id: 1422, name: "The REAL Kitchen", description: "", exits: {"west":1421,"north":5500}, posZ: 1, parent_room_id: 1421 },
  { id: 5500, name: "Guild Annex", description: "", exits: {"south":1422}, posZ: 1, parent_room_id: 1421 },
];
