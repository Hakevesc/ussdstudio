/**
 * core/validation/navigation.ts
 * Navigation rules: self-loops, circular paths, trapped screens, exit.
 */
import { footerText, navOf } from "../nav-codes";
import type { USSDProject } from "../../models/types";
import { optionRoutes, titleOfScreen } from "../flow-graph";
import type { ValidationFinding } from "./types";

/** Labels a caller would read as "this ends the session". */
const EXIT_LABEL = /\b(exit|quit|cancel|end)\b/i;

export function navigationRules(project: USSDProject): ValidationFinding[] {
  const out: ValidationFinding[] = [];
  const screens = project.screens.filter((s) => !s.isContinuation);

  // --- Self-loops and cycles in the flow graph ---
  const byId = new Map(screens.map((s) => [s.id, s] as const));
  const adjacency = new Map<string, string[]>();
  for (const s of screens) {
    const targets = optionRoutes(s)
      .filter((r) => r.target)
      .map((r) => r.target!);
    if (s.onSubmit) targets.push(s.onSubmit);
    adjacency.set(s.id, targets);
  }

  for (const s of screens) {
    const targets = adjacency.get(s.id) ?? [];
    if (targets.includes(s.id)) {
      out.push({
        severity: "warning",
        rule: "self-loop",
        screenId: s.id,
        message: `Screen “${s.id}” routes back to itself.`,
      });
    }
  }

  // Cycle detection via DFS back edges (one note per screen, however many
  // back edges reach it).
  const colors = new Map<string, 0 | 1 | 2>(); // 0 white, 1 grey, 2 black
  const reported = new Set<string>();
  const reportCycle = (id: string) => {
    if (reported.has(id)) return;
    reported.add(id);
    out.push({
      severity: "info",
      rule: "cycle",
      screenId: id,
      message: `Circular path detected around “${titleOfScreen(byId.get(id))}”.`,
    });
  };
  const visit = (id: string): void => {
    colors.set(id, 1);
    for (const to of adjacency.get(id) ?? []) {
      const c = colors.get(to) ?? 0;
      if (c === 1) {
        reportCycle(to);
      } else if (c === 0) {
        visit(to);
      }
    }
    colors.set(id, 2);
  };
  for (const s of screens) {
    const c = colors.get(s.id) ?? 0;
    if (c === 0) visit(s.id);
  }

  // --- Trapped screens: no way back to where the caller came from ---
  // Depth comes from the entry screen, so an edge to a shallower screen is a
  // route back up the flow.
  const depth = new Map<string, number>();
  const root = screens[0];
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

  for (const s of screens) {
    const d = depth.get(s.id);
    if (d === undefined || d === 0) continue; // unreachable, or the entry screen
    const targets = adjacency.get(s.id) ?? [];
    if (!targets.length) continue; // a terminal screen ends the session anyway
    const hasBackLine = s.lines.some((l) => l.type === "star");
    const hasBackTarget = !!(s.navigation?.back || s.navigation?.home);
    const routesUp = targets.some((t) => (depth.get(t) ?? Infinity) < d);
    if (hasBackLine || hasBackTarget || routesUp) continue;
    out.push({
      severity: "warning",
      rule: "no-back",
      screenId: s.id,
      message: `Screen “${titleOfScreen(s)}” offers no way back — callers can only go deeper. Add a “${footerText(navOf(project).back.code, navOf(project).back.label)}” line or set a Back target.`,
    });
  }

  // --- Exit handling ---
  const hasVisibleExit = screens.some((s) =>
    s.lines.some((l) => l.type !== "title" && EXIT_LABEL.test(l.text))
  );
  if (screens.length > 0 && !hasVisibleExit) {
    out.push({
      severity: "warning",
      rule: "no-exit",
      message: "No screen offers a visible Exit option — callers have to know that 0/00 ends the session.",
    });
  }
  // 0/00 exit is on by default, so this only fires when every screen opts out.
  const canExitSomewhere = screens.some((s) => s.navigation?.exit !== false);
  if (screens.length > 0 && !canExitSomewhere) {
    out.push({
      severity: "warning",
      rule: "exit-blocked",
      message: "Every screen blocks 0/00 — the caller can never end the session.",
    });
  }

  return out;
}