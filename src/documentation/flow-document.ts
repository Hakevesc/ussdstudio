/**
 * documentation/flow-document.ts
 * The complete flow diagram (Phase 5, #3), generated from the Phase 2 graph
 * so nobody has to draw it by hand. Produces both a plain-text tree (for
 * PDF/Word/terminal) and a standalone SVG (for HTML and the export package).
 */
import type { USSDProject, USScreen } from "../models/types";
import { optionRoutes, outboundEdges, titleOfScreen } from "../core/flow-graph";
import { docIdOf, type ScreenIds } from "./screen-ids";

export interface FlowNode {
  uuid: string;
  docId: string;
  label: string;
  depth: number;
  kind: "menu" | "input" | "info";
}

export interface FlowLink {
  from: string;
  to: string;
  label: string;
  kind: "option" | "submit";
}

export interface FlowDoc {
  nodes: FlowNode[];
  links: FlowLink[];
  depth: number;
  tree: string;
  svg: string;
}

const BOX_W = 168;
const BOX_H = 52;
const GAP_X = 26;
const GAP_Y = 84;
const PAD = 28;

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function truncate(s: string, max = 22): string {
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

/** Text tree, e.g. "Main Menu ├── 1. Send Money". */
function buildTree(project: USSDProject, ids: ScreenIds, root: USScreen | undefined): string {
  if (!root) return "(no screens)";
  const lines: string[] = [`${docIdOf(ids, root.id)}  ${titleOfScreen(root)}`];
  const seen = new Set<string>();

  const walk = (screen: USScreen, prefix: string) => {
    if (seen.has(screen.id)) return;
    seen.add(screen.id);

    const children: Array<{ key: string; screen: USScreen }> = [];
    for (const route of optionRoutes(screen)) {
      const target = route.target && project.screens.find((s) => s.id === route.target);
      if (target) children.push({ key: route.number + ". " + route.label, screen: target });
    }
    if (screen.onSubmit) {
      const target = project.screens.find((s) => s.id === screen.onSubmit);
      if (target) children.push({ key: "submit", screen: target });
    }

    children.forEach((child, i) => {
      const last = i === children.length - 1;
      const branch = last ? "└── " : "├── ";
      const revisit = seen.has(child.screen.id);
      lines.push(
        prefix +
          branch +
          child.key +
          " → " +
          docIdOf(ids, child.screen.id) +
          " " +
          titleOfScreen(child.screen) +
          (revisit ? "  (already shown)" : "")
      );
      if (!revisit) walk(child.screen, prefix + (last ? "    " : "│   "));
    });
  };

  walk(root, "");
  return lines.join("\n");
}

function buildSvg(nodes: FlowNode[], links: FlowLink[], ussdCode: string): string {
  if (!nodes.length) return '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60"></svg>';

  const layers = new Map<number, FlowNode[]>();
  for (const n of nodes) {
    const list = layers.get(n.depth) ?? [];
    list.push(n);
    layers.set(n.depth, list);
  }
  const widest = Math.max(...[...layers.values()].map((l) => l.length));
  const width = PAD * 2 + widest * BOX_W + (widest - 1) * GAP_X;
  const depth = Math.max(...nodes.map((n) => n.depth));
  const height = PAD * 2 + 42 + (depth + 1) * BOX_H + depth * GAP_Y;

  const pos = new Map<string, { x: number; y: number }>();
  for (const [d, list] of layers) {
    const rowWidth = list.length * BOX_W + (list.length - 1) * GAP_X;
    const startX = (width - rowWidth) / 2;
    list.forEach((n, i) => {
      pos.set(n.uuid, { x: startX + i * (BOX_W + GAP_X), y: PAD + 42 + d * (BOX_H + GAP_Y) });
    });
  }

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial, sans-serif">`,
    `<defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">` +
      `<path d="M0,0 L7,3 L0,6 z" fill="#8a8a99"/></marker></defs>`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    `<text x="${width / 2}" y="${PAD}" text-anchor="middle" font-size="15" font-weight="bold" fill="#1c1c21">${escapeXml(ussdCode)}</text>`
  );

  for (const link of links) {
    const a = pos.get(link.from);
    const b = pos.get(link.to);
    if (!a || !b) continue;
    const x1 = a.x + BOX_W / 2;
    const y1 = a.y + BOX_H;
    const x2 = b.x + BOX_W / 2;
    const y2 = b.y;
    const midY = y1 + Math.max(18, (y2 - y1) / 2);
    const path =
      y2 > y1
        ? `M${x1},${y1} L${x1},${midY} L${x2},${midY} L${x2},${y2}`
        : `M${x1},${y1} L${x1},${y1 + 16} L${x2 + BOX_W / 2 + 14},${y1 + 16} L${x2 + BOX_W / 2 + 14},${y2 + BOX_H / 2} L${x2 + BOX_W},${y2 + BOX_H / 2}`;
    parts.push(
      `<path d="${path}" fill="none" stroke="#8a8a99" stroke-width="1.4"` +
        (link.kind === "submit" ? ' stroke-dasharray="5 4"' : "") +
        ` marker-end="url(#arrow)"/>`
    );
    if (link.label) {
      parts.push(
        `<text x="${(x1 + x2) / 2}" y="${midY - 5}" text-anchor="middle" font-size="10" fill="#6b6b7b">${escapeXml(truncate(link.label, 18))}</text>`
      );
    }
  }

  for (const n of nodes) {
    const p = pos.get(n.uuid)!;
    const fill = n.kind === "input" ? "#fff4f4" : n.kind === "info" ? "#f4f6ff" : "#ffffff";
    parts.push(
      `<rect x="${p.x}" y="${p.y}" width="${BOX_W}" height="${BOX_H}" rx="8" fill="${fill}" stroke="#1c1c21" stroke-width="1.2"/>`,
      `<text x="${p.x + 10}" y="${p.y + 20}" font-size="10" fill="#fe353d">${escapeXml(n.docId)}</text>`,
      `<text x="${p.x + 10}" y="${p.y + 38}" font-size="13" fill="#1c1c21">${escapeXml(truncate(n.label))}</text>`
    );
  }

  parts.push("</svg>");
  return parts.join("\n");
}

export function buildFlowDoc(project: USSDProject, ids: ScreenIds): FlowDoc {
  const logical = project.screens.filter((s) => !s.isContinuation);
  const root = logical[0];

  const adjacency = new Map<string, string[]>();
  for (const e of outboundEdges(project)) {
    if (e.kind !== "option" && e.kind !== "submit") continue;
    const list = adjacency.get(e.from) ?? [];
    list.push(e.to);
    adjacency.set(e.from, list);
  }

  const depth = new Map<string, number>();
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

  const nodes: FlowNode[] = logical.map((s) => ({
    uuid: s.id,
    docId: docIdOf(ids, s.id),
    label: titleOfScreen(s),
    depth: depth.get(s.id) ?? 0,
    kind: s.lines.some((l) => l.type === "item")
      ? "menu"
      : s.input.type !== "none"
        ? "input"
        : "info",
  }));

  const known = new Set(logical.map((s) => s.id));
  const links: FlowLink[] = [];
  for (const s of logical) {
    for (const route of optionRoutes(s)) {
      if (route.target && known.has(route.target)) {
        links.push({ from: s.id, to: route.target, label: route.number + ". " + route.label, kind: "option" });
      }
    }
    if (s.onSubmit && known.has(s.onSubmit)) {
      links.push({ from: s.id, to: s.onSubmit, label: "submit", kind: "submit" });
    }
    if (s.onInvalid && known.has(s.onInvalid)) {
      links.push({ from: s.id, to: s.onInvalid, label: "invalid", kind: "submit" });
    }
  }

  return {
    nodes,
    links,
    depth: nodes.length ? Math.max(...nodes.map((n) => n.depth)) : 0,
    tree: buildTree(project, ids, root),
    svg: buildSvg(nodes, links, project.settings.ussdCode ?? "*805#"),
  };
}
