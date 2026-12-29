/**
 * core/walkthrough.ts
 * One caller's trip through a flow, as numbered steps — what the video export
 * plays. Either the path the slides already tell (each screen's slide answer,
 * see core/slide-answer) or the one somebody just took in the Run view.
 */
import type { ProjectFlow, USSDProject, USScreen } from "../models/types";
import { flowEnd, flowProject } from "./flows";
import { optionRoutes, screenById, titleOfScreen } from "./flow-graph";
import { navOf } from "./nav-codes";
import { renderedPagesOf, renderedProject } from "./pagination";
import { startSimulation, stepSimulation, type SimAction, type USSDSession } from "./simulation";
import { sampleEntry, slideAnswer } from "./slide-answer";

export interface WalkStep {
  /** The page on the phone, or null for the opening step that dials the code. */
  screen: USScreen | null;
  /** What to do, for the step list: "Choose Send Money". */
  action: string;
  /** Supporting line: the entry made, or the author's step description. */
  detail: string;
  /** What is typed in the reply box, a PIN already masked. "" on a last screen. */
  reply: string;
  /** Line of `screen` to highlight as chosen, or null. */
  line: number | null;
  /** Why the entry was turned down, when it was. */
  error?: string;
}

/** Longest automatic walk; a flow that loops must still end. */
const MAX_STEPS = 60;

const firstLine = (s: USScreen) => titleOfScreen(s).split("\n")[0].trim();

/** The screen's question is usually the last line of its title ("…\nEnter PIN"). */
function questionOf(s: USScreen): string {
  const lines = titleOfScreen(s).split("\n").map((l) => l.trim()).filter(Boolean);
  return s.input.prompt || lines[lines.length - 1] || "Type your answer";
}

function describe(project: USSDProject, screen: USScreen, action: SimAction): Omit<WalkStep, "screen" | "error"> {
  const nav = navOf(project);
  const note = screen.description?.trim() ?? "";
  if (action.kind === "exit") return { action: "End the session", detail: note, reply: "0", line: null };
  const value =
    action.kind === "back" ? nav.back.code : action.kind === "home" ? nav.home.code : action.value.trim();

  if (value === nav.back.code) return { action: "Go back", detail: note || "Press " + value, reply: value, line: null };
  if (value === nav.home.code) return { action: "Go to the start", detail: note || "Press " + value, reply: value, line: null };

  const routes = optionRoutes(screen);
  const route =
    routes.find((r) => String(r.number) === value) ??
    (value === nav.next.code ? routes.find((r) => r.type === "next") : undefined);
  if (route) {
    return { action: "Choose " + route.label, detail: note || "Press " + value, reply: value, line: route.lineIndex };
  }
  if (screen.input.type !== "none") {
    const shown = screen.input.type === "pin" ? "•".repeat(value.length) : value;
    return { action: questionOf(screen), detail: note || shown, reply: shown, line: null };
  }
  return { action: "Press " + value, detail: note, reply: value, line: null };
}

function dialStep(project: USSDProject): WalkStep {
  const code = project.settings.ussdCode || "*777#";
  return { screen: null, action: "Dial " + code, detail: "Then press call", reply: code, line: null };
}

function closingStep(screen: USScreen): WalkStep {
  return { screen, action: firstLine(screen), detail: screen.description?.trim() ?? "", reply: "", line: null };
}

/** Takes one action, returning the step it makes and the session after it. */
function take(rendered: USSDProject, session: USSDSession, action: SimAction) {
  const screen = screenById(rendered, session.currentScreenId ?? "");
  if (!screen) return null;
  const next = stepSimulation(rendered, session, action);
  const error = next.log.slice(session.log.length).find((l) => l.kind === "error")?.text;
  const step: WalkStep = { screen, ...describe(rendered, screen, action), error };
  // "0" and "00" leave the session, whatever the screen was asking.
  if (next.status === "cancelled") Object.assign(step, { action: "End the session", detail: "Press " + step.reply });
  else if (error) step.detail = step.reply + " – not accepted";
  return { step, next };
}

/** The steps of a session already taken, e.g. in the Run view. */
export function walkActions(project: USSDProject, actions: SimAction[]): WalkStep[] {
  const rendered = renderedProject(project);
  const steps = [dialStep(project)];
  let session = startSimulation(rendered);
  for (const action of actions) {
    const taken = session.status === "active" ? take(rendered, session, action) : null;
    if (!taken) break;
    steps.push(taken.step);
    session = taken.next;
  }
  const last = screenById(rendered, session.currentScreenId ?? "");
  if (last) steps.push(closingStep(last));
  return steps;
}

/**
 * The steps the slides tell: every screen answered with its slide answer.
 * `end` stops the walk on that screen even if it leads further.
 */
export function walkSlides(project: USSDProject, end?: string): WalkStep[] {
  const rendered = renderedProject(project);
  const pages = new Map(renderedPagesOf(project).map((p) => [p.id, p]));
  // A walk-through needs answers even when the slides are set to hide them.
  const answering = { ...project, settings: { ...project.settings, showAnswers: true } };
  const steps = [dialStep(project)];
  const seen = new Set<string>();
  let session = startSimulation(rendered);

  while (session.status === "active" && session.currentScreenId && steps.length < MAX_STEPS) {
    const page = pages.get(session.currentScreenId);
    const authored = page && screenById(project, page.logicalId);
    if (!page || !authored) break;

    let value: string | undefined;
    if (!seen.has(page.id) && authored.id !== end) {
      seen.add(page.id);
      if (authored.input.type !== "none") {
        const repeated = authored.input.matchScreen && session.inputValues[authored.input.matchScreen];
        value = repeated || authored.slideAnswer || sampleEntry(authored);
      } else {
        const answer = slideAnswer(answering, { ...authored, hideAnswer: undefined });
        // The chosen option may sit on a later page: turn pages until it shows.
        const here = !answer || answer.lineIndex === null || page.lineMap.includes(answer.lineIndex);
        value = here ? answer?.text : navOf(project).next.code;
      }
    }
    const taken = value ? take(rendered, session, { kind: "input", value }) : null;
    // Nothing leads on from here (or the sample was refused): end on this screen.
    if (!taken || taken.step.error) {
      steps.push(closingStep(page.screen));
      break;
    }
    steps.push(taken.step);
    session = taken.next;
  }
  return steps;
}

/** The steps of one named flow, from dialling to its last screen. */
export function walkFlow(project: USSDProject, flow: ProjectFlow): WalkStep[] {
  return walkSlides(flowProject(project, flow), flowEnd(project, flow));
}
