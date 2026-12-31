/* eslint-disable functional/immutable-data -- closure state is the point of this module */

/**
 * TASK-029 drag-vs-tap guard: React Flow still fires the node click after a
 * finished node drag whenever the pointer-up lands on the node, so a drag
 * would be followed by the click path (re-selecting the dragged room — and,
 * with TASK-029's breakpoint dispatch, opening the editor on mobile).
 *
 * The guard tracks whether the pointer actually moved during the drag
 * (`onNodeDrag` only fires past React Flow's drag threshold, so a plain tap
 * never raises it), then lets the click handler consume the flag. The
 * reset-on-drag-end is parked in a macrotask so the click event — which
 * fires after drag-stop but before timers — sees the flag first.
 */
export function createDragTapGuard() {
  let movedSinceDragStart = false;
  let resetTimer: number | undefined;

  return {
    /** A fresh drag begins: forget any stale movement flag. */
    noteDragStart(): void {
      movedSinceDragStart = false;
    },
    /** The pointer moved while dragging — a real drag, not a tap. */
    noteDragMove(): void {
      movedSinceDragStart = true;
    },
    /**
     * The drag ended: schedule the flag reset after the click event that
     * may follow the drag-end mouseup (timers run after the click dispatch).
     */
    noteDragEnd(): void {
      if (resetTimer != null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        movedSinceDragStart = false;
        resetTimer = undefined;
      }, 0);
    },
    /**
     * True when this click ends a drag that moved the pointer; the flag is
     * consumed so the next genuine tap passes through.
     */
    consumeDragClick(): boolean {
      const wasDrag = movedSinceDragStart;
      movedSinceDragStart = false;
      return wasDrag;
    },
  };
}

export type DragTapGuard = ReturnType<typeof createDragTapGuard>;
