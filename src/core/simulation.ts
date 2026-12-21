/**
 * core/simulation.ts
 * Pure, React-independent USSD simulator engine (Phase 3).
 *
 * The project is the DESIGN; a session is ONE PERSON using that design.
 * A session never mutates the project.
 */
import { navOf } from "./nav-codes";
import type { InputType, USSDProject, USScreen } from "../models/types";
import { optionRoutes, screenById, titleOfScreen } from "./flow-graph";

export type SessionStatus = "active" | "success" | "cancelled" | "error" | "timeout";

export type SimLogKind =
  | "screen"
  | "option"
  | "type"
  | "back"
  | "home"
  | "exit"
  | "error"
  | "system";

export interface SimLogEntry {
  kind: SimLogKind;
  text: string;
}

export interface USSDSession {
  projectId: string;
  currentScreenId: string | null;
  /** Ordered screen ids the user has been through. Back pops to the previous one. */
  history: string[];
  /** Last submitted value per input screen id (so confirmations can echo them). */
  inputValues: Record<string, string>;
  status: SessionStatus;
  log: SimLogEntry[];
  /** Last error/system notice shown on the phone. */
  lastError?: string;
}

export type SimAction =
  | { kind: "input"; value: string }
  | { kind: "back" }
  | { kind: "home" }
  | { kind: "exit" };

export function startSimulation(project: USSDProject): USSDSession {
  const start = project.screens.find((s) => !s.isContinuation) ?? project.screens[0];
  return {
    projectId: project.id,
    currentScreenId: start?.id ?? null,
    history: [],
    inputValues: {},
    status: "active",
    lastError: undefined,
    log: start ? [{ kind: "screen", text: "📱 " + titleOfScreen(start) }] : [],
  };
}

/* ------------------------- input validation ------------------------- */

export interface InputValidationResult {
  ok: boolean;
  message?: string;
}

const VALIDATORS: Record<InputType, (v: string) => boolean> = {
  none: () => true,
  text: (v) => v.length > 0,
  number: (v) => /^\d+$/.test(v),
  phone: (v) => /^\d{7,15}$/.test(v),
  amount: (v) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) > 0,
  pin: (v) => /^\d{4,8}$/.test(v),
};

export const VALIDATOR_MESSAGES: Record<InputType, string> = {
  none: "",
  text: "Please enter a value.",
  number: "Please enter a valid number.",
  phone: "Please enter a valid phone number.",
  amount: "Please enter a valid amount.",
  pin: "Please enter a valid PIN (4–8 digits).",
};

const AMOUNT_LIKE: InputType[] = ["number", "amount"];

/** Compile an authored pattern, or null when it is not a valid expression. */
export function safePattern(source: string): RegExp | null {
  try {
    return new RegExp(source);
  } catch {
    return null;
  }
}

/**
 * `values` holds the entries made earlier in the session, keyed by screen id;
 * it is only needed for screens that must repeat an earlier entry (confirm PIN).
 */
export function validateInput(
  screen: USScreen,
  value: string,
  values?: Record<string, string>
): InputValidationResult {
  const input = screen.input;
  if (input.type === "none") return { ok: true };
  const v = value.trim();
  // The designer's own wording wins over the built-in messages.
  const fail = (message: string): InputValidationResult => ({
    ok: false,
    message: input.errorMessage || message,
  });

  // An explicitly optional input may be skipped; anything else must be filled.
  if (!v) {
    return input.required === false ? { ok: true } : { ok: false, message: "Please enter a value." };
  }
  if (!VALIDATORS[input.type](v)) {
    return fail(VALIDATOR_MESSAGES[input.type]);
  }
  if (input.minLength !== undefined && input.minLength > 0 && v.length < input.minLength) {
    return fail(`Please use at least ${input.minLength} characters.`);
  }
  if (input.maxLength !== undefined && input.maxLength > 0 && v.length > input.maxLength) {
    return fail(`Please use at most ${input.maxLength} characters.`);
  }
  // A pattern is authored text, so a bad expression must not throw mid-session;
  // an unparseable pattern simply does not constrain anything.
  if (input.pattern) {
    const re = safePattern(input.pattern);
    if (re && !re.test(v)) {
      return fail("That entry is not in the expected format.");
    }
  }
  if (AMOUNT_LIKE.includes(input.type)) {
    const noun = input.type === "amount" ? "amount" : "value";
    const n = Number(v);
    if (input.min !== undefined && n < input.min) {
      return fail(`Minimum ${noun} is ${input.min}.`);
    }
    if (input.max !== undefined && n > input.max) {
      return fail(`Maximum ${noun} is ${input.max}.`);
    }
  }
  if (input.matchScreen && values && input.matchScreen in values && values[input.matchScreen] !== v) {
    return fail("The entries do not match.");
  }
  if (input.onlyValid && input.validValues?.length && !input.validValues.includes(v)) {
    return fail("No record was found for that entry.");
  }
  return { ok: true };
}

export function stepSimulation(
  project: USSDProject,
  session: USSDSession,
  action: SimAction
): USSDSession {
  if (session.status !== "active") return session;

  const screen = session.currentScreenId ? screenById(project, session.currentScreenId) : undefined;

  switch (action.kind) {
    case "back": {
      // A '* Back' target configured on the screen wins over session history.
      const last = session.history[session.history.length - 1];
      const prevId = screen?.navigation?.back ?? last;
      if (!prevId) {
        return { ...session, lastError: "Nothing to go back to." };
      }
      const prev = screenById(project, prevId);
      return {
        ...session,
        currentScreenId: prevId,
        history: prevId === last ? session.history.slice(0, -1) : session.history,
        lastError: undefined,
        log: [
          ...session.log,
          { kind: "back", text: "← Back" },
          { kind: "screen", text: "📱 " + titleOfScreen(prev) },
        ],
      };
    }
    case "home": {
      const homeId =
        screen?.navigation?.home ??
        project.screens.find((s) => !s.isContinuation)?.id ??
        project.screens[0]?.id ??
        null;
      if (!homeId || homeId === session.currentScreenId) return session;
      const start = screenById(project, homeId);
      return {
        ...session,
        currentScreenId: homeId,
        history: [],
        lastError: undefined,
        log: [
          ...session.log,
          { kind: "home", text: "⌂ Home" },
          { kind: "screen", text: "📱 " + titleOfScreen(start) },
        ],
      };
    }
    case "exit": {
      return {
        ...session,
        currentScreenId: null,
        status: "cancelled",
        lastError: undefined,
        log: [...session.log, { kind: "exit", text: "0 — Session cancelled." }],
      };
    }
    case "input": {
      if (!screen) return session;
      const value = action.value.trim();

      // Engine-level nav tokens: the project's Back and Home codes ("*" and
      // "**" unless changed in Settings) come first, so a flow that uses
      // "00" for Back still goes back. Then "00" exit, and "0" exit unless
      // an option is numbered 0. A screen can opt out of the exit tokens
      // with navigation.exit === false.
      const nav = navOf(project);
      if (value === nav.back.code) return stepSimulation(project, session, { kind: "back" });
      if (value === nav.home.code) return stepSimulation(project, session, { kind: "home" });
      // A next-page code that is not a number ("#") still turns the page.
      if (value === nav.next.code && !/^\d+$/.test(value)) {
        const next = optionRoutes(screen).find((r) => r.type === "next" && r.target);
        if (next?.target) {
          return {
            ...session,
            currentScreenId: next.target,
            history: [...session.history, screen.id],
            lastError: undefined,
            log: [
              ...session.log,
              { kind: "type", text: "> " + value },
              { kind: "screen", text: "📱 " + titleOfScreen(screenById(project, next.target)) },
            ],
          };
        }
      }
      const canExit = screen.navigation?.exit !== false;
      if (value === "00" && canExit) return stepSimulation(project, session, { kind: "exit" });
      if (value === "0" && canExit && !optionRoutes(screen).some((r) => r.number === 0)) {
        return stepSimulation(project, session, { kind: "exit" });
      }

      // Numbered option?
      if (/^\d+$/.test(value)) {
        const n = Number(value);
        const route = optionRoutes(screen).find((r) => r.number === n);
        if (route) {
          if (!route.target) {
            return {
              ...session,
              currentScreenId: null,
              status: "success",
              lastError: undefined,
              history: [...session.history, screen.id],
              log: [
                ...session.log,
                { kind: "option", text: n + ". " + route.label },
                { kind: "system", text: "— End of the flow reached —" },
              ],
            };
          }
          return {
            ...session,
            currentScreenId: route.target,
            history: [...session.history, screen.id],
            lastError: undefined,
            log: [
              ...session.log,
              { kind: "option", text: n + ". " + route.label },
              { kind: "screen", text: "📱 " + titleOfScreen(screenById(project, route.target)) },
            ],
          };
        }
      }

      // Typed input on an input screen → validate first, then follow onSubmit.
      if (screen.input.type !== "none") {
        const check = validateInput(screen, value, session.inputValues);
        // A rejected entry goes to the screen's error screen when it has one.
        if (!check.ok && screen.onInvalid) {
          return {
            ...session,
            currentScreenId: screen.onInvalid,
            history: [...session.history, screen.id],
            inputValues: { ...session.inputValues, [screen.id]: value },
            lastError: undefined,
            log: [
              ...session.log,
              { kind: "type", text: "> " + value },
              { kind: "error", text: check.message ?? "Invalid input." },
              { kind: "screen", text: "📱 " + titleOfScreen(screenById(project, screen.onInvalid)) },
            ],
          };
        }
        if (!check.ok) {
          return {
            ...session,
            lastError: check.message ?? "Invalid input.",
            log: [...session.log, { kind: "error", text: check.message ?? "Invalid input." }],
          };
        }
        // With no next screen linked, Send completes the session, the same way
        // an option without a target does.
        if (!screen.onSubmit) {
          return {
            ...session,
            currentScreenId: null,
            status: "success",
            history: [...session.history, screen.id],
            inputValues: { ...session.inputValues, [screen.id]: value },
            lastError: undefined,
            log: [
              ...session.log,
              { kind: "type", text: "> " + value },
              { kind: "system", text: "— End of the flow reached —" },
            ],
          };
        }
        return {
          ...session,
          currentScreenId: screen.onSubmit,
          history: [...session.history, screen.id],
          inputValues: { ...session.inputValues, [screen.id]: value },
          lastError: undefined,
          log: [
            ...session.log,
            { kind: "type", text: "> " + value },
            { kind: "screen", text: "📱 " + titleOfScreen(screenById(project, screen.onSubmit)) },
          ],
        };
      }

      const err = "“" + value + "” is not a valid option.";
      return { ...session, lastError: err, log: [...session.log, { kind: "error", text: err }] };
    }
  }
}

/** Force a session to expire (USSD timeouts are engine-level, not per-screen). */
export function expireSession(session: USSDSession): USSDSession {
  if (session.status !== "active") return session;
  return {
    ...session,
    currentScreenId: null,
    status: "timeout",
    lastError: undefined,
    log: [
      ...session.log,
      { kind: "exit", text: "Session expired. Please dial the USSD code again." },
    ],
  };
}

/** Replay a list of inputs — the beginning of automated QA (Phase 4). */
export function runSequence(
  project: USSDProject,
  inputs: string[],
  startId?: string
): USSDSession {
  let s = startSimulation(project);
  if (startId) s = { ...s, currentScreenId: startId };
  for (const value of inputs) {
    if (s.status !== "active") break;
    s = stepSimulation(project, s, { kind: "input", value });
  }
  return s;
}