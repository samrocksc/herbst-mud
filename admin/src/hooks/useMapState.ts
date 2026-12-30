/* eslint-disable functional/prefer-immutable-types -- useMapState exposes 30+ setters; destructured props are Readonly via the underlying useRooms/useNPCs hooks. Convert builders below. */
import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import type { OnNodesChange } from "@xyflow/react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useRooms, useInteriorRooms } from "./useRooms";
import { useNPCs } from "./useNPCs";
import { useRoomEquipment } from "./useRoomEquipment";
import { computeBfsLayout, snapToGrid, useZLevels, type Position } from "./useNodeLayout";
import { useZones } from "./useZones";
import { MIN_ZOOM, MAX_ZOOM, ZOOM_FINE_STEP } from "../components/map/constants";
import { DIRECTION_OFFSETS, OPPOSITE_DIR, ALL_DIRECTIONS, cardinalHandle } from "../components/map/DirectionUtils";
import {
  connectScopeFor,
  drillStackFor,
  isChefGuildEnclosure,
  childCountById as countChildrenById,
} from "../components/map/enclosureUtils";
import type { ConnectRoomsPayload, Room } from "../components/map/types";

function angleBetweenRooms(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function computeTargetHandle(dir: string, sourceRoom: Room, targetRoom: Room): string {
  // Prefer the target room's reciprocal exit direction if it points back at the source.
  const reciprocal = Object.entries(targetRoom.exits || {}).find(([, tid]) => tid === sourceRoom.id)?.[0];
  if (reciprocal) return reciprocal;

  const orthogonal = ["north", "south", "east", "west"];
  if (orthogonal.includes(dir)) {
    return OPPOSITE_DIR[dir] ?? "south";
  }

  const angle = angleBetweenRooms(
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  );
  const init = { nearest: dir, best: Infinity };
  return ALL_DIRECTIONS.reduce((acc, d) => {
    if (d === "up" || d === "down") return acc;
    const off = DIRECTION_OFFSETS[d];
    if (!off) return acc;
    const a = Math.atan2(off.dy, off.dx);
    const diff = Math.abs(((a - angle + Math.PI) % (2 * Math.PI)) - Math.PI);
    if (diff < acc.best) {
      return { nearest: d, best: diff };
    }
    return acc;
  }, init).nearest;
}

type RoomEdge = {
  id: string
  source: string
  target: string
  sourceHandle: string
  targetHandle: string
  type: string
  data: Record<string, unknown>
  style: Record<string, string | number>
}

/**
 * Step-type edges between the rooms placed on one plane. Source rooms
 * iterate the passed subset (the outside plane, or an enclosure's
 * interior), so an interior room's exit to its enclosure entry — and any
 * other outside-placed target — never renders on the interior canvas; the
 * card's exit list (fed the full rooms list) still names those links.
 */
function buildRoomEdges(
  roomsSubset: ReadonlyArray<Room>,
  nodePositions: ReadonlyMap<number, Position>,
  restrictedRoomIds: ReadonlySet<number> = new Set(),
): ReadonlyArray<RoomEdge> {
  // `drawn` is a closure-local dedup Set. Building it immutably would
  // require a pre-pass over all edges to enumerate them first; the
  // two-pass cost is not worth it for a 30-room display.
  const drawn = new Set<string>();

  return roomsSubset.flatMap((room) => {
    const roomPos = nodePositions.get(room.id);
    if (!roomPos) return [];

    return Object.entries(room.exits || {})
      .filter(([dir]) => dir !== "up" && dir !== "down")
      .map(([dir, targetId]) => ({ dir, targetId, roomPos }))
      .filter(({ targetId }) => nodePositions.get(targetId) != null)
      .filter(({ targetId }) => {
        const [lo, hi] = room.id < targetId ? [room.id, targetId] : [targetId, room.id];
        const canon = `${lo}-${hi}`;
        // Closure-local dedup Set, see declaration above. `has` is read-only;
        // the `add` below is the actual mutation.
        if (drawn.has(canon)) return false;
        // eslint-disable-next-line functional/immutable-data -- dedup Set populated mid-filter
        drawn.add(canon);
        return true;
      })
      .map(({ dir, targetId }) => {
        // Use the source room's exit direction for the source side; prefer
        // the target room's reciprocal exit direction for the target side
        // so the line enters the same side a player would use to walk back.
        const targetRoom = roomsSubset.find(r => r.id === targetId);
        if (!targetRoom) return null;
        const [lo, hi] = room.id < targetId ? [room.id, targetId] : [targetId, room.id];
        const canon = `${lo}-${hi}`;
        // RoomNode only exposes cardinal handles, so every handle is
        // clamped to one (ordinals clamp to their vertical component).
        // The step type routes edges orthogonally with right-angle bends
        // instead of React Flow's default bezier spaghetti.
        const targetHandle = cardinalHandle(computeTargetHandle(dir, room, targetRoom));
        return {
          id: `edge-${canon}`,
          source: `room-${room.id}`,
          target: `room-${targetId}`,
          sourceHandle: cardinalHandle(dir),
          targetHandle,
          type: "step",
          data: { dir, targetHandle },
          style: { stroke: (restrictedRoomIds.has(room.id) || restrictedRoomIds.has(targetId)) ? "#f97316" : "var(--color-success, #22c55e)", strokeWidth: 2 },
        };
      })
      .filter((edge): edge is NonNullable<typeof edge> => edge !== null);
  });
}

type MapSearch = {
  room?: number
  floor?: number
  /** TASK-018: innermost enclosure drill target (ADR-0008 interior view). */
  enclosure?: number
  /** Deep-link zone selection (ADR-0009): zone id string. */
  zone?: string
  /** Deep-link zone highlight toggle. */
  hl?: boolean
}

function parseSearch(raw: Record<string, unknown>): MapSearch {
  return {
    room: raw.room != null ? Number(raw.room) || undefined : undefined,
    floor: raw.floor != null ? Number(raw.floor) || undefined : undefined,
    enclosure: raw.enclosure != null ? Number(raw.enclosure) || undefined : undefined,
    zone: raw.zone != null ? String(raw.zone).trim() || undefined : undefined,
    hl: raw.hl === 1 || raw.hl === "1" || raw.hl === true,
  };
}

export function useMapState() {
  const navigate = useNavigate();
  const rawSearch = useSearch({ from: "/map" }) as Record<string, unknown>;
  const search = parseSearch(rawSearch);
  const { rooms, isLoading: roomsLoading, updateRoom, createRoom, createRoomAsync, deleteRoom, deleteRoomAsync, isCreating, cleanupOrphanExits, createBidirectionalExit, connectRoomsAsync, isConnectingRooms } = useRooms();
  const npcsQuery = useNPCs();

  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cleanupConfirmOpen, setCleanupConfirmOpen] = useState(false);
  const [addRoomModal, setAddRoomModal] = useState<{
    open: boolean;
    fromRoom: Room | null;
    dir: string | null;
  }>({ open: false, fromRoom: null, dir: null });
  const [isAddingRoom, setIsAddingRoom] = useState(false);
  // Blank-room creation from the toolbar "+" menu (TASK-012): needs no
  // selected room; the new room lands on the current floor with no exits.
  const [newRoomModalOpen, setNewRoomModalOpen] = useState(false);

  const currentZLevel = search.floor ?? 0;
  const initialSyncDone = useRef(false);
  const syncRunning = useRef(false);

  const viewportRef = useRef<HTMLDivElement>(null);

  const equipmentQuery = useRoomEquipment(selectedRoom?.id ?? null);

  // Drag-end snap: React Flow streams live drag positions through
  // handleNodesChange; the stop handler snaps onto the layout grid. The map
  // is fed to the BFS layout as fixedPositions, so a dragged room survives
  // layout passes instead of being silently teleported back.
  const [dragPositions, setDragPositions] = useState<ReadonlyMap<number, Position>>(new Map());

  // TASK-018 (ADR-0008): the enclosure drill-in. `enclosure` (the innermost
  // drill target) rides the URL; the breadcrumb stack is the parent_room_id
  // walk upward. Interior rooms come from GET /api/rooms/:id/interior, with
  // the rooms cache as the fallback until the endpoint answers (and while
  // mutations are in flight).
  const currentEnclosureId = search.enclosure ?? null;
  const isInteriorView = currentEnclosureId != null;
  const interiorQuery = useInteriorRooms(currentEnclosureId);
  const interiorRooms = useMemo(
    () =>
      interiorQuery.data ??
      (currentEnclosureId == null
        ? []
        : rooms.filter((room) => room.parent_room_id != null && room.parent_room_id === currentEnclosureId)),
    [interiorQuery.data, rooms, currentEnclosureId],
  );
  const enclosureRoom = useMemo(
    () => (currentEnclosureId == null ? null : rooms.find((room) => room.id === currentEnclosureId) ?? null),
    [rooms, currentEnclosureId],
  );
  const drillStack = useMemo(() => drillStackFor(rooms, currentEnclosureId), [rooms, currentEnclosureId]);
  const childCounts = useMemo(() => countChildrenById(rooms), [rooms]);

  // Zone deep-link highlight (task t_11631a0f)
  const selectedZoneId = search.zone ?? null;
  const highlightEnabled = search.hl === true;
  const { zones } = useZones();
  const selectedZone = useMemo(() => zones.find((zone) => zone.id === selectedZoneId) ?? null, [zones, selectedZoneId]);
  const selectedZoneRoomIds = useMemo(() => new Set(selectedZone?.room_ids ?? []), [selectedZone]);

  // Restricted-target map: room ids whose zone has a non-free combat policy
  // or a required faction (ADR-0010). Drives edge accent colour.
  const restrictedRoomIds = useMemo(() => {
    const restrictedZones = zones.filter(
      (zone) => zone.combat_policy !== "free" || zone.required_faction != null,
    );
    return new Set(restrictedZones.flatMap((zone) => zone.room_ids ?? []));
  }, [zones]);

  // Zone color-coding payload (T-014); TASK-018 scope 5 applies it to
  // interior cards too. First zone with a color wins; the tooltip lists all.
  const zoneTintById = useMemo(() => {
    const zoneById = new Map(zones.map((zone) => [zone.id, zone]));
    const map = new Map<number, { color: string; label: string }>();
    for (const room of rooms) {
      const zoneIds = room.zoneIds ?? [];
      const tinted = zoneIds.map((id) => zoneById.get(id)).find((zone) => Boolean(zone?.color));
      if (!tinted?.color) continue;
      map.set(room.id, {
        color: tinted.color,
        label: zoneIds.map((id) => zoneById.get(id)?.name).filter(Boolean).join(" · "),
      });
    }
    return map;
  }, [rooms, zones]);

  // Layout for the outside plane only: rooms with a parent live inside their
  // enclosure's interior view (ADR-0008) and must not reserve floor slots or
  // anchor the floor BFS. zLevels stays complete (every room) so floor
  // management and the toolbar keep working.
  // useZLevels returns the zLevels map directly — destructuring it here would
  // read a nonexistent `map.zLevels` property and yield undefined (map crash).
  const zLevels = useZLevels(rooms);
  const outsideRooms = useMemo(() => rooms.filter((room) => room.parent_room_id == null), [rooms]);
  const outsideDragPositions = useMemo(() => {
    const ids = new Set(outsideRooms.map((room) => room.id));
    return new Map([...dragPositions].filter(([id]) => ids.has(id)));
  }, [dragPositions, outsideRooms]);
  const nodePositions = useMemo(
    () => computeBfsLayout(outsideRooms, zLevels, currentZLevel, outsideDragPositions).positions,
    [outsideRooms, zLevels, currentZLevel, outsideDragPositions],
  );

  // Interior layer: the same T-011 BFS engine on the enclosure's sub-graph
  // (cardinal lanes, single bend, no overlap hold there too). Synthetic
  // z-levels put every interior room on one plane; drag pins are filtered
  // to the subset — a pin from the floor plane must never seed this layout.
  const interiorDragPositions = useMemo(() => {
    const ids = new Set(interiorRooms.map((room) => room.id));
    return new Map([...dragPositions].filter(([id]) => ids.has(id)));
  }, [dragPositions, interiorRooms]);
  const interiorLayoutZLevels = useMemo(() => new Map(interiorRooms.map((room) => [room.id, 0])), [interiorRooms]);
  const interiorPositions = useMemo(
    () => computeBfsLayout(interiorRooms, interiorLayoutZLevels, 0, interiorDragPositions).positions,
    [interiorRooms, interiorLayoutZLevels, interiorDragPositions],
  );

  // Update search params
  const updateSearchParams = useCallback((updates: { room?: number | null; floor?: number; enclosure?: number | null }) => {
    const roomUpdate = updates.room !== undefined
      ? (updates.room !== null ? { room: updates.room } : {})
      : (search.room != null ? { room: search.room } : {});
    const floorUpdate = updates.floor != null
      ? { floor: updates.floor }
      : (currentZLevel !== 0 ? { floor: currentZLevel } : {});
    // TASK-018: the enclosure drill target follows the room param's
    // pattern — explicit id drills in, explicit null clears, absent keeps.
    const enclosureUpdate = updates.enclosure !== undefined
      ? (updates.enclosure !== null ? { enclosure: updates.enclosure } : {})
      : (search.enclosure != null ? { enclosure: search.enclosure } : {});
    // Z slice: preserve the zone-highlight params across floor/room/enclosure
    // jumps, otherwise a legend highlight dies the first time you move floors.
    const highlightUpdate: Record<string, string | boolean | undefined> = {};
    if (typeof search.zone === "string" && search.zone !== "") highlightUpdate.zone = search.zone;
    if (search.hl === true) highlightUpdate.hl = "1";
    const nextSearch: Record<string, number | string | undefined> = { ...roomUpdate, ...floorUpdate, ...enclosureUpdate, ...highlightUpdate };
    navigate({ to: "/map", search: nextSearch, replace: true });
  }, [navigate, search.room, search.enclosure, currentZLevel, search.zone, search.hl]);

  // A drill target that vanished from the rooms list (deleted, or moved out
  // of its enclosure) self-heals back to the floor view.
  useEffect(() => {
    if (currentEnclosureId == null || roomsLoading || !rooms.length) return;
    if (!rooms.some((room) => room.id === currentEnclosureId)) {
      updateSearchParams({ enclosure: null });
    }
  }, [currentEnclosureId, rooms, roomsLoading, updateSearchParams]);

  // TASK-018: drill into an enclosure (badge / "Edit inside" / breadcrumb).
  const enterEnclosure = useCallback((room: Room) => {
    updateSearchParams({ enclosure: room.id });
  }, [updateSearchParams]);

  // ⬅ Back to floor: clear the drill stack entirely (breadcrumb + guard).
  const exitToFloor = useCallback(() => {
    updateSearchParams({ enclosure: null });
  }, [updateSearchParams]);

  // Node interaction handlers
  const handleSelectRoom = useCallback((room: Room | null) => {
    setSelectedRoom(room);
    setSidebarOpen(false);
    if (room) {
      updateSearchParams({ room: room.id });
    } else {
      updateSearchParams({ room: null });
    }
  }, [updateSearchParams]);

  const handleAddExitFromNode = useCallback((roomId: number, direction: string) => {
    if (selectedRoom && selectedRoom.id === roomId) {
      requestAddRoom(direction);
    }
  }, [selectedRoom]);

  // Live drag preview: applied per position change so the controlled node
  // follows the pointer. Position changes are the only type applied here —
  // selection is handled by RoomNode's own click handler and node
  // dimensions are tracked by React Flow internally.
  const handleNodesChange: OnNodesChange = useCallback((changes) => {
    changes.forEach((change) => {
      if (change.type !== "position" || !change.position) return;
      if (!change.id.startsWith("room-")) return;
      const roomId = Number(change.id.slice("room-".length));
      const pos = change.position;
      if (!Number.isFinite(roomId) || roomId <= 0) return;
      setDragPositions((prev) => new Map(prev).set(roomId, pos));
    });
  }, []);

  // Drag stop: snap the final position onto the layout grid and persist it.
  const handleNodeDragStop = useCallback((roomId: number, pos: Position) => {
    setDragPositions((prev) => new Map(prev).set(roomId, snapToGrid(pos)));
  }, []);

  // Room lifecycle
  const requestAddRoom = useCallback((dir: string) => {
    if (!selectedRoom) return;
    setAddRoomModal({ open: true, fromRoom: selectedRoom, dir });
  }, [selectedRoom]);

  const cancelAddRoom = useCallback(() => {
    setAddRoomModal({ open: false, fromRoom: null, dir: null });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }, []);

  const confirmAddRoom = useCallback(
    async (input: { name: string; description: string }) => {
      const fromRoom = addRoomModal.fromRoom;
      const dir = addRoomModal.dir;
      if (!fromRoom || !dir) return;

      setIsAddingRoom(true);
      const parentZ = zLevels.get(fromRoom.id) ?? 0;
      const posZ = dir === "up" ? parentZ + 1 : dir === "down" ? parentZ - 1 : parentZ;
      try {
        const newRoom = await createRoomAsync({
          name: input.name,
          description: input.description,
          isStartingRoom: false,
          isRootRoom: false,
          exits: {},
          posZ,
          // TASK-018: inside an enclosure, direction-adds create interior
          // siblings — the new room nests under the entry room too.
          ...(isInteriorView && currentEnclosureId != null ? { parentRoomId: currentEnclosureId } : {}),
        });
        await createBidirectionalExit({
          roomId: fromRoom.id,
          direction: dir,
          targetRoomId: newRoom.id,
        });
        handleSelectRoom(newRoom);
        setAddRoomModal({ open: false, fromRoom: null, dir: null });
      } catch {
        showToast("Failed to create room");
      } finally {
        setIsAddingRoom(false);
      }
    },
    [addRoomModal, createRoomAsync, createBidirectionalExit, zLevels, handleSelectRoom, showToast, isInteriorView, currentEnclosureId],
  );

  // Toolbar "+" blank-room flow (TASK-012): create without a parent room and
  // select the result. Shares isAddingRoom with the direction-based flow so
  // both modals surface the same busy state.
  const requestNewBlankRoom = useCallback(() => {
    setNewRoomModalOpen(true);
  }, []);
  const cancelNewBlankRoom = useCallback(() => {
    setNewRoomModalOpen(false);
  }, []);
  const confirmNewBlankRoom = useCallback(
    async (input: { name: string; description: string }) => {
      setIsAddingRoom(true);
      try {
        const newRoom = await createRoomAsync({
          name: input.name,
          description: input.description,
          isStartingRoom: false,
          isRootRoom: false,
          exits: {},
          // TASK-018: inside an enclosure the new room sits on the entry
          // room's floor and nests inside it (parent_room_id pre-selected).
          posZ: isInteriorView ? (enclosureRoom?.posZ ?? currentZLevel) : currentZLevel,
          ...(isInteriorView && currentEnclosureId != null ? { parentRoomId: currentEnclosureId } : {}),
        });
        handleSelectRoom(newRoom);
        setNewRoomModalOpen(false);
      } catch {
        showToast("Failed to create room");
      } finally {
        setIsAddingRoom(false);
      }
    },
    [createRoomAsync, currentZLevel, handleSelectRoom, showToast, isInteriorView, enclosureRoom, currentEnclosureId],
  );

  // Realign handler — DELETED. Dragging is live: handleNodesChange streams
  // positions, handleNodeDragStop pins them via fixedPositions, and
  // resolveOverlaps relaxes residual overlaps perpendicular to parent edges.

  // Re-align rooms on the current floor to a grid based on exit graph
  // DELETED: handleRealign callback — BFS layout is now computed automatically
  // by useNodeLayout. No manual realign needed.

  const handleSetZLevel = useCallback((z: number) => {
    updateSearchParams({ floor: z, enclosure: null });
  }, [updateSearchParams]);

  const handleZoom = useCallback((delta: number) => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    setZoom(prev => {
      const next = Math.min(Math.max(prev + delta, MIN_ZOOM), MAX_ZOOM);
      if (next === prev) return prev;
      const cx = viewport.clientWidth / 2;
      const cy = viewport.clientHeight / 2;
      setPanOffset(p => ({
        x: cx - (cx - p.x) * (next / prev),
        y: cy - (cy - p.y) * (next / prev),
      }));
      return next;
    });
  }, []);

  const handleWheel = useCallback((e: WheelEvent) => {
    if (e.ctrlKey) {
      e.preventDefault();
      handleZoom(e.deltaY < 0 ? ZOOM_FINE_STEP : -ZOOM_FINE_STEP);
      return;
    }
    e.preventDefault();
    const dx = e.shiftKey ? e.deltaY : e.deltaX;
    const dy = e.shiftKey ? 0 : e.deltaY;
    setPanOffset(p => ({ x: p.x - dx, y: p.y - dy }));
  }, [handleZoom]);

  const handleResetView = useCallback(() => {
    setZoom(1);
    setPanOffset({ x: 0, y: 0 });
  }, []);

  // Floor management
  const handleAddFloor = useCallback(async () => {
    const sorted = [...new Set(zLevels.values())].sort((a, b) => a - b);
    const maxZ = sorted[sorted.length - 1] ?? 0;
    const newZ = sorted.length === 0 ? 0 : maxZ + 1;

    if (newZ > 10 || newZ < -10) {
      showToast("Maximum floor range is -10 to +10");
      return;
    }

    try {
      const hasRoot = rooms.some(r => r.isRootRoom);
      await createRoomAsync({
        name: `Floor ${newZ}`,
        description: `The starting room of floor ${newZ}.`,
        isStartingRoom: false,
        isRootRoom: !hasRoot,
        exits: {},
        posZ: newZ,
        atmosphere: "air",
        tags: [],
      });
      updateSearchParams({ floor: newZ });
    } catch {
      showToast("Failed to create starter room");
    }
  }, [updateSearchParams, zLevels, rooms, createRoomAsync, showToast]);

  // Delete operations
  const [deleteFloorModalOpen, setDeleteFloorModalOpen] = useState(false);
  const [deleteRoomModalOpen, setDeleteRoomModalOpen] = useState(false);
  const [deletingRoomId, setDeletingRoomId] = useState<number | null>(null);
  const [isDeletingRoom, setIsDeletingRoom] = useState(false);
  const [deletingRoomDetails, setDeletingRoomDetails] = useState<{ affectedCharacterCount: number; orphanExitCount: number } | null>(null);

  const requestDeleteFloor = useCallback(() => {
    const roomsOnFloor = rooms.filter((r) => (zLevels.get(r.id) ?? 0) === currentZLevel);
    if (roomsOnFloor.length === 0) {
      const remaining = [...new Set(zLevels.values())].filter((z) => z !== currentZLevel).sort((a, b) => a - b);
      const fallback = remaining[0] ?? 0;
      updateSearchParams({ floor: fallback });
      return;
    }
    setDeleteFloorModalOpen(true);
  }, [rooms, zLevels, currentZLevel, updateSearchParams]);

  const confirmDeleteFloor = useCallback(async () => {
    const roomsOnFloor = rooms.filter((r) => (zLevels.get(r.id) ?? 0) === currentZLevel);
    // Fire-and-forget: each deleteRoom is a React Query mutation that updates
    // its own cache. Awaiting in sequence is unnecessary; the UI re-renders
    // on cache updates.
    roomsOnFloor.forEach((r) => {
      deleteRoom(r.id);
    });
    setDeleteFloorModalOpen(false);
    showToast(`Deleted ${roomsOnFloor.length} room(s) from floor ${currentZLevel}`);
  }, [rooms, zLevels, currentZLevel, deleteRoom, showToast]);

  const cancelDeleteFloor = useCallback(() => {
    setDeleteFloorModalOpen(false);
  }, []);

  const requestDeleteRoom = useCallback((roomId: number) => {
    const room = rooms.find((r) => r.id === roomId);
    if (!room) return;

    const allNpcs = npcsQuery.data ?? [];
    const affectedCharacterCount = allNpcs.filter((n) => n.currentRoomId === roomId).length;

    const orphanExitCount = rooms.reduce((count, r) => {
      if (!r.exits) return count;
      return count + Object.values(r.exits).filter((targetId) => targetId === roomId).length;
    }, 0);

    setDeletingRoomDetails({ affectedCharacterCount, orphanExitCount });
    setDeletingRoomId(roomId);
    setDeleteRoomModalOpen(true);
  }, [rooms, npcsQuery.data]);

  const cancelDeleteRoom = useCallback(() => {
    setDeleteRoomModalOpen(false);
    setDeletingRoomId(null);
    setIsDeletingRoom(false);
    setDeletingRoomDetails(null);
  }, []);

  const confirmDeleteRoom = useCallback(async () => {
    if (deletingRoomId == null) return;
    setIsDeletingRoom(true);
    try {
      await deleteRoomAsync(deletingRoomId);
      setSelectedRoom(null);
      setDeleteRoomModalOpen(false);
      setDeletingRoomId(null);
      setIsDeletingRoom(false);
      setDeletingRoomDetails(null);
      showToast("Room deleted");
    } catch {
      showToast("Failed to delete room");
    } finally {
      setIsDeletingRoom(false);
    }
  }, [deletingRoomId, deleteRoomAsync, setSelectedRoom, showToast]);

  const handleRequestCleanupOrphanExits = useCallback(() => {
    setCleanupConfirmOpen(true);
  }, []);

  const handleConfirmCleanupOrphanExits = useCallback(async () => {
    setCleanupConfirmOpen(false);
    try {
      await cleanupOrphanExits();
      showToast("Cleanup complete");
    } catch {
      showToast("Cleanup failed");
    }
  }, [cleanupOrphanExits, showToast]);

  const handleCancelCleanupOrphanExits = useCallback(() => {
    setCleanupConfirmOpen(false);
  }, []);

  // Connect Rooms (TASK-016): open the tool; a successful connect invalidates
  // the rooms cache in useRooms, which regenerates nodes/edges from exits.
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const requestConnectRooms = useCallback(() => {
    setConnectModalOpen(true);
  }, []);
  const cancelConnectRooms = useCallback(() => {
    setConnectModalOpen(false);
  }, []);
  const confirmConnectRooms = useCallback(
    async (payload: ConnectRoomsPayload) => {
      await connectRoomsAsync(payload);
      showToast(payload.oneWay ? "Exit connected (one-way)" : "Exits connected");
    },
    [connectRoomsAsync, showToast],
  );

  // TASK-018: inside an enclosure the connect tool scopes both endpoints to
  // the enclosure's interior rooms plus the entry room (door-room
  // convention; the server 409s every other crossing regardless).
  const connectScope = useMemo(
    () => (enclosureRoom ? connectScopeFor(enclosureRoom, interiorRooms) : null),
    [enclosureRoom, interiorRooms],
  );
  const connectRooms = connectScope?.rooms ?? rooms;
  const connectScopeLabel = connectScope?.label;

  // Sync selected room from URL search param on mount and when rooms load
  useEffect(() => {
    if (roomsLoading || !rooms.length || syncRunning.current) return;
    // React refs: in-place mutation IS the API. useRef returns a mutable box
    // precisely for re-entry guards that shouldn't trigger re-renders.
    /* eslint-disable functional/immutable-data -- React useRef in-place mutation */
    syncRunning.current = true;
    const roomId = search.room;
    if (roomId != null) {
      const room = rooms.find(r => r.id === roomId);
      if (room && (selectedRoom == null || selectedRoom.id !== roomId)) {
        setSelectedRoom(room);
      }
    }
    if (roomId == null && selectedRoom != null && initialSyncDone.current) {
      setSelectedRoom(null);
    }
    initialSyncDone.current = true;
    syncRunning.current = false;
    /* eslint-enable functional/immutable-data */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms, search.room]);

  // Build React Flow nodes for the outside plane (TASK-018: rooms with a
  // parent render only inside their enclosure's interior view).
  const reactFlowNodes = useMemo(() => {
    if (!rooms.length) return [] as ReadonlyArray<{ id: string; position: { x: number; y: number }; type: string; selected?: boolean; data: Record<string, unknown> }>;
    const getNPCsInRoom = (roomId: number) => npcsQuery.data?.filter(n => n.currentRoomId === roomId) || [];
    const getEquipmentInRoom = (_roomId: number) => equipmentQuery.data || [];

    const buildNode = (room: Room, pos: { x: number; y: number }) => ({
      id: `room-${room.id}`,
      position: { x: pos.x, y: pos.y },
      type: "room",
      // TASK-019: controlled React Flow selection — selectedRoom is the
      // source of truth, so the RF `.selected` wrapper class (and
      // RoomNode's isSelected) follow every selection path: card click,
      // sidebar, URL sync, and post-creation selects.
      selected: selectedRoom?.id === room.id,
      data: {
        room,
        roomNpcs: getNPCsInRoom(room.id),
        roomItems: getEquipmentInRoom(room.id),
        rooms,
        onSelect: handleSelectRoom,
        onAddExit: handleAddExitFromNode,
        // TASK-018: enclosure visuals + zone color-coding (both views).
        childCount: childCounts.get(room.id) ?? 0,
        isChefGuild: isChefGuildEnclosure(room, childCounts),
        onDrillIn: enterEnclosure,
        zoneColor: zoneTintById.get(room.id)?.color,
        zoneLabel: zoneTintById.get(room.id)?.label,
        // Zone deep-link highlight (task t_11631a0f)
        zoneHighlight: selectedZoneRoomIds.has(room.id) ? (highlightEnabled ? 'member' : undefined) : (highlightEnabled ? 'nonmember' : undefined),
      } as Record<string, unknown>,
    });

    return outsideRooms
      .filter((room) => {
        const pos = nodePositions.get(room.id);
        return pos != null && (zLevels.get(room.id) ?? 0) === currentZLevel;
      })
      .map((room) => {
        // Dragged positions win over BFS slots and persist across passes.
        const pos = dragPositions.get(room.id) ?? nodePositions.get(room.id)!;
        return buildNode(room, pos);
      });
  }, [rooms, outsideRooms, nodePositions, dragPositions, zLevels, currentZLevel, npcsQuery.data, equipmentQuery.data, handleSelectRoom, handleAddExitFromNode, selectedRoom?.id, childCounts, enterEnclosure, zoneTintById]);

  // Interior canvas layer (TASK-018): same node contract, restricted to the
  // enclosure's children and laid out with the same T-011 engine on the
  // interior sub-graph.
  const interiorNodes = useMemo(() => {
    if (currentEnclosureId == null) return [] as ReadonlyArray<{ id: string; position: { x: number; y: number }; type: string; selected?: boolean; data: Record<string, unknown> }>;
    const getNPCsInRoom = (roomId: number) => npcsQuery.data?.filter(n => n.currentRoomId === roomId) || [];
    const getEquipmentInRoom = (_roomId: number) => equipmentQuery.data || [];

    const buildNode = (room: Room, pos: { x: number; y: number }) => ({
      id: `room-${room.id}`,
      position: { x: pos.x, y: pos.y },
      type: "room",
      selected: selectedRoom?.id === room.id,
      data: {
        room,
        roomNpcs: getNPCsInRoom(room.id),
        roomItems: getEquipmentInRoom(room.id),
        rooms,
        onSelect: handleSelectRoom,
        onAddExit: handleAddExitFromNode,
        childCount: childCounts.get(room.id) ?? 0,
        isChefGuild: isChefGuildEnclosure(room, childCounts),
        onDrillIn: enterEnclosure,
        zoneColor: zoneTintById.get(room.id)?.color,
        zoneLabel: zoneTintById.get(room.id)?.label,
        zoneHighlight: selectedZoneRoomIds.has(room.id) ? (highlightEnabled ? 'member' : undefined) : (highlightEnabled ? 'nonmember' : undefined),
      } as Record<string, unknown>,
    });

    return interiorRooms
      .filter((room) => interiorPositions.has(room.id))
      .map((room) => {
        const pos = interiorDragPositions.get(room.id) ?? interiorPositions.get(room.id)!;
        return buildNode(room, pos);
      });
  }, [currentEnclosureId, interiorRooms, interiorPositions, interiorDragPositions, rooms, npcsQuery.data, equipmentQuery.data, handleSelectRoom, handleAddExitFromNode, selectedRoom?.id, childCounts, enterEnclosure, zoneTintById]);

  // View-aware node set: the drill-in canvas swaps in the interior layer.
  const canvasNodes = isInteriorView ? interiorNodes : reactFlowNodes;

  // Build React Flow edges for the current view (see buildRoomEdges).
  const reactFlowEdges = useMemo(
    () => buildRoomEdges(outsideRooms, nodePositions, restrictedRoomIds),
    [outsideRooms, nodePositions, restrictedRoomIds],
  );

  const interiorEdges = useMemo(
    () => (currentEnclosureId == null
      ? ([] as ReadonlyArray<RoomEdge>)
      : buildRoomEdges(interiorRooms, interiorPositions, restrictedRoomIds)),
    [currentEnclosureId, interiorRooms, interiorPositions, restrictedRoomIds],
  );

  const canvasEdges = isInteriorView ? interiorEdges : reactFlowEdges;

  return {
    // State
    rooms, roomsLoading, selectedRoom, zoom, panOffset, currentZLevel,
    sidebarOpen, setSidebarOpen, toast, cleanupConfirmOpen, addRoomModal,
    isAddingRoom, deleteFloorModalOpen, deleteRoomModalOpen, connectModalOpen,
    newRoomModalOpen,
    deletingRoomId, isDeletingRoom, deletingRoomDetails,
    // TASK-018: enclosure drill-in state.
    currentEnclosureId, isInteriorView, enclosureRoom, drillStack,
    interiorRooms, childCounts,

    // React Flow data (view-aware: outside plane or the drilled interior).
    canvasNodes, canvasEdges,
    // Floor-plane sets stay exported for the legacy MapCanvas consumer.
    reactFlowNodes, reactFlowEdges,
    viewportRef, handleWheel, handleZoom, handleResetView,
    handleSelectRoom, handleAddExitFromNode,
    handleNodesChange, handleNodeDragStop,

    // Navigation
    navigate, updateSearchParams,
    enterEnclosure, exitToFloor,

    // Handlers
    handleSetZLevel, handleAddFloor,
    requestAddRoom, cancelAddRoom, confirmAddRoom,
    requestDeleteFloor, confirmDeleteFloor, cancelDeleteFloor,
    requestDeleteRoom, cancelDeleteRoom, confirmDeleteRoom,
    handleRequestCleanupOrphanExits, handleConfirmCleanupOrphanExits,
    handleCancelCleanupOrphanExits,
    requestConnectRooms, cancelConnectRooms, confirmConnectRooms,
    requestNewBlankRoom, cancelNewBlankRoom, confirmNewBlankRoom,

    // Zone highlight deep-link state (task t_11631a0f)
    selectedZoneId, highlightEnabled,
    // Data
    npcs: npcsQuery.data ?? [],
    roomEquipment: equipmentQuery.data ?? [],
    zLevels, nodePositions,
    updateRoom, createRoom, deleteRoom, deleteRoomAsync, isCreating, cleanupOrphanExits,
    isConnectingRooms,
    connectRooms, connectScopeLabel,
    showToast,
  };
}
