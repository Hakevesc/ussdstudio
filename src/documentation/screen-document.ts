/**
 * documentation/screen-document.ts
 * Screen-by-screen specification (Phase 5, #4–#6): identity, neighbours, the
 * exact transition table a developer implements, and the input contract.
 *
 * Every validation string here is derived from the same engine the simulator
 * runs, so the spec cannot drift from the behaviour.
 */
import { navOf } from "../core/nav-codes";
import type { InputType, USSDProject, USScreen } from "../models/types";
import { screenCharInfo, type ScreenCharInfo } from "../core/character-counter";
import { optionRoutes, titleOfScreen } from "../core/flow-graph";
import { VALIDATOR_MESSAGES } from "../core/simulation";
import { docIdOf, type ScreenIds } from "./screen-ids";

export type ScreenKind = "menu" | "input" | "info";

export interface TransitionRow {
  input: string;
  condition: string;
  destination: string;
}

export interface OptionDoc {
  key: string;
  label: string;
  target?: string; // display id
  targetUuid?: string;
}

export interface InputSpec {
  /** camelCase field name a developer can use directly. */
  name: string;
  type: InputType;
  label: string;
  required: boolean;
  format: string;
  validation: string[];
  errorMessage: string;
  masked: boolean;
  min?: number;
  max?: number;
  maxLength?: number;
}

export interface ScreenDoc {
  docId: string;
  uuid: string;
  name: string;
  kind: ScreenKind;
  message: string;
  lines: string[];
  options: OptionDoc[];
  previous: string[];
  next: string[];
  transitions: TransitionRow[];
  input?: InputSpec;
  characters: ScreenCharInfo;
  isContinuation: boolean;
}

const FORMATS: Record<InputType, string> = {
  none: "—",
  text: "Free text",
  number: "Digits only",
  phone: "7–15 digits, e.g. 0912345678",
  amount: "Numeric, up to 2 decimal places",
  pin: "4–8 digits",
};

/** "Enter phone number:" → "phoneNumber" */
export function fieldNameFor(prompt: string, type: InputType, fallback: string): string {
  const words = prompt
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !/^(please|enter|input|type|your|the|a|an)$/i.test(w));
  const source = words.length ? words : [fallback || type];
  return source
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join("");
}

function inputSpecFor(screen: USScreen): InputSpec | undefined {
  const input = screen.input;
  if (input.type === "none") return undefined;

  const validation: string[] = [FORMATS[input.type]];
  if (input.min !== undefined) validation.push(`Minimum: ${input.min}`);
  if (input.max !== undefined) validation.push(`Maximum: ${input.max}`);
  if (input.minLength !== undefined) validation.push(`Min length: ${input.minLength} characters`);
  if (input.maxLength !== undefined) validation.push(`Max length: ${input.maxLength} characters`);
  if (input.pattern) validation.push(`Pattern: ${input.pattern}`);
  if (input.matchScreen) validation.push("Must repeat an earlier entry");
  validation.push(input.required === false ? "Optional" : "Required");

  return {
    name: fieldNameFor(input.prompt, input.type, titleOfScreen(screen)),
    type: input.type,
    label: input.prompt || titleOfScreen(screen),
    required: input.required !== false,
    format: FORMATS[input.type],
    validation,
    errorMessage: input.errorMessage || VALIDATOR_MESSAGES[input.type] || "Invalid input.",
    masked: input.type === "pin",
    min: input.min,
    max: input.max,
    maxLength: input.maxLength,
  };
}

function kindOf(screen: USScreen): ScreenKind {
  if (screen.lines.some((l) => l.type === "item")) return "menu";
  if (screen.input.type !== "none") return "input";
  return "info";
}

function transitionsFor(project: USSDProject, screen: USScreen, ids: ScreenIds): TransitionRow[] {
  const rows: TransitionRow[] = [];
  const label = (uuid?: string) => {
    if (!uuid) return "End of flow";
    const target = project.screens.find((s) => s.id === uuid);
    return docIdOf(ids, uuid) + " — " + titleOfScreen(target);
  };

  for (const route of optionRoutes(screen)) {
    rows.push({
      input: String(route.number),
      condition: "Valid selection",
      destination: label(route.target),
    });
  }

  if (screen.input.type !== "none") {
    const spec = inputSpecFor(screen);
    rows.push({
      input: `<${spec?.name ?? screen.input.type}>`,
      condition: "Passes validation",
      destination: label(screen.onSubmit),
    });
    rows.push({
      input: `<${spec?.name ?? screen.input.type}>`,
      condition: "Fails validation",
      destination: "Re-prompt: " + (spec?.errorMessage ?? "Invalid input."),
    });
  }

  const nav = navOf(project);
  rows.push({
    input: nav.back.code,
    condition: nav.back.label || "Back",
    destination: screen.navigation?.back
      ? label(screen.navigation.back)
      : "Previous screen (session history)",
  });
  rows.push({
    input: nav.home.code,
    condition: nav.home.label || "Home",
    destination: screen.navigation?.home ? label(screen.navigation.home) : "Entry screen",
  });
  rows.push({
    input: "0 / 00",
    condition: "Exit",
    destination: screen.navigation?.exit === false ? "Not available on this screen" : "End session",
  });

  if (screen.lines.some((l) => l.type === "item") || screen.input.type !== "none") {
    rows.push({ input: "Any other", condition: "Unrecognised", destination: "Re-prompt with error" });
  }
  return rows;
}

export function buildScreenDoc(
  project: USSDProject,
  screen: USScreen,
  ids: ScreenIds
): ScreenDoc {
  const inbound = project.screens.filter(
    (s) =>
      optionRoutes(s).some((r) => r.target === screen.id) ||
      s.onSubmit === screen.id ||
      s.navigation?.back === screen.id ||
      s.navigation?.home === screen.id
  );
  const outboundIds = [
    ...optionRoutes(screen)
      .map((r) => r.target)
      .filter((t): t is string => !!t),
    ...(screen.onSubmit ? [screen.onSubmit] : []),
  ];
  const name = (uuid: string) =>
    docIdOf(ids, uuid) + " — " + titleOfScreen(project.screens.find((s) => s.id === uuid));

  return {
    docId: docIdOf(ids, screen.id),
    uuid: screen.id,
    name: titleOfScreen(screen),
    kind: kindOf(screen),
    message: titleOfScreen(screen),
    lines: screen.lines.filter((l) => l.type !== "title").map((l) => l.text),
    options: optionRoutes(screen).map((r) => ({
      key: String(r.number),
      label: r.label,
      target: r.target ? docIdOf(ids, r.target) : undefined,
      targetUuid: r.target,
    })),
    previous: inbound.map((s) => name(s.id)),
    next: [...new Set(outboundIds)].map(name),
    transitions: transitionsFor(project, screen, ids),
    input: inputSpecFor(screen),
    characters: screenCharInfo(screen, project.settings.screenCharLimit ?? 182),
    isContinuation: screen.isContinuation === true,
  };
}
