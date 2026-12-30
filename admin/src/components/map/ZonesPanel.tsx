// ZonesPanel — accordion section for the map editor sidebar.
//
// Lets the admin:
//   1. Create a zone manually (id, name, color, min_level)
//   2. En masse add rooms to a zone (chip fashion; rooms that don't exist
//      are rejected — the user types/searches and only valid room ids can
//      be added)
//   3. See ghost rooms in red chips (rooms that have been removed from the
//      world but are still referenced in the zone)
//
// This component is world-scoped — it reads the current world from
// WorldStoreContext and does not expose world_id as a form field.

import { useState, useMemo } from "react";
import { useZones, useZoneRooms, type Zone, type ZoneUpdate, type ZoneRoom } from "../../hooks/useZones";
import { useRooms } from "../../hooks/useRooms";
import { SearchableSelect } from "../SearchableSelect";
import { useFactions } from "../../hooks/useFactions";

type ZonesPanelProps = Readonly<{
  // Optional rooms prop — if not provided, useRooms is called internally.
  // Tests inject rooms to skip the network call.
  roomsProp?: ReadonlyArray<{ id: number; name: string }>;
}>;

function genZoneId(): string {
  return "z_" + Math.random().toString(36).slice(2, 10);
}

// ADR-0007 zone combat policies — literals mirror server/service/combat_zones.go.
const COMBAT_POLICIES = [
  { value: "free", label: "Free — combat allowed" },
  { value: "no_combat", label: "No combat — peaceful zone" },
  { value: "practice", label: "Practice only" },
] as const;

type FactionOption = Readonly<{ id: string; name: string }>;

// SearchableSelect options for the required_faction gate. The leading empty
// id clears the gate ("No faction requirement"); SearchableSelect shows its
// placeholder for empty values.
function factionSelectOptions(
  factions: ReadonlyArray<{ id: number; name: string; display_name?: string }>,
): FactionOption[] {
  const choices = factions.map((f) => ({
    id: String(f.id),
    name: f.display_name || f.name,
  }));
  return [{ id: "", name: "No faction requirement (open)" }, ...choices];
}

function factionLabel(
  options: ReadonlyArray<FactionOption>,
  factionId: number | null | undefined,
): string {
  if (factionId == null) return "";
  const found = options.find((o) => o.id === String(factionId));
  return found ? found.name : String(factionId);
}

// Chip text for the collapsed row header; free zones get no chip.
function policyChip(policy: string | undefined): string | null {
  if (!policy || policy === "free") return null;
  return policy === "no_combat" ? "🚫 no_combat" : "🎯 practice";
}

export function ZonesPanel({ roomsProp }: ZonesPanelProps) {
  const { zones, isLoading, createZone, isCreating } = useZones();
  const { rooms: hookRooms } = useRooms();
  const rooms = roomsProp ?? hookRooms;
  const { factions } = useFactions();
  const factionOpts = useMemo(() => factionSelectOptions(factions), [factions]);

  const [expanded, setExpanded] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  return (
    <div className="p-3 border-b border-border">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between text-text font-semibold text-sm"
      >
        <span>Zones</span>
        <span className="text-text-muted text-xs">
          {isLoading ? "…" : `${zones.length}`} {expanded ? "▾" : "▸"}
        </span>
      </button>

      {expanded && (
        <div className="mt-2 space-y-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="text-xs text-primary hover:underline"
            disabled={isCreating}
          >
            {showCreate ? "− cancel" : "+ New zone"}
          </button>
          {showCreate && (
            <CreateZoneForm
              factionOptions={factionOpts}
              onSubmit={async (input) => {
                await createZone({
                  id: input.id,
                  name: input.name,
                  color: input.color,
                  min_level: input.min_level,
                  description: input.description,
                  combat_policy: input.combat_policy,
                  required_faction: input.required_faction,
                });
                setShowCreate(false);
              }}
              isSubmitting={isCreating}
            />
          )}
          {zones.map((z) => (
            <ZoneRow key={z.id} zone={z} rooms={rooms} factionOptions={factionOpts} />
          ))}
          {zones.length === 0 && !isLoading && (
            <div className="text-text-muted text-xs italic">No zones yet.</div>
          )}
        </div>
      )}
    </div>
  );
}

function CreateZoneForm({
  factionOptions,
  onSubmit,
  isSubmitting,
}: {
  factionOptions: ReadonlyArray<FactionOption>;
  onSubmit: (input: {
    id: string;
    name: string;
    color: string;
    min_level: number;
    description: string;
    combat_policy: string;
    required_faction: number | null;
  }) => Promise<void>;
  isSubmitting: boolean;
}) {
  const [id, setId] = useState(genZoneId());
  const [name, setName] = useState("");
  const [color, setColor] = useState("#8b4513");
  const [minLevel, setMinLevel] = useState(1);
  const [description, setDescription] = useState("");
  const [combatPolicy, setCombatPolicy] = useState("free");
  const [requiredFaction, setRequiredFaction] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    try {
      await onSubmit({
        id: id.trim(),
        name: name.trim(),
        color: color || "#8b4513",
        min_level: Math.max(0, minLevel),
        description: description.trim(),
        combat_policy: combatPolicy,
        required_faction: requiredFaction ? Number(requiredFaction) : null,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-surface-muted rounded p-2 space-y-1.5 text-xs">
      <div>
        <label className="block text-text-muted">ID</label>
        <input
          value={id}
          onChange={(e) => setId(e.target.value)}
          className="w-full bg-surface border border-border rounded px-1 py-0.5 text-xs font-mono"
        />
      </div>
      <div>
        <label className="block text-text-muted">Name *</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full bg-surface border border-border rounded px-1 py-0.5"
        />
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <label className="block text-text-muted">Color</label>
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="w-full h-6 bg-surface border border-border rounded"
          />
        </div>
        <div className="w-16">
          <label className="block text-text-muted">Min Lv</label>
          <input
            type="number"
            value={minLevel}
            onChange={(e) => setMinLevel(parseInt(e.target.value, 10) || 0)}
            className="w-full bg-surface border border-border rounded px-1 py-0.5"
            min={0}
          />
        </div>
      </div>
      <div>
        <label className="block text-text-muted">Description</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          className="w-full bg-surface border border-border rounded px-1 py-0.5"
        />
      </div>
      <div>
        <label className="block text-text-muted">Combat policy</label>
        <select
          value={combatPolicy}
          onChange={(e) => setCombatPolicy(e.target.value)}
          aria-label="Combat policy"
          className="w-full bg-surface border border-border rounded px-1 py-0.5 text-xs"
        >
          {COMBAT_POLICIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <SearchableSelect
        options={factionOptions}
        value={requiredFaction}
        onChange={setRequiredFaction}
        label="Required faction"
        placeholder="No faction required"
      />
      {error && <div className="text-danger">{error}</div>}
      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full bg-primary text-white rounded px-2 py-1 text-xs hover:bg-primary/90 disabled:opacity-50"
      >
        {isSubmitting ? "Creating…" : "Create zone"}
      </button>
    </form>
  );
}

function ZoneRow({
  zone,
  rooms,
  factionOptions,
}: {
  zone: Zone;
  rooms: ReadonlyArray<{ id: number; name: string }>;
  factionOptions: ReadonlyArray<FactionOption>;
}) {
  const [expanded, setExpanded] = useState(false);
  const { deleteZone, isDeleting } = useZones();
  const chip = policyChip(zone.combat_policy);

  return (
    <div className="bg-surface-muted rounded">
      <div className="flex items-center gap-2 p-2">
        <span
          className="inline-block w-3 h-3 rounded-sm border border-border"
          style={{ backgroundColor: zone.color || "#888" }}
          aria-label={"Zone color " + (zone.color || "default")}
        />
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex-1 text-left text-xs font-medium text-text hover:text-primary"
        >
          {zone.name} <span className="text-text-muted">({zone.id})</span>
        </button>
        {chip && (
          <span
            className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded ${
              zone.combat_policy === "no_combat"
                ? "bg-danger/15 text-danger"
                : "bg-primary/15 text-primary"
            }`}
          >
            {chip}
          </span>
        )}
        {zone.required_faction != null && (
          <span
            className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-primary/15 text-primary"
            title={`Entry requires faction ${factionLabel(factionOptions, zone.required_faction)}`}
          >
            🔒 {factionLabel(factionOptions, zone.required_faction)}
          </span>
        )}
        <button
          type="button"
          onClick={() => {
            if (confirm("Delete zone " + zone.name + "?")) {
              void deleteZone(zone.id);
            }
          }}
          disabled={isDeleting}
          className="text-danger hover:underline text-xs"
        >
          ×
        </button>
      </div>
      {expanded && (
        <>
          <ZoneSettingsEditor zone={zone} factionOptions={factionOptions} />
          <ZoneRoomsEditor zone={zone} rooms={rooms} />
        </>
      )}
    </div>
  );
}

// ZoneSettingsEditor — combat policy + required_faction gate (ADR-0007) for
// one zone. Edits save on change via updateZoneAsync; failures surface
// inline and the react-query refetch reverts the optimistic view.
function ZoneSettingsEditor({
  zone,
  factionOptions,
}: {
  zone: Zone;
  factionOptions: ReadonlyArray<FactionOption>;
}) {
  const { updateZoneAsync, isUpdating } = useZones();
  const [error, setError] = useState("");

  const save = async (update: ZoneUpdate) => {
    setError("");
    try {
      await updateZoneAsync({ id: zone.id, update });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="p-2 space-y-1.5 text-xs border-t border-border">
      <div>
        <label className="block text-text-muted">Combat policy</label>
        <select
          value={zone.combat_policy || "free"}
          disabled={isUpdating}
          aria-label={`Combat policy for ${zone.name}`}
          onChange={(e) => void save({ combat_policy: e.target.value })}
          className="w-full bg-surface border border-border rounded px-1 py-0.5 text-xs"
        >
          {COMBAT_POLICIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <SearchableSelect
        options={factionOptions}
        // 0 clears the gate server-side; null means "leave unchanged" there.
        value={zone.required_faction != null ? String(zone.required_faction) : ""}
        disabled={isUpdating}
        label="Required faction"
        placeholder="No faction required"
        onChange={(id) => void save({ required_faction: id ? Number(id) : 0 })}
      />
      <p className="text-text-muted text-[10px]">
        Locked zones gate entry to members of the chosen faction.
      </p>
      {error && <div className="text-danger">{error}</div>}
    </div>
  );
}

function ZoneRoomsEditor({
  zone,
  rooms,
}: {
  zone: Zone;
  rooms: ReadonlyArray<{ id: number; name: string }>;
}) {
  const { rooms: zoneRooms, isLoading, addRooms, removeRoom, isAdding, isRemoving } =
    useZoneRooms(zone.id);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");

  const roomById = useMemo(() => {
    const m = new Map<number, string>();
    for (const r of rooms) m.set(r.id, r.name);
    return m;
  }, [rooms]);

  const candidates = useMemo(() => {
    const present = new Set<number>();
    for (const zr of zoneRooms) present.add(zr.id);
    const q = search.trim().toLowerCase();
    return rooms
      .filter((r) => !present.has(r.id))
      .filter((r) => {
        if (!q) return true;
        return (
          String(r.id).includes(q) ||
          r.name.toLowerCase().includes(q)
        );
      })
      .slice(0, 25);
  }, [rooms, zoneRooms, search]);

  const handleAdd = async (id: number) => {
    setError("");
    try {
      await addRooms([id]);
      setSearch("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const handleRemove = async (id: number) => {
    setError("");
    try {
      await removeRoom(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const roomLabel = (zr: ZoneRoom) =>
    zr.exists
      ? `${zr.id} · ${zr.name ?? roomById.get(zr.id) ?? ""}`
      : `${zr.id} · (removed)`;

  return (
    <div className="p-2 space-y-1.5 text-xs border-t border-border">
      <div className="flex flex-wrap gap-1">
        {zoneRooms.map((zr) => {
          const cls = zr.exists
            ? "bg-surface border-border text-text"
            : "bg-danger/10 border-danger text-danger";
          return (
            <span
              key={zr.id}
              title={zr.exists ? roomLabel(zr) : (zr.message ?? "room missing")}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border ${cls}`}
            >
              {roomLabel(zr)}
              <button
                type="button"
                onClick={() => void handleRemove(zr.id)}
                disabled={isRemoving}
                className="text-text-muted hover:text-danger"
                aria-label="Remove room from zone"
              >
                ×
              </button>
            </span>
          );
        })}
        {isLoading && <span className="text-text-muted">loading…</span>}
        {!isLoading && zoneRooms.length === 0 && (
          <span className="text-text-muted italic">No rooms in zone yet.</span>
        )}
      </div>

      <div className="space-y-1">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search room by id or name…"
          className="w-full bg-surface border border-border rounded px-1 py-0.5 text-xs"
        />
        {search && (
          <div className="max-h-32 overflow-y-auto bg-surface border border-border rounded">
            {candidates.length === 0 ? (
              <div className="px-2 py-1 text-text-muted italic">
                No matching rooms.
              </div>
            ) : (
              candidates.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => void handleAdd(r.id)}
                  disabled={isAdding}
                  className="w-full text-left px-2 py-0.5 hover:bg-surface-muted text-xs"
                >
                  {r.id} · {r.name}
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {error && <div className="text-danger">{error}</div>}
    </div>
  );
}
