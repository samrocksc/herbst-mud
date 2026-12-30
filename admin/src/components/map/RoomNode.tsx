import { useCallback, memo } from "react";
import { Handle, Position } from "@xyflow/react";
import { NODE_W, NODE_H } from "./constants";
import { DirectionShortLabels } from "./DirectionUtils";
import type { Room, NPC, Equipment } from "./types";

// eslint-disable-next-line functional/no-mixed-types -- component props conventionally mix data fields and callback handlers
type RoomNodeProps = Readonly<{
  room: Room
  // Threaded by canvas callers (ReactFlowCanvas via positionAbsoluteX/Y);
  // MapCanvas omits it. The card body uses flow layout and never reads it.
  pos?: Readonly<{ x: number; y: number }>
  isSelected: boolean
  roomNpcs: ReadonlyArray<NPC>
  roomItems: ReadonlyArray<Equipment>
  rooms: ReadonlyArray<Room>
  zoom: number
  onSelect: (room: Room) => void
  // TASK-018 (ADR-0008): enclosure containment visuals — the "N inside"
  // badge (click = drill in), Mikey's dark double-ring on every enclosure,
  // and the light-pink tint ONLY on the Chef's Guild enclosure card.
  childCount?: number
  isChefGuild?: boolean
  onDrillIn?: (room: Room) => void
  // TASK-018 scope 5: zone color-coding reaches interior cards too. The
  // accent bar is skipped on the pink card so the enclosure visual stays
  // dominant.
  zoneColor?: string
  zoneLabel?: string
}>

// Enclosure rings: two stacked outlines, inline-styled so they survive the
// React Flow transform stack and can be asserted on the card's inline style.
const DARK_DOUBLE_RING = "0 0 0 2px #1e293b, 0 0 0 5px rgba(30, 41, 59, 0.45)";
const PINK_DOUBLE_RING = "0 0 0 2px #be185d, 0 0 0 5px rgba(190, 24, 93, 0.35)";

export const RoomNode = memo(function RoomNode({
  room,
  isSelected,
  roomNpcs,
  roomItems,
  rooms,
  onSelect,
  childCount = 0,
  isChefGuild = false,
  onDrillIn,
  zoneColor,
  zoneLabel,
}: RoomNodeProps) {
  const isEnclosure = childCount > 0;
  // Sam's binding decision (TASK-018): pink is an enclosure visual, NOT a
  // faction-gate visual — it applies only to the Chef's Guild enclosure.
  const isPink = Boolean(isChefGuild) && isEnclosure;

  const handleDrill = useCallback((e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (onDrillIn) onDrillIn(room);
  }, [room, onDrillIn]);

  const handleBadgeKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    e.stopPropagation();
    if (onDrillIn) onDrillIn(room);
  }, [room, onDrillIn]);

  const handleBodyClick = useCallback((e: React.MouseEvent) => {
    // The guild card's click IS the drill-in (Sam: "click = drill-in / zoom
    // to interior"); every other card keeps the TASK-019 selection contract.
    if (isPink && onDrillIn) {
      e.stopPropagation();
      onDrillIn(room);
      return;
    }
    onSelect(room);
  }, [isPink, onDrillIn, room, onSelect]);

  const handleBodyKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    if (isPink && onDrillIn) {
      onDrillIn(room);
      return;
    }
    onSelect(room);
  }, [isPink, onDrillIn, room, onSelect]);

  const isColored = room.isRootRoom || room.isStartingRoom || isSelected;

  const variantClass = isPink
    ? "bg-pink-200 text-pink-950 border-2 border-pink-400 hover:border-pink-600"
    : room.isRootRoom
      ? "bg-accent text-white"
      : room.isStartingRoom
        ? "bg-primary text-white"
        : isSelected
          ? "bg-yellow-400 text-black shadow-2xl border-4 border-red-600 ring-4 ring-yellow-200 scale-110 z-50"
          : "bg-surface text-text border-2 border-border hover:border-primary";

  const validExits: Array<[string, number]> = room.exits
    ? (Object.entries(room.exits) as Array<[string, number]>).filter(([, tid]) => rooms.some(r => r.id === tid))
    : [];

  const resolveRoomName = (id: number) => {
    const found = rooms.find(r => r.id === id);
    return found ? found.name : "Unknown Room";
  };

  return (
    <div
      data-room-id={room.id}
      data-enclosure={isEnclosure ? "true" : undefined}
      data-chef-guild={isPink ? "true" : undefined}
      role="button"
      tabIndex={0}
      aria-label={`${room.name} (Room ${room.id})`}
      onClick={handleBodyClick}
      onKeyDown={handleBodyKeyDown}
      className={`room-node relative overflow-hidden p-2 rounded-lg cursor-pointer transition-all select-none ${variantClass}`}
      style={{
        zIndex: isSelected ? 50 : 1,
        width: NODE_W,
        height: NODE_H,
        ...(isEnclosure ? { boxShadow: isPink ? PINK_DOUBLE_RING : DARK_DOUBLE_RING } : {}),
      }}
    >
      {zoneColor && !isPink && (
        <span
          aria-hidden="true"
          title={zoneLabel}
          data-testid="zone-color-accent"
          className="absolute left-0 top-0 h-full w-[3px]"
          style={{ backgroundColor: zoneColor }}
        />
      )}
      {isEnclosure && onDrillIn && (
        <span
          role="button"
          tabIndex={0}
          data-testid="enclosure-badge"
          aria-label={`Enter ${room.name} interior (${childCount} rooms inside)`}
          onClick={handleDrill}
          onKeyDown={handleBadgeKeyDown}
          className={`absolute top-1 right-1 z-10 text-[9px] leading-none px-1.5 py-0.5 rounded font-semibold whitespace-nowrap ${
            isPink ? "bg-pink-600 text-white hover:bg-pink-500" : "bg-slate-900/85 text-white hover:bg-slate-800"
          }`}
        >
          {"🏛 "}
          {childCount}
          {" inside"}
        </span>
      )}
      <div className={`font-bold text-xs text-center truncate w-full ${isColored ? "text-white" : "text-text"}`}>
        {room.name}
        {room.isRootRoom && " 🏠"}
        {room.isStartingRoom && !room.isStartingRoom && " ⭐"}
      </div>
      <div className={`text-xs text-center ${isColored ? "text-white/80" : "text-text-muted"}`}>
        #{room.id}
      </div>
      <div className="flex justify-center gap-1 mt-1">
        {roomNpcs.length > 0 && (
          <span className={`text-[10px] ${isColored ? "text-white/90" : "text-warning"}`} title={`${roomNpcs.length} NPCs`}>
            👥{roomNpcs.length}
          </span>
        )}
        {roomItems.length > 0 && (
          <span className={`text-[10px] ${isColored ? "text-white/80" : "text-success"}`} title={`${roomItems.length} items`}>
            📦{roomItems.length}
          </span>
        )}
      </div>
      {validExits.length > 0 && (
        <div className="flex flex-col items-center gap-0.5 mt-0.5">
          {validExits.map(([dir, targetId]) => {
            const label = DirectionShortLabels[dir as keyof typeof DirectionShortLabels] ?? dir;
            return (
              <span
                key={dir}
                className={`text-[8px] leading-tight w-full truncate text-center ${
                  dir === "up" ? isColored ? "text-white/90" : "text-warning"
                  : dir === "down" ? isColored ? "text-white/80" : "text-success"
                  : isColored ? "text-white/70" : "text-text-muted"
                }`}
              >
                {label}: {resolveRoomName(targetId)}
              </span>
            );
          })}
        </div>
      )}
      <Handle type="target" position={Position.Top} id="north" style={{ visibility: "hidden" }} />
      <Handle type="source" position={Position.Top} id="north" style={{ visibility: "hidden" }} />
      <Handle type="target" position={Position.Bottom} id="south" style={{ visibility: "hidden" }} />
      <Handle type="source" position={Position.Bottom} id="south" style={{ visibility: "hidden" }} />
      <Handle type="target" position={Position.Right} id="east" style={{ visibility: "hidden" }} />
      <Handle type="source" position={Position.Right} id="east" style={{ visibility: "hidden" }} />
      <Handle type="target" position={Position.Left} id="west" style={{ visibility: "hidden" }} />
      <Handle type="source" position={Position.Left} id="west" style={{ visibility: "hidden" }} />
    </div>
  );
});
