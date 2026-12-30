import { Button } from "../Button";
import type { Room } from "./types";

type MapBreadcrumbProps = Readonly<{
  /** Current world's display name (world-store resolution is the caller's job). */
  worldLabel: string
  currentZLevel: number
  /** Enclosure drill stack, outermost → innermost (empty on the floor view). */
  drillStack: ReadonlyArray<Room>
  /** Jump handler: -1 = back to the floor; i = drill to drillStack[i]. */
  onExitToIndex: (index: number) => void
}>

/** Floor label matching the Z selector: G / +n / -n. */
function floorLabel(z: number): string {
  if (z === 0) return "G";
  return z > 0 ? `+${z}` : `${z}`;
}

/**
 * TASK-018: `World ▸ Floor ▸ [Enclosure ▸ interior]` in the map header.
 * Every segment navigates back up the drill stack without a reload; the
 * trailing "⬅ Back" button pops one level (or returns to the floor on the
 * outermost enclosure).
 */
export function MapBreadcrumb({ worldLabel, currentZLevel, drillStack, onExitToIndex }: MapBreadcrumbProps) {
  const backLabel = drillStack.length <= 1
    ? "⬅ Back to floor"
    : `⬅ Back to ${drillStack[drillStack.length - 2]?.name ?? "floor"}`;

  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-surface border-b border-border text-xs z-10" data-testid="map-breadcrumb">
      <button
        type="button"
        onClick={() => onExitToIndex(-1)}
        className="font-medium text-text hover:text-primary"
        aria-label="Back to world view"
      >
        {"🗺 "}
        {worldLabel}
      </button>
      <span className="text-text-muted">▸</span>
      <button
        type="button"
        onClick={() => onExitToIndex(-1)}
        className="font-medium text-text hover:text-primary"
        aria-label={`Back to floor ${floorLabel(currentZLevel)}`}
      >
        {"Floor "}
        {floorLabel(currentZLevel)}
      </button>
      {drillStack.map((room, index) => {
        const isCurrent = index === drillStack.length - 1;
        return (
          <span key={room.id} className="flex items-center gap-2">
            <span className="text-text-muted">▸</span>
            {isCurrent ? (
              <span className="font-semibold text-text" data-testid="breadcrumb-enclosure">
                {room.name}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onExitToIndex(index)}
                className="text-text hover:text-primary"
                aria-label={`Back to ${room.name}`}
              >
                {room.name}
              </button>
            )}
            <span className="text-text-muted">{"▸ interior"}</span>
          </span>
        );
      })}
      {drillStack.length > 0 && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onExitToIndex(drillStack.length - 2)}
          aria-label={backLabel}
          title={backLabel}
        >
          {backLabel}
        </Button>
      )}
    </div>
  );
}
