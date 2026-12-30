/* eslint-disable functional/no-mixed-types */
import { useEffect, useRef, useState } from "react";
import { Button } from "../Button";
import { Tooltip } from "../Tooltip";

type MapToolbarProps = Readonly<{
  currentZLevel: number
  zLevels: ReadonlyArray<number>
  zoom: number
  onZoom: (delta: number) => void
  onResetView?: () => void
  onRelayout?: () => void
  onCleanupOrphanExits?: () => void
  onConnectRooms?: () => void
  onNewRoom?: () => void
  onGoToFloor: (z: number) => void
  onAddFloor: () => void
  onDeleteFloor: () => void
  /** TASK-018: set while an enclosure drill-in is open (floor ops stay out of interior views). */
  floorControlsDisabled?: boolean
}>

export function MapToolbar({
  currentZLevel,
  zLevels,
  zoom,
  onZoom,
  onResetView,
  onRelayout,
  onCleanupOrphanExits,
  onConnectRooms,
  onNewRoom,
  onGoToFloor,
  onAddFloor,
  onDeleteFloor,
  floorControlsDisabled = false,
}: MapToolbarProps) {
  const minZ = zLevels.length > 0 ? zLevels[0] : 0
  const hasCurrentFloor = zLevels.includes(currentZLevel)

  // The "+" control (TASK-012): one menu for the two room-creation paths —
  // building a blank room without a selected parent and connecting two
  // existing rooms.
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const addMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!addMenuOpen) return
    function handleDocumentClick(e: MouseEvent) {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", handleDocumentClick)
    return () => document.removeEventListener("mousedown", handleDocumentClick)
  }, [addMenuOpen])

  return (
    <div className="p-3 bg-surface-muted border-b border-border flex flex-wrap justify-between items-center gap-2">
      <h1 className="m-0 text-text text-lg">Map Builder — Floor {currentZLevel}</h1>

      <div className="flex gap-2 items-center flex-wrap">
        {/* Z-level controls */}
        <div className="flex gap-1 items-center bg-surface rounded border border-border px-2 py-1">
          <span className="text-text-muted text-xs mr-1">Z:</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onGoToFloor(currentZLevel - 1)}
            disabled={currentZLevel <= minZ}
            title={`Go down to floor ${currentZLevel - 1}`}
            aria-label="Go down a floor"
          >
            ▼
          </Button>
          <select
            value={hasCurrentFloor ? currentZLevel : ""}
            onChange={(e) => onGoToFloor(Number(e.target.value))}
            className="bg-transparent text-text text-xs border-none focus:outline-none"
            title="Jump to floor"
            aria-label="Jump to floor"
          >
            {!hasCurrentFloor && <option value="">{currentZLevel} (empty)</option>}
            {zLevels.map((z) => (
              <option key={z} value={z}>
                {z === 0 ? "G" : z > 0 ? `+${z}` : `${z}`}
              </option>
            ))}
          </select>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onGoToFloor(currentZLevel + 1)}
            title={`Add a new floor at ${currentZLevel + 1}`}
            aria-label="Add floor above"
          >
            ▲
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onAddFloor}
            title="Add empty floor (jump to it)"
            aria-label="Add empty floor"
          >
            +
          </Button>
          <Tooltip content={floorControlsDisabled ? "Exit the enclosure before deleting floors" : "Delete all rooms on the current floor"}>
            <Button
              variant="ghost"
              size="sm"
              onClick={onDeleteFloor}
              disabled={floorControlsDisabled || zLevels.length <= 1}
              aria-label="Delete current floor"
            >
              🗑
            </Button>
          </Tooltip>
        </div>

        {/* Zoom controls */}
        <Button variant="secondary" size="sm" onClick={() => onZoom(-0.25)} aria-label="Zoom out">−</Button>
        <span className="text-text-muted text-xs w-12 text-center">{Math.round(zoom * 100)}%</span>
        <Button variant="primary" size="sm" onClick={() => onZoom(0.25)} aria-label="Zoom in">+</Button>

        {onResetView && (
          <Tooltip content="Reset zoom and pan to default">
            <Button
              variant="outline"
              size="sm"
              onClick={onResetView}
              aria-label="Reset zoom and pan to default"
            >
              ↺ Reset
            </Button>
          </Tooltip>
        )}
        {onRelayout && (
          <Tooltip content="Auto-relax overlapping nodes">
            <Button
              variant="ghost"
              size="sm"
              onClick={onRelayout}
              aria-label="Auto-relax overlapping nodes"
            >
              ✨
            </Button>
          </Tooltip>
        )}
        {onCleanupOrphanExits && (
          <Tooltip content="Remove exits pointing to deleted rooms">
            <Button
              variant="ghost"
              size="sm"
              onClick={onCleanupOrphanExits}
              aria-label="Remove exits pointing to deleted rooms"
            >
              🧹
            </Button>
          </Tooltip>
        )}
        {(onNewRoom || onConnectRooms) && (
          <div className="relative" ref={addMenuRef}>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setAddMenuOpen((v) => !v)}
              aria-label="Add room or connect rooms"
              aria-expanded={addMenuOpen}
              title="New room / connect rooms"
            >
              + ▾
            </Button>
            {addMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-48 bg-surface border border-border rounded shadow-lg z-30 py-1">
                {onNewRoom && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onNewRoom();
                    }}
                    className="w-full text-left px-3 py-1.5 text-sm text-text hover:bg-surface-hover"
                  >
                    🆕 New Room
                  </button>
                )}
                {onConnectRooms && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onConnectRooms();
                    }}
                    className="w-full text-left px-3 py-1.5 text-sm text-text hover:bg-surface-hover"
                  >
                    🔗 Connect Rooms
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
