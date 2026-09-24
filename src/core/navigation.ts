/**
 * core/navigation.ts
 * Programmatic traversal of a USSD flow — the foundation for the Phase 3
 * simulator. Following a numbered option jumps to its target; entering a
 * free value on an input screen moves to `onSubmit`.
 */
import type { USSDProject, USScreen } from "../models/types";
import { optionRoutes } from "./flow-graph";

export interface TraversalResult {
  visited: string[];
  currentId: string | null;
}

/** Where a user input sends the current screen, or null to stop the flow. */
export function resolveInput(project: USSDProject, screen: USScreen, value: string): string | null {
  const isNumeric = /^-?\d+$/.test(value.trim());
  if (isNumeric) {
    const n = Number(value);
    for (const r of optionRoutes(screen)) {
      if (r.number === n) return r.target ?? null; // matched option: follow it or hit a dead end
    }
    if (screen.input.type !== "none") return screen.onSubmit ?? null;
    return screen.id; // unknown option on a menu → stay so the user can retry
  }
  if (screen.input.type !== "none") return screen.onSubmit ?? null;
  return screen.id; // free text on a menu → stay
}

/**
 * Walk the flow from `startId`, applying `inputs` one at a time.
 * Returns the ordered list of visited screen ids and the final screen id.
 */
export function traverse(
  project: USSDProject,
  startId: string,
  inputs: Array<string | number>
): TraversalResult {
  const visited: string[] = [];
  const byId = new Map(project.screens.map((s) => [s.id, s] as const));
  let currentId: string | null = startId;

  const push = (id: string) => {
    if (!visited.includes(id)) visited.push(id);
  };

  for (const raw of inputs) {
    if (!currentId) break;
    const screen = byId.get(currentId);
    if (!screen) break;
    push(currentId);
    currentId = resolveInput(project, screen, String(raw));
  }
  if (currentId) push(currentId);

  return { visited, currentId };
}