/**
 * components/FlowCanvas.tsx
 * Flow Mode: every screen is a node that lists its numbered options, and each
 * option carries its own connection point. Drag from an option's dot to another
 * screen to route it there; select a link and press Delete to unroute it.
 *
 * The canvas edits the same project as the screen editor — a connection made
 * here is the option `target` the simulator and exporters read.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useUpdateNodeInternals,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { USSDProject } from "../models/types";
import { optionRoutes, outboundEdges, titleOfScreen } from "../core/flow-graph";
import { flowProject, flowSteps } from "../core/flows";
import { FlowPanel } from "./FlowPanel";
import { useProjectStore } from "../store/useProjectStore";
import { OPTION_HANDLE, SUBMIT_HANDLE, applyConnection } from "./flow-connect";

type Row = { lineIndex: number; number: number; label: string; linked: boolean };

type ScreenData = {
  title: string;
  rows: Row[];
  input?: { label: string; linked: boolean };
  isStart: boolean;
  isContinuation: boolean;
  selected: boolean;
  selectedLine: number | null;
  onPickLine: (lineIndex: number) => void;
};
type ScreenNode = Node<ScreenData, "screen">;

const NODE_W = 232;
const COL_GAP = 110;
const ROW_GAP = 40;

function ScreenFlowNode({ data }: NodeProps<ScreenNode>) {
  return (
    <div className={"fnode" + (data.selected ? " selected" : "")}>
      {/* Anything can route into a screen, so the drop zone is the whole left
          edge rather than a dot you have to hit precisely. */}
      <Handle type="target" position={Position.Left} className="fhandle-in" />

      <div className="fnode-head">
        <span className="fnode-title">{data.title}</span>
        {data.isStart && <span className="fnode-badge start">START</span>}
        {data.isContinuation && <span className="fnode-badge">PAGE 2+</span>}
      </div>

      {data.rows.length === 0 && !data.input && (
        <div className="fnode-empty">No options — end of the flow</div>
      )}

      {data.rows.map((row) => (
        <div
          key={row.lineIndex}
          className={
            "fnode-row" +
            (row.linked ? " linked" : "") +
            (data.selectedLine === row.lineIndex ? " active" : "")
          }
          onClick={(e) => {
            e.stopPropagation();
            data.onPickLine(row.lineIndex);
          }}
          title={row.linked ? "Linked — drag the dot to re-route" : "Drag the dot to a screen"}
        >
          <span className="fnode-key">{row.number}</span>
          <span className="fnode-label">{row.label || "(untitled option)"}</span>
          <Handle
            type="source"
            position={Position.Right}
            id={OPTION_HANDLE + row.lineIndex}
            className={"fhandle" + (row.linked ? " linked" : "")}
          />
        </div>
      ))}

      {data.input && (
        <div className={"fnode-row input" + (data.input.linked ? " linked" : "")} title="Where Send goes">
          <span className="fnode-key">↵</span>
          <span className="fnode-label">{data.input.label}</span>
          <Handle
            type="source"
            position={Position.Right}
            id={SUBMIT_HANDLE}
            className={"fhandle" + (data.input.linked ? " linked" : "")}
          />
        </div>
      )}
    </div>
  );
}

const nodeTypes = { screen: ScreenFlowNode };

/** Breadth-first depth from the entry screen — drives the default columns. */
function layoutPositions(project: USSDProject): Map<string, { x: number; y: number }> {
  const logical = project.screens.filter((s) => !s.isContinuation);
  const adjacency = new Map<string, string[]>();
  for (const e of outboundEdges(project)) {
    const list = adjacency.get(e.from) ?? [];
    list.push(e.to);
    adjacency.set(e.from, list);
  }

  const depth = new Map<string, number>();
  const root = logical[0];
  if (root) {
    depth.set(root.id, 0);
    const queue = [root.id];
    while (queue.length) {
      const id = queue.shift()!;
      const d = depth.get(id)!;
      for (const to of adjacency.get(id) ?? []) {
        if (!depth.has(to)) {
          depth.set(to, d + 1);
          queue.push(to);
        }
      }
    }
  }

  // Unreachable screens get parked in a column of their own on the right.
  const maxDepth = Math.max(0, ...[...depth.values()]);
  const columns = new Map<number, string[]>();
  for (const s of project.screens) {
    const d = s.isContinuation ? maxDepth + 1 : (depth.get(s.id) ?? maxDepth + 1);
    const list = columns.get(d) ?? [];
    list.push(s.id);
    columns.set(d, list);
  }

  const positions = new Map<string, { x: number; y: number }>();
  const heightOf = (id: string) => {
    const screen = project.screens.find((s) => s.id === id);
    if (!screen) return 90;
    const rows = optionRoutes(screen).length + (screen.input.type !== "none" ? 1 : 0);
    return 46 + Math.max(1, rows) * 24;
  };
  for (const [d, ids] of columns) {
    let y = 0;
    for (const id of ids) {
      positions.set(id, { x: d * (NODE_W + COL_GAP), y });
      y += heightOf(id) + ROW_GAP;
    }
  }
  return positions;
}

/** The provider has to sit above the editor so it can use React Flow's hooks. */
export function FlowCanvas() {
  const flowId = useProjectStore((s) => (s.project.flows?.some((f) => f.id === s.activeFlowId) ? s.activeFlowId : null));
  return (
    <div className="flow-view">
      <FlowPanel />
      {/* A flow has a layout of its own, so switching starts a fresh canvas. */}
      <ReactFlowProvider key={flowId ?? "all"}>
        <FlowEditor flowId={flowId} />
      </ReactFlowProvider>
    </div>
  );
}

/** Screens of one flow in reading order, a few to a row. */
const FLOW_COLUMNS = 4;

function flowPositions(ids: string[]): Map<string, { x: number; y: number }> {
  return new Map(
    ids.map((id, i) => [
      id,
      { x: (i % FLOW_COLUMNS) * (NODE_W + COL_GAP), y: Math.floor(i / FLOW_COLUMNS) * 270 },
    ])
  );
}

function FlowEditor({ flowId }: { flowId: string | null }) {
  const whole = useProjectStore((s) => s.project);
  /** The whole project, or only the screens and links one flow uses. */
  const project = useMemo<USSDProject>(() => {
    const flow = whole.flows?.find((f) => f.id === flowId);
    if (!flow) return whole;
    const steps = flowSteps(whole, flow);
    const own = flowProject(whole, flow);
    const screens = steps.map((step, i) => {
      const next = steps[i + 1]?.screen;
      const screen = own.screens.find((s) => s.id === step.screen)!;
      return {
        ...screen,
        onSubmit: screen.onSubmit === next ? next : undefined,
        onInvalid: undefined,
        lines: screen.lines.map((l, n) => {
          const taken = next && optionRoutes(screen).some((r) => r.lineIndex === n && String(r.number) === screen.slideAnswer);
          return taken ? l : { ...l, target: undefined };
        }),
      };
    });
    return { ...own, screens };
  }, [whole, flowId]);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const selectedLine = useProjectStore((s) => s.selectedLine);
  const selectScreen = useProjectStore((s) => s.selectScreen);
  const selectLine = useProjectStore((s) => s.selectLine);
  const setLineTarget = useProjectStore((s) => s.setLineTarget);
  const setOnSubmit = useProjectStore((s) => s.setOnSubmit);
  const setView = useProjectStore((s) => s.setView);

  const [nodes, setNodes, onNodesChange] = useNodesState<ScreenNode>([]);
  /** True while a link is being dragged, so the canvas can flag drop targets. */
  const [connecting, setConnecting] = useState(false);
  const updateNodeInternals = useUpdateNodeInternals();

  // Rebuild nodes from the project, keeping any position the user has dragged.
  useEffect(() => {
    const fallback = flowId ? flowPositions(project.screens.map((s) => s.id)) : layoutPositions(project);
    const entryId = project.screens.find((s) => !s.isContinuation)?.id;
    setNodes((previous) => {
      // Editing a flow's steps lays it out again; the whole project stays put.
      const kept = new Map(flowId ? [] : previous.map((n) => [n.id, n.position] as const));
      return project.screens.map((screen): ScreenNode => {
        const routes = optionRoutes(screen);
        return {
          id: screen.id,
          type: "screen",
          position: kept.get(screen.id) ?? fallback.get(screen.id) ?? { x: 0, y: 0 },
          data: {
            title: titleOfScreen(screen),
            rows: routes.map((r) => ({
              lineIndex: r.lineIndex,
              number: r.number,
              label: r.label,
              linked: !!r.target,
            })),
            input:
              screen.input.type !== "none"
                ? {
                    label: screen.input.prompt || screen.input.type,
                    linked: !!screen.onSubmit,
                  }
                : undefined,
            isStart: screen.id === entryId,
            isContinuation: screen.isContinuation === true,
            selected: screen.id === currentScreenId,
            selectedLine:
              selectedLine && selectedLine.screenId === screen.id ? selectedLine.index : null,
            onPickLine: (lineIndex: number) => selectLine(screen.id, lineIndex),
          },
        };
      });
    });
  }, [project, flowId, currentScreenId, selectedLine, selectLine, setNodes]);

  // Each option renders its own handle, so the set of handles changes whenever
  // options are added, removed or re-ordered. Without this, React Flow keeps
  // measuring the old handles and a drag from a new one silently does nothing.
  useEffect(() => {
    updateNodeInternals(project.screens.map((s) => s.id));
  }, [project.screens, updateNodeInternals]);

  const edges = useMemo<Edge[]>(() => {
    const out: Edge[] = [];
    for (const screen of project.screens) {
      for (const route of optionRoutes(screen)) {
        if (!route.target) continue;
        out.push({
          id: screen.id + ":" + route.lineIndex,
          source: screen.id,
          sourceHandle: OPTION_HANDLE + route.lineIndex,
          target: route.target,
          label: String(route.number),
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          className: "fedge",
        });
      }
      if (screen.onSubmit) {
        out.push({
          id: screen.id + ":submit",
          source: screen.id,
          sourceHandle: SUBMIT_HANDLE,
          target: screen.onSubmit,
          label: "send",
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          className: "fedge fedge-submit",
        });
      }
      if (screen.onInvalid) {
        // Set in the Properties panel; it shares the Send handle, so deleting it
        // here would clear the Send link instead.
        out.push({
          id: screen.id + ":invalid",
          source: screen.id,
          sourceHandle: SUBMIT_HANDLE,
          target: screen.onInvalid,
          label: "invalid",
          deletable: false,
          markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
          className: "fedge fedge-invalid",
        });
      }
    }
    return out;
  }, [project]);

  const onConnect = useCallback(
    (c: Connection) => {
      applyConnection(c, { setLineTarget, setOnSubmit });
    },
    [setLineTarget, setOnSubmit]
  );

  /** Deleting a link clears the underlying target rather than hiding an edge. */
  const onEdgesDelete = useCallback(
    (removed: Edge[]) => {
      for (const edge of removed) {
        applyConnection(
          { source: edge.source, sourceHandle: edge.sourceHandle, target: undefined },
          { setLineTarget, setOnSubmit }
        );
      }
    },
    [setLineTarget, setOnSubmit]
  );

  return (
    <div className={"flow-canvas" + (connecting ? " connecting" : "")}>
      <ReactFlow
        onConnectStart={() => setConnecting(true)}
        onConnectEnd={() => setConnecting(false)}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onConnect={onConnect}
        onEdgesDelete={onEdgesDelete}
        // The links here are the flow's own, set in its list of steps.
        nodesConnectable={!flowId}
        deleteKeyCode={flowId ? null : ["Backspace", "Delete"]}
        isValidConnection={(c) => c.source !== c.target}
        // Generous snap distance: releasing anywhere over a screen should
        // route to it, rather than demanding a hit on a small dot.
        connectionRadius={140}
        fitView
        minZoom={0.2}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        onNodeClick={(_e, node) => selectScreen(node.id)}
        onNodeDoubleClick={(_e, node) => {
          selectScreen(node.id);
          setView("screens");
        }}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
        <Controls showInteractive={false} />
        <div className="flow-hint">
          {flowId
            ? "Change this flow's steps in the list on the left. Double-click a screen to edit it."
            : "Drag a number's dot onto another screen to route it. Select a link and press Delete to remove it."}
        </div>
      </ReactFlow>
    </div>
  );
}
