/**
 * documentation/csv.ts
 * CSV renderings of the generated document, for teams that live in
 * spreadsheets (Phase 5 — "CSV where useful").
 */
import type { ProjectDocument } from "./document-engine";

const cell = (v: string) => '"' + v.replace(/"/g, '""') + '"';
const toCsv = (rows: string[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n");

export function testsCsv(doc: ProjectDocument): string {
  return toCsv([
    ["ID", "Name", "Inputs", "Expected", "Status", "Result", "Final screen", "Screens covered"],
    ...doc.tests.tests.map((t) => [
      t.docId,
      t.name,
      t.inputs.join(" | "),
      t.expected,
      t.result === "passed" ? "PASS" : "FAIL",
      t.reason,
      t.finalScreen,
      t.coverage.join(" "),
    ]),
  ]);
}

export function requirementsCsv(doc: ProjectDocument): string {
  return toCsv([
    ["Requirement", "Screen", "Test", "Status"],
    ...doc.tests.requirements.map((r) => [r.requirement, r.screen, r.test, r.status]),
  ]);
}
