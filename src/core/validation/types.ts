/**
 * core/validation/types.ts
 * Shared validation types. Rule modules return `ValidationFinding`s and the
 * validator assigns stable ids + ordering.
 */
import type { USSDProject } from "../../models/types";

export type Severity = "error" | "warning" | "info";

export interface ValidationFinding {
  severity: Severity;
  rule: string;
  screenId?: string;
  lineId?: string;
  message: string;
}

export interface ValidationResult extends ValidationFinding {
  id: string;
}

export type RuleModule = (project: USSDProject) => ValidationFinding[];