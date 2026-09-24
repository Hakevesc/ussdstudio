/**
 * core/test-engine.ts
 * Automated QA (Phase 4, #10–#14): run a single test case or a whole suite
 * against the simulator engine and report pass/fail.
 */
import type { TestCase, USSDProject } from "../models/types";
import { screenById, titleOfScreen } from "./flow-graph";
import { runSequence } from "./simulation";

export interface TestCaseResult {
  testId: string;
  name: string;
  inputs: string[];
  passed: boolean;
  reason: string;
  finalScreenTitle: string;
  status: string;
}

export function runTestCase(project: USSDProject, test: TestCase): TestCaseResult {
  const session = runSequence(project, test.inputs);
  const finalScreenTitle = session.currentScreenId
    ? titleOfScreen(screenById(project, session.currentScreenId))
    : "";

  let passed: boolean;
  let reason: string;

  if (test.expectedError) {
    // Negative test: the flow must land on an error containing the text.
    passed = (session.lastError ?? "").toLowerCase().includes(test.expectedError.toLowerCase());
    reason = passed
      ? `got expected error “${session.lastError}”`
      : `no matching error (last: “${session.lastError ?? "none"}”)`;
  } else if (test.expectedScreen) {
    // Positive test: must stop on the expected screen title.
    passed = finalScreenTitle.toLowerCase() === test.expectedScreen.toLowerCase();
    reason = passed
      ? `reached “${finalScreenTitle}”`
      : `expected “${test.expectedScreen}”, ended at “${finalScreenTitle || "—"}”`;
  } else {
    // Unconditional: the journey must complete successfully.
    passed = session.status === "success";
    reason = passed ? "flow completed successfully" : `ended with status ${session.status}`;
  }

  return {
    testId: test.id,
    name: test.name,
    inputs: test.inputs,
    passed,
    reason,
    finalScreenTitle,
    status: session.status,
  };
}

export interface TestSuiteResult {
  total: number;
  passed: number;
  failed: number;
  results: TestCaseResult[];
}

export function runTestSuite(project: USSDProject, tests: TestCase[]): TestSuiteResult {
  const results = tests.map((t) => runTestCase(project, t));
  const passed = results.filter((r) => r.passed).length;
  return { total: results.length, passed, failed: results.length - passed, results };
}