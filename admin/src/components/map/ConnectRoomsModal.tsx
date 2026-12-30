import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal } from "../Modal";
import { Button } from "../Button";
import { SearchableSelect, type SearchableSelectOption } from "../SearchableSelect";
import { ALL_DIRECTIONS, DirectionShortLabels } from "./DirectionUtils";
import type { ConnectRoomsPayload, Room } from "./types";

type ConnectRoomsModalProps = Readonly<{
  isOpen: boolean
  onClose: () => void
  rooms: ReadonlyArray<Room>
  /** TASK-018: hint shown when the tool is scoped to one enclosure (door-room convention). */
  scopeLabel?: string
  /** Source room preselected when the modal opens (e.g. the selected map room). */
  selectedRoomId?: number
  connecting?: boolean
  onConnect: (payload: ConnectRoomsPayload) => Promise<unknown>
}>

const VERTICAL_DIRS = new Set(["up", "down"]);

function roomOption(room: Room, withFloor: boolean): SearchableSelectOption {
  const name = room.name || `Room ${room.id}`;
  return withFloor
    ? { id: String(room.id), name: `${name} — floor ${room.posZ ?? 0}` }
    : { id: String(room.id), name };
}

/**
 * "Connect Rooms" tool: link an exit between two existing rooms. Source and
 * target are searchable selects over the world's rooms; directions come from
 * ALL_DIRECTIONS (the layout offsets plus up/down). Horizontal directions
 * restrict targets to the source's floor; up/down offers every floor with a
 * floor indicator. Reciprocal is default-on, un checked = one-way. Server
 * rejections (409 conflicts, 400/404) surface inline and keep the modal open.
 */
export function ConnectRoomsModal({
  isOpen,
  onClose,
  rooms,
  scopeLabel,
  selectedRoomId,
  connecting = false,
  onConnect,
}: ConnectRoomsModalProps) {
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [direction, setDirection] = useState("north");
  const [reciprocal, setReciprocal] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Re-seed per open: fresh defaults with the map's selected room as source.
  useEffect(() => {
    if (!isOpen) return;
    setSourceId(selectedRoomId != null ? String(selectedRoomId) : "");
    setTargetId("");
    setDirection("north");
    setReciprocal(true);
    setError(null);
  }, [isOpen, selectedRoomId]);

  const sourceRoom = useMemo(
    () => rooms.find((room) => String(room.id) === sourceId),
    [rooms, sourceId],
  );
  const targetRoom = useMemo(
    () => rooms.find((room) => String(room.id) === targetId),
    [rooms, targetId],
  );
  const vertical = VERTICAL_DIRS.has(direction);

  const sourceOptions = useMemo(
    () => rooms.map((room) => roomOption(room, false)),
    [rooms],
  );

  // Same-floor default: only u/d reaches across posZ levels (and labels them).
  const targetOptions = useMemo(() => {
    return rooms
      .filter((room) => String(room.id) !== sourceId)
      .filter((room) => vertical || (room.posZ ?? 0) === (sourceRoom?.posZ ?? 0))
      .map((room) => roomOption(room, vertical));
  }, [rooms, sourceId, sourceRoom, vertical]);

  const canConnect = Boolean(sourceId && targetId);

  const handleConnect = useCallback(() => {
    if (!sourceId || !targetId) return;
    setError(null);
    onConnect({
      sourceRoomId: Number(sourceId),
      direction,
      targetRoomId: Number(targetId),
      oneWay: !reciprocal,
    })
      .then(() => onClose())
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : "Failed to connect rooms");
      });
  }, [sourceId, targetId, direction, reciprocal, onConnect, onClose]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Connect Rooms">
      <div className="flex flex-col gap-3">
        {scopeLabel && (
          <p className="rounded bg-surface-muted p-2 text-xs text-text-muted" data-testid="connect-scope-label">
            {scopeLabel}
          </p>
        )}
        <SearchableSelect
          label="Source room"
          options={sourceOptions}
          value={sourceId}
          onChange={setSourceId}
          placeholder="Search source room…"
        />
        <div>
          <label className="text-text-muted text-xs block mb-1" htmlFor="connect-direction">Direction</label>
          <select
            id="connect-direction"
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            className="w-full p-2 bg-surface border border-border rounded text-text text-sm"
            aria-label="Exit direction"
          >
            {ALL_DIRECTIONS.map((dir) => (
              <option key={dir} value={dir}>
                {DirectionShortLabels[dir] ?? dir} — {dir}
              </option>
            ))}
          </select>
        </div>
        <SearchableSelect
          label={vertical ? "Target room (any floor)" : "Target room (same floor)"}
          options={targetOptions}
          value={targetId}
          onChange={setTargetId}
          placeholder="Search target room…"
        />
        {vertical && targetRoom && (
          <p className="text-xs text-text-muted" data-testid="floor-indicator">
            ▲▼ Cross-floor connect: target is on floor {targetRoom.posZ ?? 0}, source is on floor {sourceRoom?.posZ ?? 0}.
          </p>
        )}
        <label className="flex items-center gap-2 text-sm text-text">
          <input
            type="checkbox"
            checked={reciprocal}
            onChange={(e) => setReciprocal(e.target.checked)}
            aria-label="Create reciprocal exit"
          />
          Reciprocal exit (uncheck for one-way)
        </label>
        {error && (
          <p className="text-danger text-sm" role="alert" data-testid="connect-error">{error}</p>
        )}
        <div className="flex justify-end gap-2 mt-2">
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Cancel connect">
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleConnect}
            disabled={!canConnect || connecting}
            aria-label="Connect rooms"
          >
            {connecting ? "Connecting…" : "Connect"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
