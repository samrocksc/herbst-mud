// useFactions — world-scoped factions query for pickers (the zone editor's
// required_faction). The list endpoint returns a bare array of
// { id, name, display_name, description }.
import { useQuery } from "@tanstack/react-query";
import { useWorldStore } from "../contexts/WorldStoreContext";
import { API_BASE, apiGet } from "../utils/apiFetch";

export type FactionOption = Readonly<{
  id: number;
  name: string;
  display_name: string;
}>;

export function useFactions() {
  const { currentWorld } = useWorldStore();
  const factionsQuery = useQuery<FactionOption[]>({
    queryKey: ["factions", currentWorld],
    queryFn: () => {
      const qs = currentWorld ? "?world_id=" + encodeURIComponent(currentWorld) : "";
      // listFactions returns a bare array; apiGet passes it through.
      return apiGet<FactionOption[]>(API_BASE + "/api/factions" + qs);
    },
    enabled: !!currentWorld,
  });

  return {
    factions: factionsQuery.data ?? [],
    isLoading: factionsQuery.isLoading,
  };
}
