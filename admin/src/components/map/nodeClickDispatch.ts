import type { Room } from "./types";

export type NodeClickAction = "paint" | "select" | "edit" | "none";

type NodeClickDispatch = Readonly<{
  /** The room under the pointer, looked up by the caller. */
  room: Room | undefined
  /** Zone-paint mode is armed on the toolbar. */
  paintActive: boolean
  /** Tailwind `lg` breakpoint and up — the detail panel is visible. */
  isDesktop: boolean
  /** Toggles the room's zone membership (paint mode feedback). */
  onPaint: (room: Room) => void
  /** Selects the room into the detail panel. */
  onSelect: (room: Room) => void
  /** Opens the routed room editor (TASK-020), floor search riding along. */
  onEdit: (room: Room) => void
}>;

/**
 * TASK-029 mobile-first room editing: the node click/tap dispatch by
 * breakpoint. Paint mode wins over everything (a navigation would kill the
 * paint session, so it still toggles membership + selects for feedback);
 * ≥lg keeps the desktop select→detail-panel→Edit Room flow; below the lg
 * breakpoint there is no detail panel, so the tap navigates straight to
 * /map/rooms/$roomId/edit.
 */
export function resolveNodeClickAction({ room, paintActive, isDesktop, onPaint, onSelect, onEdit }: NodeClickDispatch): NodeClickAction {
  if (!room) return "none";
  if (paintActive) {
    onPaint(room);
    onSelect(room);
    return "paint";
  }
  if (isDesktop) {
    onSelect(room);
    return "select";
  }
  onEdit(room);
  return "edit";
}
