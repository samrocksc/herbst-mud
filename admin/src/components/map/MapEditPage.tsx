/* eslint-disable functional/prefer-immutable-types -- page-level editor state, functional-lite */
import { useCallback, useState } from "react";
import { useRooms } from "../../hooks/useRooms";
import { Button } from "../Button";
import { Modal } from "../Modal";
import { FormError } from "../fields/FormError";
import { showToast } from "../Toast";
import { RoomEditor } from "./RoomEditor";
import { RoomOccupants } from "./RoomOccupants";

/**
 * Search params handed back to the caller for the /map return navigation.
 * Floor 0 is the map's implicit default, so it is omitted — mirroring the
 * map's own updateSearchParams convention.
 */
export type MapReturnSearch = Readonly<{
  room?: number
  floor?: number
}>;

type MapEditPageProps = Readonly<{
  /** Raw `$roomId` route param; parsed here so bad ids render inline errors. */
  roomIdRaw: string
  /** Floor selected on the origin map; defaults to the room's posZ. */
  returnFloor?: number
  /** Navigates back to /map (room selected on save/cancel, per §3.3). */
  onNavigateBack: (search: MapReturnSearch) => void
}>;

const buildSearch = (room?: number, floor?: number): MapReturnSearch => ({
  ...(room != null ? { room } : {}),
  ...(floor != null && floor !== 0 ? { floor } : {}),
});

/**
 * Routed room-edit page (design spec §4): loads the room keyed by the URL id,
 * reuses the RoomEditor field vocabulary, and returns to the map with the
 * room selected and the floor restored. Deep-linkable: a fresh tab lands
 * straight here; unknown/invalid ids render the inline error style.
 */
export function MapEditPage({ roomIdRaw, returnFloor, onNavigateBack }: MapEditPageProps) {
  const { rooms, isLoading, isError, error } = useRooms();
  const roomId = Number(roomIdRaw);
  const validId = Number.isInteger(roomId) && roomId > 0;
  const room = validId ? rooms.find((r) => r.id === roomId) ?? null : null;

  // Dirty-change guard: breadcrumb crumbs, "Back to map" and Cancel all route
  // through requestAbandon; with dirty fields the destination is parked behind
  // the existing confirm-modal style until the user picks a side.
  const [dirty, setDirty] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [pendingDestination, setPendingDestination] = useState<MapReturnSearch | null>(null);

  const originFloor = returnFloor ?? room?.posZ ?? 0;
  // Abort states (invalid/loading/not-found) have no room context to restore;
  // the room-present page returns to the origin floor via backSearch.
  const escapeSearch = buildSearch(undefined, returnFloor);
  const backSearch = buildSearch(roomId, originFloor);

  const requestAbandon = useCallback((dest: MapReturnSearch) => {
    if (dirty) {
      setPendingDestination(dest);
      setDiscardConfirmOpen(true);
      return;
    }
    onNavigateBack(dest);
  }, [dirty, onNavigateBack]);

  const keepEditing = useCallback(() => {
    setDiscardConfirmOpen(false);
    setPendingDestination(null);
  }, []);

  const confirmDiscard = useCallback(() => {
    setDiscardConfirmOpen(false);
    if (pendingDestination) onNavigateBack(pendingDestination);
  }, [onNavigateBack, pendingDestination]);

  // §3.3 state restoration: Save returns to the map with the room selected
  // and the floor the room now lives on (posZ edits commit with the save).
  const handleSaved = useCallback((savedPosZ: number) => {
    showToast("Room updated", "success");
    setDirty(false);
    onNavigateBack(buildSearch(roomId, savedPosZ));
  }, [onNavigateBack, roomId]);

  return (
    <div className="w-full max-w-[920px] mx-auto p-3 lg:p-4 space-y-3">
      {/* Top bar — same posture as the map toolbar. */}
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h1 className="m-0 text-lg font-bold text-text">Edit Room</h1>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline font-mono text-[10.5px] bg-surface border border-border rounded px-2 py-0.5 text-text-muted">
            /map/rooms/{validId ? roomId : roomIdRaw}/edit · deep-linkable
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => requestAbandon(room ? backSearch : escapeSearch)}
          >
            ⬅ Back to map
          </Button>
        </div>
      </div>

      {room && (
        <nav
          aria-label="Edit origin context"
          className="flex items-center gap-1.5 flex-wrap px-3 py-1.5 bg-surface border border-border rounded text-[12.5px]"
        >
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => requestAbandon(buildSearch())}
            title="Abandon the edit and return to the world map"
          >
            World
          </button>
          <span className="text-text-muted">▸</span>
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => requestAbandon(buildSearch(undefined, originFloor))}
            title="Abandon the edit and return to this floor"
          >
            Floor {originFloor}
          </button>
          <span className="text-text-muted">▸</span>
          <span className="bg-accent text-[#7c2d12] font-semibold rounded px-2 py-0.5">
            {room.name} (#{room.id})
          </span>
          <span className="ml-auto text-[10.5px] text-text-muted">
            after Save/Cancel you return here
          </span>
        </nav>
      )}

      {!validId && (
        <FormError message={`Invalid room id: "${roomIdRaw}".`} />
      )}
      {validId && isLoading && (
        <div className="p-3 text-text-muted text-sm">Loading room #{roomId}…</div>
      )}
      {validId && !isLoading && isError && (
        <FormError message={error instanceof Error ? error.message : "Failed to load rooms."} />
      )}
      {validId && !isLoading && !isError && !room && (
        <FormError
          message={`Room #${roomId} was not found. It may belong to another world or no longer exist.`}
        />
      )}

      {room && (
        <section className="bg-surface border border-border rounded-lg w-full lg:max-w-[720px] lg:mx-auto">
          <div className="px-4 pt-4">
            <h2 className="m-0 text-base font-semibold text-text">
              Edit Room — {room.name} (#{room.id})
            </h2>
            <p className="text-[11px] text-text-muted mt-0.5 mb-3">
              Floor {originFloor} · version {room.version ?? "?"}
            </p>
          </div>
          <RoomEditor
            room={room}
            onCancel={() => requestAbandon(backSearch)}
            onSaved={handleSaved}
            onDirtyChange={setDirty}
          />
        </section>
      )}

      {room && <RoomOccupants roomId={roomId} />}

      <Modal isOpen={discardConfirmOpen} onClose={keepEditing} title="Discard changes?">
        <p className="text-text mb-4">
          You have unsaved changes to this room. Discard them and leave the edit page?
        </p>
        <div className="flex gap-2 justify-end">
          <Button variant="secondary" onClick={keepEditing}>Keep editing</Button>
          <Button variant="danger" onClick={confirmDiscard}>Discard changes</Button>
        </div>
      </Modal>
    </div>
  );
}
