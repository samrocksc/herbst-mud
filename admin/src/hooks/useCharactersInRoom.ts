/* eslint-disable functional/prefer-immutable-types */
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../utils/apiFetch";
import type { Character } from "./useCharacters";

const API = `${window.location.origin}`;

/**
 * Characters whose current_room_id equals the given room, via
 * GET /characters?room_id=. Includes NPC rows; callers wanting players
 * only should filter on `!isNPC`.
 */
export function useCharactersInRoom(roomId?: number) {
  return useQuery({
    queryKey: ["characters", "room", roomId],
    queryFn: async (): Promise<Character[]> => {
      const data = await apiGet<Character[]>(`${API}/characters?room_id=${roomId}`);
      return Array.isArray(data) ? data : [];
    },
    enabled: !!roomId,
  });
}
