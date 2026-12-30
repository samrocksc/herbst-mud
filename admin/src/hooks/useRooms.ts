/* eslint-disable functional/prefer-immutable-types */
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPut, apiPost, apiDelete } from "../utils/apiFetch";
import { useWorldStore } from "../contexts/WorldStoreContext";
import type { ConnectRoomsPayload } from "../components/map/types";

type Room = Readonly<{
  id: number
  name: string
  description: string
  isStartingRoom: boolean
  isRootRoom: boolean
  exits: Record<string, number>
  posZ: number
  version: number
  zoneIds?: string[]
  /** TASK-017/ADR-0008: verbatim wire key. Null on the outside plane; children carry their enclosure entry room's id. */
  parent_room_id?: number | null
}>

type RoomInput = {
  name: string
  description: string
  isStartingRoom: boolean
  isRootRoom: boolean
  exits: Record<string, number>
  posZ: number
  atmosphere?: string
  tags?: string[]
  zoneIds?: string[]
  /** ADR-0008: place the new room inside this enclosure; mapped onto the verbatim `parent_room_id` wire key. */
  parentRoomId?: number
}

type RoomUpdate = Partial<RoomInput> & {
  version?: number
}

const API_BASE = `${window.location.origin}`;

export function useRooms() {
  const { currentWorld } = useWorldStore();
  const queryClient = useQueryClient();

  const roomsQuery = useQuery<Room[]>({
    queryKey: ["rooms", currentWorld],
    queryFn: async () => {
      const params = new URLSearchParams(currentWorld ? [["world_id", currentWorld]] : []);
      const qs = params.toString() ? `?${params.toString()}` : "";
      const raw = await apiGet<Room[]>(`${API_BASE}/api/rooms${qs}`);
      return raw;
    },
  });

  const createMutation = useMutation({
    mutationFn: (input: RoomInput) => {
      // BUG-004 (client half): never guess a world silently. When no world has
      // been selected (default), attribute-less creates landed on world "1"
      // even though the user was working on another world. Surface the error
      // through the create form instead.
      if (!currentWorld || currentWorld === "default") {
        return Promise.reject(
          new Error("Select a world in the Dashboard before creating a room."),
        );
      }
      const params = new URLSearchParams([["world_id", currentWorld]]);
      const qs = `?${params.toString()}`;
      // ADR-0008: the camelCase input surfaces the verbatim `parent_room_id`
      // wire key the create endpoint binds (ParentRoomID *int).
      const { parentRoomId, ...base } = input;
      const body = parentRoomId == null ? base : { ...base, parent_room_id: parentRoomId };
      return apiPost<Room>(`${API_BASE}/api/rooms${qs}`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, update }: { id: number; update: RoomUpdate }) =>
      apiPut(`${API_BASE}/api/rooms/${id}`, update),
    onMutate: async ({ id, update }) => {
      await queryClient.cancelQueries({ queryKey: ["rooms"] });
      const previousRooms = queryClient.getQueryData<Room[]>(["rooms"]);
      queryClient.setQueryData<Room[]>(["rooms"], (old) =>
        old?.map(r => r.id === id ? { ...r, ...update } as Room : r)
      );
      return { previousRooms };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousRooms) {
        queryClient.setQueryData(["rooms"], context.previousRooms);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => apiDelete(`${API_BASE}/api/rooms/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
  });

  const deleteRoomAsync = deleteMutation.mutateAsync;

  const cleanupMutation = useMutation({
    mutationFn: () => apiPost<{ cleaned: number }>(`${API_BASE}/api/rooms/cleanup-orphan-exits`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
  });

  const bidirectionalExitMutation = useMutation({
    mutationFn: ({ roomId, direction, targetRoomId }: { roomId: number; direction: string; targetRoomId: number }) =>
      apiPost<{ source: Room; target: Room }>(`${API_BASE}/api/rooms/${roomId}/exits/bidirectional`, { direction, targetRoomId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
  });

  const removeBidirectionalExitMutation = useMutation({
    mutationFn: ({ roomId, direction }: { roomId: number; direction: string }) =>
      apiDelete(`${API_BASE}/api/rooms/${roomId}/exits/bidirectional?direction=${encodeURIComponent(direction)}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
  });

  const connectRoomsMutation = useMutation({
    mutationFn: ({ sourceRoomId, direction, targetRoomId, oneWay }: ConnectRoomsPayload) => {
      const params = new URLSearchParams(currentWorld ? [["world_id", currentWorld]] : []);
      const qs = params.toString() ? `?${params.toString()}` : "";
      return apiPost<{ source: Room; target: Room }>(`${API_BASE}/api/exits/connect${qs}`, {
        sourceRoomId,
        direction,
        targetRoomId,
        oneWay,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
  });

  return {
    rooms: roomsQuery.data ?? [],
    isLoading: roomsQuery.isLoading,
    isError: roomsQuery.isError,
    error: roomsQuery.error,
    createRoom: createMutation.mutate,
    createRoomAsync: createMutation.mutateAsync,
    updateRoom: updateMutation.mutate,
    updateRoomAsync: updateMutation.mutateAsync,
    deleteRoom: deleteMutation.mutate,
    deleteRoomAsync: deleteRoomAsync,
    isUpdating: updateMutation.isPending,
    isCreating: createMutation.isPending,
    isDeleting: deleteMutation.isPending,
    cleanupOrphanExits: cleanupMutation.mutate,
    createBidirectionalExit: bidirectionalExitMutation.mutateAsync,
    removeBidirectionalExit: removeBidirectionalExitMutation.mutateAsync,
    connectRoomsAsync: connectRoomsMutation.mutateAsync,
    isConnectingRooms: connectRoomsMutation.isPending,
  };
}

/**
 * TASK-018/ADR-0008: children of an enclosure room (GET /api/rooms/:id/interior).
 * Disabled on the outside plane. The query is prefix-keyed under "rooms"
 * so the map's rooms mutations (create/update/delete/connect) invalidate it
 * for free; it stays active only while the interior view holds it open.
 */
export function useInteriorRooms(enclosureId: number | null) {
  return useQuery<Room[]>({
    queryKey: ["rooms", "interior", enclosureId],
    queryFn: async () => apiGet<Room[]>(`${API_BASE}/api/rooms/${enclosureId}/interior`),
    enabled: enclosureId != null,
  });
}
