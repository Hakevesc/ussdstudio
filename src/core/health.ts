/**
 * core/health.ts
 * Flow Health Score (Phase 4, #7): weighted score per severity plus a
 * per-category breakdown (structure / navigation / inputs / character /
 * reachability).
 */
import type { ValidationResult } from "./validation";

export interface HealthCategory {
  key: string;
  label: string;
  status: "ok" | "warn" | "bad";
  note: string;
}

export interface HealthReport {
  score: number;
  label: string;
  errors: number;
  warnings: number;
  infos: number;
  categories: HealthCategory[];
}

const CATEGORY_DEFS: Array<{ key: string; label: string; rules: string[] }> = [
  { key: "structure", label: "Structure", rules: ["missing-start", "broken-target", "duplicate-option", "pagination"] },
  { key: "navigation", label: "Navigation", rules: ["self-loop", "cycle", "no-exit", "exit-blocked", "no-back"] },
  {
    key: "inputs",
    label: "Inputs",
    rules: [
      "input-bounds",
      "input-maxlength",
      "input-pattern",
      "input-prompt",
      "input-type-mismatch",
      "input-unchecked",
    ],
  },
  { key: "character", label: "Character limits", rules: ["char-limit"] },
  { key: "reachability", label: "Reachability", rules: ["unreachable-screen", "dead-end", "multiple-start"] },
];

export function healthFromIssues(results: ValidationResult[]): HealthReport {
  const errors = results.filter((r) => r.severity === "error").length;
  const warnings = results.filter((r) => r.severity === "warning").length;
  const infos = results.filter((r) => r.severity === "info").length;

  const score = Math.max(
    0,
    Math.min(100, 100 - errors * 25 - warnings * 5 - infos * 1)
  );
  const label =
    score >= 90 ? "Excellent" : score >= 70 ? "Good" : score >= 50 ? "Needs Work" : "Critical";

  const categories: HealthCategory[] = CATEGORY_DEFS.map((cat) => {
    const inCat = results.filter((r) => cat.rules.includes(r.rule));
    const e = inCat.filter((r) => r.severity === "error").length;
    const w = inCat.filter((r) => r.severity === "warning").length;
    const i = inCat.filter((r) => r.severity === "info").length;
    const status: HealthCategory["status"] = e > 0 ? "bad" : w > 0 ? "warn" : "ok";
    const note = e > 0 ? `${e} error${e > 1 ? "s" : ""}` : w > 0 ? `${w} warning${w > 1 ? "s" : ""}` : i > 0 ? `${i} note${i > 1 ? "s" : ""}` : "ok";
    return { key: cat.key, label: cat.label, status, note };
  });

  return { score, label, errors, warnings, infos, categories };
}