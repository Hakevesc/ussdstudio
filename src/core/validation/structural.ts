/**
 * core/validation/structural.ts
 * Structural checks: missing/multiple starts, broken targets, unreachable
 * screens, dead ends, duplicate option labels, pagination spill.
 */
import type { USSDProject } from "../../models/types";
import { flowSteps } from "../flows";
import { optionRoutes, outboundEdges, screenById, titleOfScreen } from "../flow-graph";
import type { ValidationFinding } from "./types";

export function structuralRules(project: USSDProject): ValidationFinding[] {
  const out: ValidationFinding[] = [];
  const ids = new Set(project.screens.map((s) => s.id));
  const logical = project.screens.filter((s) => !s.isContinuation);
  const root = logical[0];

  // --- Missing start screen ---
  if (!root) {
    out.push({
      severity: "error",
      rule: "missing-start",
      message: "Project has no starting screen (all screens are auto-pagination pages).",
    });
    return out;
  }

  // --- Broken targets (options, onSubmit, navigation) ---
  for (const s of project.screens) {
    s.lines.forEach((l, i) => {
      if ((l.type === "item" || l.type === "next") && l.target && !ids.has(l.target)) {
        const num = optionRoutes(s).find((o) => o.lineIndex === i)?.number ?? "?";
        out.push({
          severity: "error",
          rule: "broken-target",
          screenId: s.id,
          lineId: s.id + ":" + i,
          message: `Option ${num} (“${l.text}”) points to a deleted screen.`,
        });
      }
    });
    if (s.onSubmit && !ids.has(s.onSubmit)) {
      out.push({
        severity: "error",
        rule: "broken-target",
        screenId: s.id,
        message: `Screen “${titleOfScreen(s)}” sends to a missing screen.`,
      });
    }
    if (s.navigation?.back && !ids.has(s.navigation.back)) {
      out.push({
        severity: "error",
        rule: "broken-target",
        screenId: s.id,
        message: `Back navigation on “${titleOfScreen(s)}” points to a missing screen.`,
      });
    }
    if (s.navigation?.home && !ids.has(s.navigation.home)) {
      out.push({
        severity: "error",
        rule: "broken-target",
        screenId: s.id,
        message: `Home navigation on “${titleOfScreen(s)}” points to a missing screen.`,
      });
    }
  }

  // --- Reachability from the entry screen ---
  const adjacency = new Map<string, string[]>();
  for (const e of outboundEdges(project)) {
    const list = adjacency.get(e.from) ?? [];
    list.push(e.to);
    adjacency.set(e.from, list);
  }
  // A flow leads where the links may not, so its screens can be reached too.
  for (const flow of project.flows ?? []) {
    flowSteps(project, flow).forEach((step, i, steps) => {
      if (i > 0) adjacency.set(steps[i - 1].screen, [...(adjacency.get(steps[i - 1].screen) ?? []), step.screen]);
    });
  }
  const reachable = new Set<string>();
  const stack = [root.id];
  while (stack.length) {
    const id = stack.pop()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const to of adjacency.get(id) ?? []) if (!reachable.has(to)) stack.push(to);
  }
  if (project.screens.length > 1) {
    for (const s of logical) {
      if (s.id === root.id || reachable.has(s.id)) continue;
      out.push({
        severity: "warning",
        rule: "unreachable-screen",
        screenId: s.id,
        message: `Screen “${titleOfScreen(s)}” cannot be reached from the starting screen.`,
      });
    }
  }

  // --- Multiple entry points ---
  const inbound = new Set([...adjacency.values()].flat());
  const entryPoints = logical.filter((s) => !inbound.has(s.id));
  if (entryPoints.length > 1) {
    for (const s of entryPoints) {
      if (s.id === root.id) continue;
      out.push({
        severity: "warning",
        rule: "multiple-start",
        screenId: s.id,
        message: `Screen “${titleOfScreen(s)}” looks like a second start screen (nothing routes into it).`,
      });
    }
  }

  // --- Dead ends ---
  const connected = new Set(outboundEdges(project).map((e) => e.from));
  for (const s of logical) {
    if (connected.has(s.id)) continue;
    if (s.lines.some((l) => l.type === "item")) {
      out.push({
        severity: "warning",
        rule: "dead-end",
        screenId: s.id,
        message: `Screen “${titleOfScreen(s)}” has options but no targets — it is a dead end.`,
      });
    } else if (s.input.type !== "none" && !s.onSubmit) {
      // Ending on an input (a final PIN, say) is legitimate, so this is a note.
      out.push({
        severity: "info",
        rule: "dead-end",
        screenId: s.id,
        message: `Input screen “${titleOfScreen(s)}” ends the session after Send — link a next screen to continue.`,
      });
    }
  }

  // --- Duplicate option labels (confusing for users) ---
  for (const s of logical) {
    const seen = new Map<string, number>();
    for (const r of optionRoutes(s)) {
      const key = r.label.trim().toLowerCase();
      if (!key) continue;
      if (seen.has(key)) {
        out.push({
          severity: "warning",
          rule: "duplicate-option",
          screenId: s.id,
          lineId: s.id + ":" + r.lineIndex,
          message: `“${r.label}” appears as both option ${seen.get(key)} and ${r.number} on “${titleOfScreen(s)}”.`,
        });
      } else {
        seen.set(key, r.number);
      }
    }
  }

  // --- Automatic pagination spill (show what the engine did) ---
  for (const s of project.screens) {
    if (!s.isContinuation) continue;
    out.push({
      severity: "warning",
      rule: "pagination",
      screenId: s.id,
      message: `“${titleOfScreen(s)}” was split by automatic pagination — this is page 2+ of that menu.`,
    });
  }

  return out;
}