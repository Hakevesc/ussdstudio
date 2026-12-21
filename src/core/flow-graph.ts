/**
 * core/flow-graph.ts
 * Screen-linking helpers: numbered option routes and the outbound edges of
 * the flow graph (option targets + onSubmit + structured navigation).
 */
import type { USSDProject, USScreen, USSDLine } from "../models/types";
import { titleOf } from "./character-count";
import { nextNumber } from "./nav-codes";

export interface OptionRoute {
  lineIndex: number;
  number: number;
  label: string;
  target?: string;
  type: USSDLine["type"];
}

export interface FlowEdge {
  from: string;
  to: string;
  kind: "option" | "submit";
}

/** The running option number of the item at `lineIndex` (or null). */
export function optionNumberAt(screen: USScreen, lineIndex: number): number | null {
  let n = screen.start;
  for (let i = 0; i < screen.lines.length; i++) {
    const l = screen.lines[i];
    if (l.type !== "item") continue;
    if (i === lineIndex) return n;
    n += 1;
  }
  return null;
}

/** All numbered routes leaving a screen (options + "99. Next" lines). */
export function optionRoutes(screen: USScreen): OptionRoute[] {
  const routes: OptionRoute[] = [];
  let n = screen.start;
  screen.lines.forEach((l, i) => {
    if (l.type !== "item") return;
    routes.push({ lineIndex: i, number: n, label: l.text, target: l.target, type: "item" });
    n += 1;
  });
  screen.lines.forEach((l, i) => {
    if (l.type !== "next") return;
    routes.push({ lineIndex: i, number: nextNumber(), label: l.text, target: l.target, type: "next" });
  });
  return routes;
}

export function outboundEdges(project: USSDProject): FlowEdge[] {
  const edges: FlowEdge[] = [];
  for (const s of project.screens) {
    for (const r of optionRoutes(s)) {
      if (r.target) edges.push({ from: s.id, to: r.target, kind: "option" });
    }
    if (s.onSubmit) edges.push({ from: s.id, to: s.onSubmit, kind: "submit" });
    if (s.onInvalid) edges.push({ from: s.id, to: s.onInvalid, kind: "submit" });
    if (s.navigation?.back) edges.push({ from: s.id, to: s.navigation.back, kind: "submit" });
    if (s.navigation?.home) edges.push({ from: s.id, to: s.navigation.home, kind: "submit" });
  }
  return edges;
}

/**
 * Carries option targets from a screen's previous item lines onto a rewritten
 * list (the "paste / update numbered list" flow). Matching is by label first
 * so reordered menus keep their links, then by position for the remainder.
 */
export function preserveTargets(previous: USSDLine[], next: USSDLine[]): USSDLine[] {
  const norm = (t: string) => t.trim().toLowerCase();
  const old = previous.filter((l) => l.type === "item");
  const used = new Set<number>();

  return next.map((line, i) => {
    if (line.target) return line;
    let match = old.findIndex((o, j) => !used.has(j) && norm(o.text) === norm(line.text));
    if (match === -1 && old[i] && !used.has(i)) match = i;
    if (match === -1) return line;
    used.add(match);
    const target = old[match].target;
    return target ? { ...line, target } : line;
  });
}

export function titleOfScreen(screen: USScreen | undefined): string {
  if (!screen) return "(missing)";
  return titleOf(screen) || "(untitled)";
}

export function screenById(project: USSDProject, id: string): USScreen | undefined {
  return project.screens.find((s) => s.id === id);
}