/**
 * core/validation/input.ts
 * Input configuration checks (Phase 4, #4).
 *
 * Two kinds of rule live here: configuration sanity (bounds that contradict
 * each other, missing limits) and *behavioural* probes — the bad values a
 * caller will eventually type are pushed through the same `validateInput`
 * the simulator uses, so the panel reports what the flow actually accepts
 * rather than what it was meant to accept.
 */
import type { InputType, USScreen, USSDProject } from "../../models/types";
import { titleOfScreen } from "../flow-graph";
import { safePattern, validateInput } from "../simulation";
import type { ValidationFinding } from "./types";

/** Values that must never be accepted, per input type. */
const NEGATIVE_PROBES: Record<InputType, string[]> = {
  none: [],
  text: [],
  number: ["abc", "-5"],
  phone: ["abc", "12"],
  amount: ["abc", "-5", "0"],
  pin: ["abc", "12"],
};

/** Prompts that give away the type the designer meant to use. */
const PROMPT_HINTS: Array<{ pattern: RegExp; type: InputType }> = [
  { pattern: /\bpin\b|password|passcode/i, type: "pin" },
  { pattern: /phone|mobile|msisdn|recipient/i, type: "phone" },
  { pattern: /amount|birr|\betb\b|price|how much/i, type: "amount" },
];

const NUMERIC: InputType[] = ["number", "amount"];

function probeFindings(s: USScreen): ValidationFinding[] {
  const out: ValidationFinding[] = [];
  const input = s.input;
  const accepted: string[] = [];

  // Empty input is only allowed when the designer marked it optional.
  if (input.required !== false && validateInput(s, "").ok) accepted.push("(empty)");
  for (const probe of NEGATIVE_PROBES[input.type]) {
    if (validateInput(s, probe).ok) accepted.push(`“${probe}”`);
  }
  if (input.min !== undefined && validateInput(s, String(input.min - 1)).ok) {
    accepted.push(`${input.min - 1} (below the minimum)`);
  }
  if (input.max !== undefined && validateInput(s, String(input.max + 1)).ok) {
    accepted.push(`${input.max + 1} (above the maximum)`);
  }

  if (accepted.length) {
    out.push({
      severity: "warning",
      rule: "input-unchecked",
      screenId: s.id,
      message: `Input “${titleOfScreen(s)}” still accepts ${accepted.join(", ")}.`,
    });
  }
  return out;
}

export function inputRules(project: USSDProject): ValidationFinding[] {
  const out: ValidationFinding[] = [];
  const screens = project.screens.filter((s) => !s.isContinuation);

  for (const s of screens) {
    const input = s.input;
    const prompt = input.prompt.trim();

    // A prompt asking for an amount/phone/PIN on an untyped screen means the
    // engine cannot validate what the caller enters.
    if (input.type === "none" || input.type === "text") {
      const hint = PROMPT_HINTS.find((h) => h.pattern.test(prompt));
      if (hint) {
        out.push({
          severity: "warning",
          rule: "input-type-mismatch",
          screenId: s.id,
          message: `“${titleOfScreen(s)}” asks for ${hint.type} input but its type is “${input.type}” — nothing is validated.`,
        });
      }
    }

    if (input.type === "none") continue;

    if (input.min !== undefined && input.max !== undefined && input.min > input.max) {
      out.push({
        severity: "error",
        rule: "input-bounds",
        screenId: s.id,
        message: `Input “${titleOfScreen(s)}” has min ${input.min} greater than max ${input.max}.`,
      });
    }
    if (
      input.minLength !== undefined &&
      input.maxLength !== undefined &&
      input.minLength > input.maxLength
    ) {
      out.push({
        severity: "error",
        rule: "input-bounds",
        screenId: s.id,
        message: `Input “${titleOfScreen(s)}” has a minimum length (${input.minLength}) above its maximum (${input.maxLength}).`,
      });
    }
    if (input.pattern && !safePattern(input.pattern)) {
      out.push({
        severity: "error",
        rule: "input-pattern",
        screenId: s.id,
        message: `Input “${titleOfScreen(s)}” has a pattern that is not a valid regular expression.`,
      });
    }
    if (input.type === "phone" && !input.pattern) {
      out.push({
        severity: "info",
        rule: "input-pattern",
        screenId: s.id,
        message: `“${titleOfScreen(s)}” accepts any 7–15 digit number — add a pattern (e.g. ^09\d{8}$) to pin the local format.`,
      });
    }
    if (input.type === "pin" && input.minLength === undefined && input.maxLength === undefined) {
      out.push({
        severity: "info",
        rule: "input-maxlength",
        screenId: s.id,
        message: `“${titleOfScreen(s)}” accepts a 4–8 digit PIN — set an exact length if the service needs one.`,
      });
    }
    if (input.maxLength !== undefined && input.maxLength <= 0) {
      out.push({
        severity: "warning",
        rule: "input-maxlength",
        screenId: s.id,
        message: `Input “${titleOfScreen(s)}” uses a non-positive max length.`,
      });
    }
    if (input.required === true && !prompt) {
      out.push({
        severity: "info",
        rule: "input-prompt",
        screenId: s.id,
        message: `Required input “${titleOfScreen(s)}” has no prompt text.`,
      });
    }
    if (NUMERIC.includes(input.type) && input.min === undefined && input.max === undefined) {
      out.push({
        severity: "info",
        rule: "input-bounds",
        screenId: s.id,
        message: `“${titleOfScreen(s)}” accepts any ${input.type} — set a minimum/maximum to reject out-of-range entries.`,
      });
    }
    if (input.type === "text" && input.maxLength === undefined) {
      out.push({
        severity: "info",
        rule: "input-maxlength",
        screenId: s.id,
        message: `“${titleOfScreen(s)}” has no maximum length — long entries will be accepted.`,
      });
    }

    out.push(...probeFindings(s));
  }

  return out;
}
