/**
 * core/flows.ts
 * Named flows: the separate processes one menu offers (activate, borrow,
 * repay…). A flow is a path through the project's own screens, with the answer
 * given on each, so several flows share screens without copying them.
 *
 * A flow may go where the screens' links do not: "Loans" opens the activation
 * offer for a new customer and the loan menu for an active one. `flowProject`
 * gives the project as that flow sees it, which is what Run and the video use.
 */
import type { FlowStep, ProjectFlow, USSDProject, USScreen } from "../models/types";
import { newId } from "../models/types";
import { optionRoutes, screenById, titleOfScreen } from "./flow-graph";
import { slideAnswer } from "./slide-answer";

/** Longest path followed automatically. */
const MAX_PATH = 40;

/** The flow's steps whose screens still exist. */
export function flowSteps(project: USSDProject, flow: ProjectFlow): FlowStep[] {
  return flow.steps.filter((s) => screenById(project, s.screen));
}

/** Title of a screen on one line, for lists and menus. */
export function screenLabel(screen: USScreen | undefined): string {
  return titleOfScreen(screen).split("\n")[0].trim();
}

/** The option the slides would pick, even when they are set to hide answers. */
function usualAnswer(project: USSDProject, screen: USScreen): string | undefined {
  const shown = { ...project, settings: { ...project.settings, showAnswers: true } };
  return slideAnswer(shown, { ...screen, hideAnswer: undefined })?.text;
}

/** The option number a step takes on a menu; undefined on a question. */
export function stepOption(project: USSDProject, step: FlowStep, nextId?: string): string | undefined {
  const screen = screenById(project, step.screen);
  if (!screen || screen.input.type !== "none") return undefined;
  const routes = optionRoutes(screen);
  if (step.answer && routes.some((r) => String(r.number) === step.answer)) return step.answer;
  const leading = nextId ? routes.find((r) => r.target === nextId) : undefined;
  const number = leading?.number ?? usualAnswer(project, screen) ?? routes[0]?.number;
  return number === undefined ? undefined : String(number);
}

/** Where a step leads by the screens' own links. */
export function linkedNext(project: USSDProject, step: FlowStep): string | undefined {
  const screen = screenById(project, step.screen);
  if (!screen) return undefined;
  if (screen.input.type !== "none") return screen.onSubmit;
  const option = step.answer ?? usualAnswer(project, screen);
  return optionRoutes(screen).find((r) => String(r.number) === option)?.target;
}

/** Follows the links from a screen until they end or come back round. */
export function followLinks(
  project: USSDProject,
  startId: string,
  firstAnswer?: string,
  visited: string[] = []
): FlowStep[] {
  const steps: FlowStep[] = [];
  const seen = new Set(visited);
  let id: string | undefined = startId;
  while (id && !seen.has(id) && steps.length < MAX_PATH) {
    const screen = screenById(project, id);
    if (!screen) break;
    seen.add(id);
    const step: FlowStep = { screen: id };
    const answer = steps.length === 0 && firstAnswer ? firstAnswer : usualAnswer(project, screen);
    if (screen.input.type === "none" && answer) step.answer = answer;
    steps.push(step);
    id = linkedNext(project, step);
  }
  return steps;
}

/** The project as one flow sees it: its links and answers follow the flow. */
export function flowProject(project: USSDProject, flow: ProjectFlow): USSDProject {
  const steps = flowSteps(project, flow);
  if (!steps.length) return project;
  const changed = new Map<string, USScreen>();
  steps.forEach((step, i) => {
    const next = steps[i + 1]?.screen;
    const screen = { ...screenById(project, step.screen)!, hideAnswer: undefined };
    if (screen.input.type !== "none") {
      if (next) screen.onSubmit = next;
      if (step.answer) screen.slideAnswer = step.answer;
    } else if (next) {
      const option = stepOption(project, step, next);
      const route = optionRoutes(screen).find((r) => String(r.number) === option);
      if (route) {
        screen.slideAnswer = option;
        screen.lines = screen.lines.map((l, n) => (n === route.lineIndex ? { ...l, target: next } : l));
      }
    }
    changed.set(screen.id, screen);
  });
  // A session starts on the first screen, so the flow's own comes first.
  const first = changed.get(steps[0].screen)!;
  const rest = project.screens.filter((s) => s.id !== first.id).map((s) => changed.get(s.id) ?? s);
  return { ...project, screens: [first, ...rest] };
}

/** Screen a flow ends on, where its video stops. */
export function flowEnd(project: USSDProject, flow: ProjectFlow): string | undefined {
  const steps = flowSteps(project, flow);
  return steps[steps.length - 1]?.screen;
}

/* ------------------------------ finding flows ------------------------------ */

/** Options that lead to different screens, one per screen. */
function branches(project: USSDProject, screen: USScreen) {
  const seen = new Set<string>();
  return optionRoutes(screen).filter((r) => {
    if (!r.target || r.target === screen.id || seen.has(r.target) || !screenById(project, r.target)) return false;
    seen.add(r.target);
    return true;
  });
}

const words = (text: string) =>
  text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3).map((w) => w.replace(/s$/, ""));

/**
 * The flows a project seems to hold: one per option of its first branching
 * menu, and of any other menu nothing links to (a loan menu only an active
 * customer gets). A best guess for the author to rename and correct.
 */
export function findFlows(project: USSDProject): ProjectFlow[] {
  const first = project.screens[0];
  if (!first) return [];
  const linked = new Set<string>();
  for (const s of project.screens) {
    for (const r of optionRoutes(s)) if (r.target) linked.add(r.target);
    if (s.onSubmit) linked.add(s.onSubmit);
    if (s.onInvalid) linked.add(s.onInvalid);
  }

  const found: ProjectFlow[] = [];
  const add = (name: string, steps: FlowStep[]) => {
    if (steps.length > 1) found.push({ id: newId(), name, steps });
  };

  // From the start, up to the first menu that offers a real choice.
  const main = followLinks(project, first.id);
  const at = main.findIndex((s) => branches(project, screenById(project, s.screen)!).length > 1);
  if (at < 0) {
    const chosen = optionRoutes(first).find((r) => String(r.number) === main[0].answer);
    add(chosen?.label || screenLabel(first), main);
  } else {
    const before = main.slice(0, at);
    for (const r of branches(project, screenById(project, main[at].screen)!)) {
      add(r.label, [
        ...before,
        ...followLinks(project, main[at].screen, String(r.number), before.map((s) => s.screen)),
      ]);
    }
  }

  for (const screen of project.screens.slice(1)) {
    const options = linked.has(screen.id) ? [] : branches(project, screen);
    if (options.length < 2) continue;
    // "Loans" on the first menu is the likely way into "Select Loan".
    const title = words(screenLabel(screen));
    const door = optionRoutes(first).find((r) => words(r.label).some((w) => title.includes(w)));
    const before: FlowStep[] = door ? [{ screen: first.id, answer: String(door.number) }] : [];
    for (const r of options) {
      add(r.label, [
        ...before,
        ...followLinks(project, screen.id, String(r.number), before.map((s) => s.screen)),
      ]);
    }
  }
  return found;
}
