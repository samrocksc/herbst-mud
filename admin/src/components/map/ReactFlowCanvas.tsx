/* eslint-disable functional/no-mixed-types, no-restricted-syntax -- interface is the established React Flow prop shape; data + handler props are intentional */
import { useMemo } from "react";
import {
  ReactFlow,
  type Node,
  type Edge,
  type NodeTypes,
  type OnNodesChange,
  type XYPosition,
  MiniMap,
  Controls,
  Background,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { RoomNode } from "./RoomNode";
import { createDragTapGuard, type DragTapGuard } from "./dragTapGuard";
import { useIsDesktopViewport } from "../../hooks/useIsDesktopViewport";

interface ReactFlowCanvasProps {
  nodes: ReadonlyArray<Node>
  edges: ReadonlyArray<Edge>
  onNodesChange?: OnNodesChange
  onNodeClick?: (roomId: number) => void
  onNodeDragStop?: (roomId: number, position: XYPosition) => void
  /**
   * Zone-highlight dimming (Z slice): node wrappers carrying these room ids
   * are marked `zone-dim` (CSS opacity). Null/undefined = no highlight mode.
   */
  dimRoomIds?: ReadonlySet<number> | null
}

// Module scope: a nodeTypes object recreated per render remounts every node.
const nodeTypes: NodeTypes = {
  room: ({ data, selected, positionAbsoluteX, positionAbsoluteY }) => (
    <RoomNode
      {...data}
      pos={{ x: positionAbsoluteX, y: positionAbsoluteY }}
      isSelected={selected}
      zoom={1}
    />
  ),
};

export function ReactFlowCanvas({ nodes, edges, onNodesChange, onNodeClick, onNodeDragStop, dimRoomIds }: ReactFlowCanvasProps) {
  // TASK-029: stable drag-vs-tap guard for this canvas — a click that ends a
  // real node drag must not re-run the selection/navigation click handler.
  const dragTapGuard = useMemo<DragTapGuard>(() => createDragTapGuard(), []);
  const memoizedNodes = useMemo(() => {
    if (!dimRoomIds || dimRoomIds.size === 0) return [...nodes];
    return nodes.map((n) => {
      const data = n.data as { room?: { id?: number } } | undefined;
      const roomId = data?.room?.id ?? Number(String(n.id).replace(/^room-/, ""));
      const dimmed = roomId != null && dimRoomIds.has(roomId);
      return dimmed ? { ...n, className: "zone-dim" } : n;
    });
  }, [nodes, dimRoomIds]);
  const memoizedEdges = useMemo(() => [...edges], [edges]);

  const handleNodeClick = useMemo(() => {
    if (!onNodeClick) return undefined;
    return (_event: unknown, node: Node) => {
      // TASK-029: a click that ends a real node drag is not a tap.
      if (dragTapGuard.consumeDragClick()) return;
      const data = node.data as { room?: unknown } | undefined;
      const dataRoom = data?.room as { id?: number } | undefined;
      const roomId = dataRoom?.id ?? Number(String(node.id).replace(/^room-/, ""));
      if (roomId != null && Number.isFinite(roomId) && roomId > 0) {
        onNodeClick(roomId);
      }
    };
  }, [onNodeClick, dragTapGuard]);

  const handleDragStop = useMemo(() => {
    if (!onNodeDragStop) return undefined;
    return (_event: unknown, node: Node) => {
      const data = node.data as { room?: unknown } | undefined;
      const dataRoom = data?.room as { id?: number } | undefined;
      const roomId = dataRoom?.id ?? Number(String(node.id).replace(/^room-/, ""));
      if (roomId != null && Number.isFinite(roomId) && roomId > 0) {
        onNodeDragStop(roomId, node.position);
      }
    };
  }, [onNodeDragStop]);

  // TASK-029: the guard rides React Flow's drag lifecycle. onNodeDrag only
  // fires once the pointer has actually moved (past React Flow's drag
  // threshold), so a movementless press never raises the flag; the RF-level
  // drag-stop wrapper stays installed unconditionally so the flag resets even
  // when the consumer passes no onNodeDragStop.
  const handleDragStart = useMemo(() => () => dragTapGuard.noteDragStart(), [dragTapGuard]);
  const handleNodeDragMove = useMemo(() => () => dragTapGuard.noteDragMove(), [dragTapGuard]);
  const handleRfDragStop = useMemo(() => {
    return (event: unknown, node: Node) => {
      dragTapGuard.noteDragEnd();
      handleDragStop?.(event, node);
    };
  }, [handleDragStop, dragTapGuard]);

  const isDesktop = useIsDesktopViewport();

  return (
    <ReactFlow
      nodes={memoizedNodes}
      edges={memoizedEdges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeClick={handleNodeClick}
      onNodeDragStart={handleDragStart}
      onNodeDrag={handleNodeDragMove}
      onNodeDragStop={handleRfDragStop}
      fitView
      proOptions={{ hideAttribution: true }}
      minZoom={0.5}
      maxZoom={2}
    >
      <Background />
      {isDesktop && <MiniMap />}
      <Controls />
    </ReactFlow>
  );
}
