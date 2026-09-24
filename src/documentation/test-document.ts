/**
 * documentation/test-document.ts
 * Test documentation (Phase 5, #11) and the requirements matrix (#12).
 *
 * Tests are executed while the document is built, so the package always ships
 * the result the flow produces right now — not a stale badge.
 */
import type { TestCase, USSDProject } from "../models/types";
import { titleOfScreen } from "../core/flow-graph";
import { runSequence } from "../core/simulation";
import { runTestCase } from "../core/test-engine";
import { optionRoutes } from "../core/flow-graph";
import { docIdOf, type ScreenIds } from "./screen-ids";

export interface TestDoc {
  docId: string;
  name: string;
  inputs: string[];
  expected: string;
  result: "passed" | "failed";
  reason: string;
  finalScreen: string;
  /** Display ids of every screen the run touched. */
  coverage: string[];
}

export interface RequirementRow {
  requirement: string;
  screen: string;
  test: string;
  status: "covered" | "untested" | "unbuilt";
}

export interface TestDocSet {
  tests: TestDoc[];
  total: number;
  passed: number;
  failed: number;
  requirements: RequirementRow[];
  /** Share of logical screens touched by at least one test, 0–100. */
  coveragePercent: number;
}

function expectationOf(test: TestCase): string {
  if (test.expectedError) return `Error containing “${test.expectedError}”`;
  if (test.expectedScreen) return `Screen “${test.expectedScreen}”`;
  return "Flow completes successfully";
}

/** Screens visited by replaying a test's inputs. */
function coverageOf(project: USSDProject, inputs: string[]): string[] {
  const session = runSequence(project, inputs);
  const path = [...session.history, ...(session.currentScreenId ? [session.currentScreenId] : [])];
  return [...new Set(path)];
}

export function buildTestDocs(project: USSDProject, ids: ScreenIds): TestDocSet {
  const cases = project.testCases ?? [];

  const tests: TestDoc[] = cases.map((test, i) => {
    const result = runTestCase(project, test);
    const visited = coverageOf(project, test.inputs);
    return {
      docId: "TEST-" + String(i + 1).padStart(3, "0"),
      name: test.name,
      inputs: test.inputs,
      expected: expectationOf(test),
      result: result.passed ? "passed" : "failed",
      reason: result.reason,
      finalScreen: result.finalScreenTitle || "—",
      coverage: visited.map((uuid) => docIdOf(ids, uuid)),
    };
  });

  const covered = new Set<string>();
  cases.forEach((test) => coverageOf(project, test.inputs).forEach((uuid) => covered.add(uuid)));

  // Each option on the entry screen reads as a top-level requirement.
  const entry = project.screens.find((s) => !s.isContinuation);
  const requirements: RequirementRow[] = entry
    ? optionRoutes(entry).map((route) => {
        const target = route.target
          ? project.screens.find((s) => s.id === route.target)
          : undefined;
        const test = tests.find((t) => route.target && t.coverage.includes(docIdOf(ids, route.target)));
        return {
          requirement: route.label,
          screen: target ? docIdOf(ids, target.id) + " — " + titleOfScreen(target) : "not built",
          test: test ? test.docId + " — " + test.name : "—",
          status: !target ? "unbuilt" : test ? "covered" : "untested",
        };
      })
    : [];

  const logicalCount = project.screens.filter((s) => !s.isContinuation).length;
  const coveredLogical = [...covered].filter((uuid) =>
    project.screens.some((s) => s.id === uuid && !s.isContinuation)
  ).length;

  return {
    tests,
    total: tests.length,
    passed: tests.filter((t) => t.result === "passed").length,
    failed: tests.filter((t) => t.result === "failed").length,
    requirements,
    coveragePercent: logicalCount ? Math.round((coveredLogical / logicalCount) * 100) : 0,
  };
}
