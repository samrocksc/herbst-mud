import { Button } from "../ui/Button";
import { type PadLayout, type PadSlot } from "../lib/padLayout";
import { type RoomExit } from "../lib/types";

type Props = {
  readonly layout: PadLayout;
  readonly onTapExit: (exit: RoomExit) => void;
};


function cardinalButton(slot: PadSlot, onTapExit: (exit: RoomExit) => void) {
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

export function MovePad({ layout, onTapExit }: Props) {
  return (
    <div className="grid gap-1 pt-2 shrink-0" style={{ gridTemplateColumns: "repeat(3, minmax(3rem, 1fr))" }}>
      {layout.overflow.length > 0 && (
        <div className="col-span-3 flex gap-1 overflow-x-auto py-1">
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
      )}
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
      <div className="col-span-3 grid grid-cols-3 gap-1 justify-items-center">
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
    </div>
  );
}
