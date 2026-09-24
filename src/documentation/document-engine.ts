/**
 * documentation/document-engine.ts
 * The documentation engine (Phase 5, #1): one project in, one structured
 * document out. Every exporter — HTML, PDF, Word, JSON, YAML, the package —
 * renders *this* object, so all of them always say the same thing.
 *
 * Nothing here touches React or the DOM.
 */
import type { USSDProject } from "../models/types";
import { healthFromIssues, type HealthReport } from "../core/health";
import { validateProject, type ValidationResult } from "../core/validation";
import { renderedProject } from "../core/pagination";
import { buildDeveloperSpec, buildApiSpec, specToYaml, type DeveloperSpec } from "./developer-spec";
import { buildFlowDoc, type FlowDoc } from "./flow-document";
import { buildScreenDoc, type ScreenDoc } from "./screen-document";
import { buildTestDocs, type TestDocSet } from "./test-document";
import { assignScreenIds, type ScreenIds } from "./screen-ids";

export type SpecStatus = "Ready for Development" | "Needs Review" | "Blocked";

export interface DocumentOverview {
  service: string;
  ussdCode: string;
  version: string;
  status: SpecStatus;
  generated: string;
  screenCount: number;
  pageCount: number;
  flowDepth: number;
  testCount: number;
  errors: number;
  warnings: number;
  infos: number;
  healthScore: number;
  healthLabel: string;
  longestScreenChars: number;
  charLimit: number;
}

export interface ProjectDocument {
  overview: DocumentOverview;
  ids: ScreenIds;
  screens: ScreenDoc[];
  flow: FlowDoc;
  tests: TestDocSet;
  validation: ValidationResult[];
  health: HealthReport;
  spec: DeveloperSpec;
  yaml: string;
  api: string;
}

export const DEFAULT_SPEC_VERSION = "1.0";

export function formatGeneratedDate(date = new Date()): string {
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function statusFrom(errors: number, warnings: number): SpecStatus {
  if (errors > 0) return "Blocked";
  if (warnings > 0) return "Needs Review";
  return "Ready for Development";
}

export function buildDocument(project: USSDProject, now = new Date()): ProjectDocument {
  // A handoff spec describes what a caller sees, so every screen lookup runs
  // against the rendered flow: pagination pages are real screens here, and a
  // generated "99. Next" has a real destination to document (Phase 4.1 §12).
  const rendered = renderedProject(project);
  const ids = assignScreenIds(project);
  const validation = validateProject(project);
  const health = healthFromIssues(validation);
  const flow = buildFlowDoc(rendered, ids);
  const screens = ids.ordered.map((s) => buildScreenDoc(rendered, s, ids));
  const tests = buildTestDocs(rendered, ids);

  const version = project.settings.specVersion?.trim() || DEFAULT_SPEC_VERSION;
  const generated = formatGeneratedDate(now);
  const spec = buildDeveloperSpec(rendered, ids, version, generated);

  const errors = validation.filter((v) => v.severity === "error").length;
  const warnings = validation.filter((v) => v.severity === "warning").length;
  const infos = validation.filter((v) => v.severity === "info").length;

  const overview: DocumentOverview = {
    service: project.title.trim() || "USSD Service",
    ussdCode: project.settings.ussdCode ?? "*805#",
    version,
    status: statusFrom(errors, warnings),
    generated,
    // Screens the designer authored, versus the pages those screens render to.
    screenCount: project.screens.length,
    pageCount: rendered.screens.length,
    flowDepth: flow.depth,
    testCount: tests.total,
    errors,
    warnings,
    infos,
    healthScore: health.score,
    healthLabel: health.label,
    longestScreenChars: screens.reduce((max, s) => Math.max(max, s.characters.chars), 0),
    charLimit: project.settings.screenCharLimit ?? 182,
  };

  return {
    overview,
    ids,
    screens,
    flow,
    tests,
    validation,
    health,
    spec,
    yaml: specToYaml(spec),
    api: buildApiSpec(project, spec),
  };
}
