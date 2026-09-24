/**
 * components/ScreenNavigator.tsx
 * A tree of the flow (screens → target screens) in the sidebar, built from
 * option targets + onSubmit. Clicking a row selects that screen.
 */
import { useState } from "react";
import type { USSDProject, USScreen } from "../models/types";
import { optionRoutes, titleOfScreen } from "../core/flow-graph";
import { screensPerPage } from "../core/geometry";
import { useProjectStore } from "../store/useProjectStore";
import { ChevronDownIcon, CircleIcon, GitBranchIcon } from "./icons";

interface NavNode {
  id: string;
  label: string;
  children: NavNode[];
}

function buildTree(
  project: USSDProject,
  startId: string,
  visited = new Set<string>()
): NavNode | null {
  const screen = project.screens.find((s) => s.id === startId);
  if (!screen || visited.has(startId)) return null;
  visited.add(startId);

  const targets = new Set<string>();
  for (const r of optionRoutes(screen)) if (r.target) targets.add(r.target);
  if (screen.onSubmit) targets.add(screen.onSubmit);

  const children: NavNode[] = [];
  for (const t of targets) {
    const childScreen = project.screens.find((s) => s.id === t);
    if (!childScreen || childScreen.isContinuation) continue;
    const node = buildTree(project, t, visited);
    if (node) children.push(node);
  }
  return { id: screen.id, label: titleOfScreen(screen), children };
}

function TreeRow({
  node,
  depth,
  activeId,
  onPick,
}: {
  node: NavNode;
  depth: number;
  activeId: string;
  onPick: (id: string) => void;
}) {
  return (
    <>
      <div
        className={"nav-row" + (node.id === activeId ? " active" : "")}
        style={{ paddingLeft: 8 + depth * 16 }}
        onClick={() => onPick(node.id)}
      >
        <span className="nav-bullet">
          {node.children.length ? <ChevronDownIcon size={11} /> : <CircleIcon size={6} />}
        </span>
        <span className="nav-label">{node.label}</span>
      </div>
      {node.children.map((c) => (
        <TreeRow key={c.id} node={c} depth={depth + 1} activeId={activeId} onPick={onPick} />
      ))}
    </>
  );
}

export function ScreenNavigator() {
  const project = useProjectStore((s) => s.project);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const selectScreen = useProjectStore((s) => s.selectScreen);
  const setGridPage = useProjectStore((s) => s.setGridPage);

  const [linkedOpen, setLinkedOpen] = useState(true);
  const [unlinkedOpen, setUnlinkedOpen] = useState(false);

  const linked = new Set<string>();
  const root = project.screens.length ? buildTree(project, project.screens[0].id, linked) : null;
  const unlinked = project.screens.filter((s) => !s.isContinuation && !linked.has(s.id));

  const pick = (id: string) => {
    selectScreen(id);
    const idx = project.screens.findIndex((s) => s.id === id);
    if (idx >= 0) setGridPage(Math.floor(idx / screensPerPage(project.settings)));
  };

  return (
    <div className="navigator">
      {/* LINKED FLOW accordion */}
      <div className="accordion-head" onClick={() => setLinkedOpen((v) => !v)}>
        <p className="panel-title linked" style={{ margin: 0 }}>
          <GitBranchIcon size={13} />
          LINKED FLOW
        </p>
        <span className="accordion-caret">{linkedOpen ? "▴" : "▾"}</span>
      </div>
      {linkedOpen && (
        <div style={{ marginTop: 8 }}>
          {root ? (
            <TreeRow node={root} depth={0} activeId={currentScreenId} onPick={pick} />
          ) : (
            <p className="nav-empty">No screens yet</p>
          )}
        </div>
      )}

      {/* UNLINKED SCREEN accordion */}
      {unlinked.length > 0 && (
        <>
          <div className="accordion-head" style={{ marginTop: 12 }} onClick={() => setUnlinkedOpen((v) => !v)}>
            <p className="panel-title unlinked" style={{ margin: 0 }}>
              UNLINKED SCREEN
            </p>
            <span className="accordion-caret">{unlinkedOpen ? "▴" : "▾"}</span>
          </div>
          {unlinkedOpen && (
            <div style={{ marginTop: 8 }}>
              {unlinked.map((s) => (
                <div
                  key={s.id}
                  className={"nav-row" + (s.id === currentScreenId ? " active" : "")}
                  style={{ paddingLeft: 8 }}
                  onClick={() => pick(s.id)}
                >
                  <span className="nav-bullet">
                    <CircleIcon size={6} />
                  </span>
                  <span className="nav-label">{titleOfScreen(s)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}