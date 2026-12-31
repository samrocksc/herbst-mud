import { Button } from "../ui/Button";
import { type PadLayout, type PadSlot } from "../lib/padLayout";
import { type RoomExit } from "../lib/types";

type Props = {
  readonly layout: PadLayout;
  readonly onTapExit: (exit: RoomExit) => void;
  readonly variant?: "default" | "compact";
};

type ExitTap = (exit: RoomExit) => void;

function cardinalButton(slot: PadSlot, onTapExit: ExitTap) {
  return (
    <Button
      size="sm"
      variant="secondary"
      className="min-w-12 min-h-12 h-12 w-12"
      aria-label={`Go ${slot.direction}`}
      disabled={!slot.enabled || !slot.exit}
      onClick={() => {
        if (slot.enabled && slot.exit) onTapExit(slot.exit);
      }}
    >
      {slot.direction.charAt(0).toUpperCase()}
    </Button>
  );
}

function overflowRow(layout: PadLayout, compact: boolean, onTapExit: ExitTap) {
  return (
    <div className={compact ? "w-full flex gap-1 overflow-x-auto py-0.5" : "col-span-3 flex gap-1 overflow-x-auto py-1"}>
      {layout.overflow.map((exit) => (
        <Button
          key={`${exit.direction}-${exit.target}-${exit.label}`}
          size="sm"
          variant="ghost"
          className="min-h-12 shrink-0 border border-border"
          aria-label={`Go ${exit.direction}`}
          onClick={() => onTapExit(exit)}
        >
          <span className="font-bold text-accent">{exit.direction.charAt(0).toUpperCase()}</span>
          <span className="text-muted">{exit.label}</span>
        </Button>
      ))}
    </div>
  );
}

function crossGrid(layout: PadLayout, compact: boolean, onTapExit: ExitTap) {
  return (
    <div className={compact ? "grid grid-cols-3 gap-0.5" : "col-span-3 grid grid-cols-3 gap-1 justify-items-center"}>
      <div />
      {cardinalButton(layout.north, onTapExit)}
      <div />
      {cardinalButton(layout.west, onTapExit)}
      <div />
      {cardinalButton(layout.east, onTapExit)}
      <div />
      {cardinalButton(layout.south, onTapExit)}
      <div />
    </div>
  );
}

function shoulderButton(exit: RoomExit, symbol: string, onTapExit: ExitTap) {
  return (
    <Button
      size="sm"
      variant="secondary"
      className="min-h-12 px-4 text-[11px]"
      aria-label={`Go ${exit.direction}`}
      onClick={() => onTapExit(exit)}
    >
      {symbol} {exit.direction}
    </Button>
  );
}

export function MovePad({ layout, onTapExit, variant = "default" }: Props) {
  if (variant === "compact") {
    return (
      <div className="w-[150px] shrink-0 flex flex-col items-center gap-1">
        {layout.overflow.length > 0 && overflowRow(layout, true, onTapExit)}
        {layout.up && shoulderButton(layout.up, "↑", onTapExit)}
        {crossGrid(layout, true, onTapExit)}
        {layout.down && shoulderButton(layout.down, "↓", onTapExit)}
      </div>
    );
  }
  return (
    <div className="grid gap-1 pt-2 shrink-0" style={{ gridTemplateColumns: "repeat(3, minmax(3rem, 1fr))" }}>
      {layout.overflow.length > 0 && overflowRow(layout, false, onTapExit)}
      <div className="col-span-3 flex flex-wrap gap-1 justify-center">
        {layout.up && (
          <Button
            size="sm"
            variant="secondary"
            className="min-h-12 px-3"
            aria-label="Go up"
            onClick={() => onTapExit(layout.up!)}
          >
            U up
          </Button>
        )}
        {layout.down && (
          <Button
            size="sm"
            variant="secondary"
            className="min-h-12 px-3"
            aria-label="Go down"
            onClick={() => onTapExit(layout.down!)}
          >
            D down
          </Button>
        )}
      </div>
      {crossGrid(layout, false, onTapExit)}
    </div>
  );
}
