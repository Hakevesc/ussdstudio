/**
 * documentation/screen-ids.ts
 * Human-readable screen identifiers for the developer handoff (Phase 5, #7).
 *
 * The project keeps its permanent uuids; documentation refers to screens as
 * USSD-001, USSD-002, … numbered in flow order (breadth-first from the entry
 * screen) so a spec reads top-down. Continuation pages produced by automatic
 * pagination hang off their parent as USSD-004-P2. Reordering screens changes
 * only these labels, never the underlying references.
 */
import type { USSDProject, USScreen } from "../models/types";
import { outboundEdges } from "../core/flow-graph";
import { paginateOne } from "../core/pagination";

export interface ScreenIds {
  /** uuid → display id, e.g. "USSD-003". */
  byUuid: Map<string, string>;
  /** Screens in documentation order (logical screens, each followed by its pages). */
  ordered: USScreen[];
}

const pad = (n: number) => "USSD-" + String(n).padStart(3, "0");

/** Logical screens in breadth-first flow order, then anything unreachable. */
function flowOrder(project: USSDProject): USScreen[] {
  const logical = project.screens.filter((s) => !s.isContinuation);
  const byId = new Map(logical.map((s) => [s.id, s] as const));
  const adjacency = new Map<string, string[]>();
  for (const e of outboundEdges(project)) {
    const list = adjacency.get(e.from) ?? [];
    list.push(e.to);
    adjacency.set(e.from, list);
  }

  const seen = new Set<string>();
  const out: USScreen[] = [];
  const root = logical[0];
  if (root) {
    const queue = [root.id];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      const screen = byId.get(id);
      if (!screen) continue; // a continuation or a deleted target
      seen.add(id);
      out.push(screen);
      for (const to of adjacency.get(id) ?? []) if (!seen.has(to)) queue.push(to);
    }
  }
  for (const s of logical) if (!seen.has(s.id)) out.push(s);
  return out;
}

export function assignScreenIds(project: USSDProject): ScreenIds {
  const byUuid = new Map<string, string>();
  const ordered: USScreen[] = [];

  flowOrder(project).forEach((screen, i) => {
    const docId = pad(i + 1);
    byUuid.set(screen.id, docId);
    ordered.push(screen);

    // Pages are derived, so ask the engine for them rather than looking for
    // stored continuation screens next to this one.
    paginateOne(project, screen)
      .slice(1)
      .forEach((page, p) => {
        byUuid.set(page.id, docId + "-P" + (p + 2));
        ordered.push(page.screen);
      });
  });

  return { byUuid, ordered };
}

/** Display id for a screen, or a placeholder when the target is gone. */
export function docIdOf(ids: ScreenIds, uuid: string | undefined): string {
  if (!uuid) return "—";
  return ids.byUuid.get(uuid) ?? "(missing)";
}
