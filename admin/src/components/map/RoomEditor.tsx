/* eslint-disable functional/prefer-immutable-types, functional/no-mixed-types */
import { useEffect, useState } from "react";
import { ALL_DIRECTIONS } from "./DirectionUtils";
import { Button } from "../Button";
import { SearchableSelect } from "../SearchableSelect";
import { FormField } from "../fields/FormField";
import { TextareaField } from "../fields/TextareaField";
import { NumberField } from "../fields/NumberField";
import { SelectField } from "../fields/SelectField";
import { FormError } from "../fields/FormError";
import { showToast } from "../Toast";
import { useRooms } from "../../hooks/useRooms";
import { RoomZonesField } from "./RoomZonesField";
import type { Room } from "./types";

type RoomEditorForm = {
  name: string
  description: string
  atmosphere: string
  tagsText: string
  posZ: number
  exits: Record<string, number>
  isStartingRoom: boolean
  isRootRoom: boolean
  zoneIds: string[]
};

const parseTags = (tagsText: string): string[] =>
  tagsText.split(",").map((t) => t.trim()).filter(Boolean);

/** One snapshot shape serves both the editable form and the dirty baseline. */
const snapshotForm = (room: Room): RoomEditorForm => ({
  name: room.name,
  description: room.description,
  atmosphere: room.atmosphere ?? "air",
  tagsText: (room.tags ?? []).join(", "),
  posZ: room.posZ ?? 0,
  exits: { ...room.exits },
  isStartingRoom: room.isStartingRoom ?? false,
  isRootRoom: room.isRootRoom ?? false,
  zoneIds: [...(room.zoneIds ?? [])],
});

// Exits are excluded from dirty tracking: every exit change is committed
// immediately through the bidirectional-exit endpoints, so there is nothing
// pending to save for them. Everything else is form-persisted until Save.
const formIsDirty = (form: RoomEditorForm, initial: RoomEditorForm): boolean =>
  form.name !== initial.name ||
  form.description !== initial.description ||
  form.atmosphere !== initial.atmosphere ||
  form.posZ !== initial.posZ ||
  form.isStartingRoom !== initial.isStartingRoom ||
  form.isRootRoom !== initial.isRootRoom ||
  parseTags(form.tagsText).join(",") !== parseTags(initial.tagsText).join(",") ||
  [...form.zoneIds].sort().join(",") !== [...initial.zoneIds].sort().join(",");

type RoomEditorProps = Readonly<{
  room: Room
  onCancel: () => void
  /** Called after a successful PUT; carries the floor the room now lives on. */
  onSaved: (savedPosZ: number) => void
  /** Reports the form's dirty state upward for the edit page's discard guard. */
  onDirtyChange?: (dirty: boolean) => void
}>;

/**
 * RoomEditor field vocabulary (design spec §4): name, description, atmosphere,
 * tags, posZ, per-direction exits (bidirectional semantics unchanged), zones,
 * starting/root toggles. Exits commit on change; the rest commits on Save via
 * PUT /api/rooms/:id with the existing optimistic version guard.
 */
export function RoomEditor({ room, onCancel, onSaved, onDirtyChange }: RoomEditorProps) {
  const { rooms, updateRoomAsync, isUpdating, createBidirectionalExit, removeBidirectionalExit } = useRooms();
  const [form, setForm] = useState<RoomEditorForm>(() => snapshotForm(room));
  const [initial] = useState<RoomEditorForm>(() => snapshotForm(room));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    onDirtyChange?.(formIsDirty(form, initial));
  }, [form, initial, onDirtyChange]);

  const handleExitChange = async (dir: string, val: string) => {
    if (val) {
      const targetId = parseInt(val);
      const oldTargetId = form.exits[dir];

      if (oldTargetId && oldTargetId !== targetId) {
        removeBidirectionalExit({ roomId: room.id, direction: dir }).catch(() => {});
      }

      setForm(f => ({ ...f, exits: { ...f.exits, [dir]: targetId } }));
      try {
        await createBidirectionalExit({ roomId: room.id, direction: dir, targetRoomId: targetId });
      } catch {
        setForm(f => ({ ...f, exits: { ...f.exits, [dir]: oldTargetId } }));
        showToast("Failed to create exit", "error");
      }
    } else {
      const oldTargetId = form.exits[dir];
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { [dir]: _exitDir, ...rest } = form.exits;
      setForm(f => ({ ...f, exits: rest }));
      if (oldTargetId) {
        removeBidirectionalExit({ roomId: room.id, direction: dir }).catch(() => {});
      }
    }
  };

  const handleSave = async () => {
    setError("");
    if (!form.name.trim()) {
      setError("Name is required.");
      return;
    }
    setSaving(true);
    // Exit edits bump the room's server version through their own endpoints;
    // read the live version from the rooms cache instead of the mount-time
    // snapshot so the version guard compares against what the server holds.
    const live = rooms.find((r) => r.id === room.id);
    try {
      await updateRoomAsync({
        id: room.id,
        update: {
          name: form.name,
          description: form.description,
          atmosphere: form.atmosphere,
          tags: parseTags(form.tagsText),
          posZ: form.posZ,
          isStartingRoom: form.isStartingRoom,
          isRootRoom: form.isRootRoom,
          zoneIds: form.zoneIds,
          version: live?.version ?? room.version,
        },
      });
      onSaved(form.posZ);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update room");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="px-4 pb-4 max-lg:[&_input:not([type='checkbox'])]:min-h-[44px] max-lg:[&_select]:min-h-[44px] max-lg:[&_textarea]:min-h-[96px]">
        {error && <FormError message={error} />}
        <div className="mb-3">
          <FormField label="Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
        </div>
        <div className="mb-3">
          <TextareaField label="Description" value={form.description} onChange={(v) => setForm({ ...form, description: v })} rows={4} />
        </div>
        <div className="mb-3">
          <SelectField
            label="Atmosphere"
            value={form.atmosphere}
            onChange={(v) => setForm({ ...form, atmosphere: v })}
            options={[
              { value: "air", label: "Air" },
              { value: "water", label: "Water" },
              { value: "wind", label: "Wind" },
            ]}
            tooltip="Environmental medium for the room — affects movement and combat"
          />
        </div>
        <div className="mb-3">
          <FormField
            label="Tags (comma-separated)"
            value={form.tagsText}
            onChange={(v) => setForm({ ...form, tagsText: v })}
            placeholder="e.g., forge, kitchen, mystic"
            tooltip="Tags for station discovery — used by crafting and quest triggers"
          />
        </div>
        <div className="mb-3">
          <NumberField
            label="Z (floor)"
            value={form.posZ}
            onChange={(v) => setForm({ ...form, posZ: v })}
            tooltip="Z-level / floor. 0 = ground, +1 = upstairs, -1 = basement"
          />
          <p className="text-xs text-text-muted mt-2">
            X and Y positions are derived from the exits graph and cannot be edited directly.
            Connect this room to a neighbor via an exit below to set its on-screen position.
          </p>
        </div>
        <div className="mb-3 space-y-2">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isStartingRoom"
              checked={form.isStartingRoom}
              onChange={(e) => setForm(f => ({ ...f, isStartingRoom: e.target.checked }))}
              className="w-4 h-4 max-lg:w-5 max-lg:h-5 rounded border-border bg-surface text-primary focus:ring-primary"
            />
            <label htmlFor="isStartingRoom" className="text-text text-sm">Starting Room</label>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isRootRoom"
              checked={form.isRootRoom}
              onChange={(e) => setForm(f => ({ ...f, isRootRoom: e.target.checked }))}
              className="w-4 h-4 max-lg:w-5 max-lg:h-5 rounded border-border bg-surface text-primary focus:ring-primary"
            />
            <label htmlFor="isRootRoom" className="text-text text-sm">
              Root Room
              <span className="text-text-muted text-xs ml-1">(new characters spawn here)</span>
            </label>
          </div>
        </div>
        <div className="mb-3">
          <label className="text-text-muted text-xs block mb-2">Exits</label>
          {ALL_DIRECTIONS.map((dir) => (
            <div key={dir} className="flex items-center gap-2 mb-2">
              <span className="w-[60px] text-text-muted text-xs">{dir}:</span>
              <SearchableSelect
                options={rooms.map(r => ({ id: String(r.id), name: `${r.name} (ID: ${r.id})` }))}
                value={form.exits[dir] ? String(form.exits[dir]) : ""}
                onChange={(val) => handleExitChange(dir, val)}
                placeholder="Pick destination..."
              />
              {form.exits[dir] && (
                <Button variant="ghost" size="sm" className="!px-1 !py-0.5 text-danger max-lg:min-h-[44px] max-lg:min-w-[44px]"
                  onClick={() => handleExitChange(dir, "")} aria-label={`Remove ${dir} exit`}>×</Button>
              )}
            </div>
          ))}
        </div>
        <div className="mb-3">
          <RoomZonesField
            selectedZoneIds={form.zoneIds}
            onChange={(next) => setForm(f => ({ ...f, zoneIds: next }))}
          />
        </div>
      </div>

      <div className="sticky bottom-0 z-10 px-4 py-3 border-t border-border bg-surface flex gap-2 justify-end max-lg:shadow-[0_-2px_6px_rgba(0,0,0,0.12)] lg:static">
        <Button variant="secondary" size="md" onClick={onCancel} className="max-lg:grow max-lg:min-h-[44px]">Cancel</Button>
        <Button variant="primary" size="md" onClick={handleSave} disabled={isUpdating || saving || !form.name.trim()} className="max-lg:grow max-lg:min-h-[44px]">
          {isUpdating || saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </>
  );
}
