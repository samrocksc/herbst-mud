import type { WSLine } from "../hooks/useMUDSocket";
import { chatLineClass } from "../lib/chatLines";

function styleClass(line: WSLine): string {
  switch (line.kind) {
    case "system":    return "text-accent font-bold";
    case "error":     return "text-danger font-bold";
    case "input":     return "text-accent";
    case "ping":      return "text-warning";
    case "notification": return "text-warning font-bold";
    case "chat":      return chatLineClass(line.channel ?? "");
    default:          return "";
  }
}

type Props = {
  lines: WSLine[]
};

// Combat lines are filtered out by their explicit kind (set by the combat
// engine in GameScreen) — they render in the CombatScreen log instead.
// No keyword sniffing: server text that merely says "damage" stays visible.
// Chat lines keep their channel prefix and per-channel colour.

export default function Scrollback({ lines }: Props) {
  return (
    <div className="flex flex-col min-h-full">
      {lines.filter((line) => line.kind !== "combat").map((line) => (
        line.text === "" ? (
          <div key={line.id} className="h-1" />
        ) : (
          <div key={line.id} className={`whitespace-pre-wrap break-words text-xs leading-relaxed ${styleClass(line)}`}>
            {line.text}
          </div>
        )
      ))}
    </div>
  );
}
