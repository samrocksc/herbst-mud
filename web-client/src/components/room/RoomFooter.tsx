import { useEffect, useState, type ReactNode } from "react";

type RoomFooterProps = {
  readonly leadingSlot: ReactNode;
  readonly padSlot: ReactNode;
  readonly trailingSlot: ReactNode;
  readonly contextSlot: ReactNode;
};

// Deltas below this are pinch-zoom shims, not the software keyboard.
const KEYBOARD_MIN_INSET_PX = 80;

function keyboardInset(vv: VisualViewport, innerHeight: number): number {
  const hidden = Math.round(innerHeight - vv.height - vv.offsetTop);
  return hidden > KEYBOARD_MIN_INSET_PX ? hidden : 0;
}

function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    const update = () => setInset(keyboardInset(vv, window.innerHeight));
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    update();
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/**
 * Pinned bottom-bar shell: three columns (lists | pad | list + slot); side
 * columns clip, main page scroll above stays single. Lifts above the software
 * keyboard via a visualViewport inset so the bar never occludes the input.
 */
export function RoomFooter({ leadingSlot, padSlot, trailingSlot, contextSlot }: Readonly<RoomFooterProps>) {
  const kbInset = useKeyboardInset();
  return (
    <footer className="shrink-0 bg-surface px-2 py-2" style={{ marginBottom: kbInset }}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 items-start">
        <div className="min-w-0 max-h-32 overflow-y-auto">{leadingSlot}</div>
        <div className="min-w-0 flex items-center justify-center">{padSlot}</div>
        <div className="min-w-0 flex flex-col gap-2">
          <div className="min-h-0 max-h-32 overflow-y-auto">{trailingSlot}</div>
          {contextSlot != null && <div className="shrink-0">{contextSlot}</div>}
        </div>
      </div>
    </footer>
  );
}
