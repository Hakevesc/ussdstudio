/**
 * core/validation/index.ts
 * Public validation API: runs every rule module and returns results with
 * stable ids, grouped by severity. Mirrors Phase 4's dedicated engine.
 */
import type { USSDProject } from "../../models/types";
import { characterRules } from "./character";
import { inputRules } from "./input";
import { navigationRules } from "./navigation";
import { structuralRules } from "./structural";
import type { Severity, ValidationFinding, ValidationResult } from "./types";

export type { Severity, ValidationFinding, ValidationResult } from "./types";

function allocId() {
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  const prefix: Record<Severity, string> = { error: "E", warning: "W", info: "I" };
  return (f: ValidationFinding): ValidationResult => {
    counts[f.severity] += 1;
    return { ...f, id: prefix[f.severity] + String(counts[f.severity]).padStart(3, "0") };
  };
}

export function validateProject(project: USSDProject): ValidationResult[] {
  const alloc = allocId();
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return [
    ...structuralRules(project),
    ...navigationRules(project),
    ...inputRules(project),
    ...characterRules(project),
  ]
    .map(alloc)
    .sort((a, b) => order[a.severity] - order[b.severity] || a.id.localeCompare(b.id));
}