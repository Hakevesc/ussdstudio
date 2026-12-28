/**
 * export/index.ts
 * Unified export entry point used by the UI. Exports fall into the four
 * Phase 5 groups: presentation (visual), documentation (readable spec),
 * developer (machine-readable) and testing.
 */
import type { USSDProject } from "../models/types";
import { buildDocument } from "../documentation/document-engine";
import { testsCsv } from "../documentation/csv";
import { useProjectStore } from "../store/useProjectStore";
import { downloadText, slugify } from "./download";
import { exportDeveloperPackage } from "./package";
import { exportPng } from "./png";
import { exportPdf } from "./pdf";
import { exportPpt } from "./ppt";
import { exportWord } from "./word";
import { exportVideo } from "./video";
import { fullSpecHtml, sectionHtml, testsHtml } from "./spec-html";
import { buildSpecPdf } from "./spec-pdf";

export type ExportGroup = "Presentation" | "Documentation" | "Developer" | "Testing";

export type ExportFormat =
  | "ppt"
  | "pdf"
  | "png"
  | "word"
  | "video"
  | "spec-html"
  | "spec-pdf"
  | "spec-word"
  | "dev-json"
  | "dev-yaml"
  | "api-md"
  | "package"
  | "test-report"
  | "test-csv";

export const EXPORT_MENU: Array<{ group: ExportGroup; items: Array<{ format: ExportFormat; label: string }> }> = [
  {
    group: "Presentation",
    items: [
      { format: "ppt", label: "PowerPoint" },
      { format: "pdf", label: "PDF" },
      { format: "png", label: "PNG" },
      { format: "word", label: "Word" },
      { format: "video", label: "Video (MP4)" },
    ],
  },
  {
    group: "Documentation",
    items: [
      { format: "spec-pdf", label: "PDF Specification" },
      { format: "spec-word", label: "Word Specification" },
      { format: "spec-html", label: "HTML Specification" },
    ],
  },
  {
    group: "Developer",
    items: [
      { format: "dev-json", label: "JSON" },
      { format: "dev-yaml", label: "YAML" },
      { format: "api-md", label: "API contract" },
      { format: "package", label: "Developer Package (.zip)" },
    ],
  },
  {
    group: "Testing",
    items: [
      { format: "test-report", label: "Test Report" },
      { format: "test-csv", label: "Test Results (CSV)" },
    ],
  },
];

let busy = false;

export function isExportBusy(): boolean {
  return busy;
}

export async function exportCurrentProject(
  format: ExportFormat,
  onProgress?: (done: number) => void
): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    const project: USSDProject = useProjectStore.getState().project;
    const stem = slugify(project.title);
    // The documentation formats all render the same generated document.
    const doc = () => buildDocument(project);

    switch (format) {
      case "png":
        await exportPng(project);
        break;
      case "pdf":
        await exportPdf(project);
        break;
      case "ppt":
        await exportPpt(project);
        break;
      case "word":
        await exportWord(project);
        break;
      case "video":
        await exportVideo(project, onProgress);
        break;

      case "spec-html":
        downloadText(fullSpecHtml(doc()), stem + "-specification.html", "text/html");
        break;
      case "spec-word":
        // Word opens HTML happily, which keeps tables and headings intact.
        downloadText(fullSpecHtml(doc()), stem + "-specification.doc", "application/msword");
        break;
      case "spec-pdf":
        buildSpecPdf(doc()).save(stem + "-specification.pdf");
        break;

      case "dev-json":
        downloadText(JSON.stringify(doc().spec, null, 2), stem + ".ussd-spec.json", "application/json");
        break;
      case "dev-yaml":
        downloadText(doc().yaml, stem + ".ussd-spec.yaml", "text/yaml");
        break;
      case "api-md":
        downloadText(doc().api, stem + "-api-contract.md", "text/markdown");
        break;
      case "package":
        await exportDeveloperPackage(project);
        break;

      case "test-report": {
        const d = doc();
        downloadText(sectionHtml(d, "Test report", testsHtml(d)), stem + "-test-report.html", "text/html");
        break;
      }
      case "test-csv":
        downloadText(testsCsv(doc()), stem + "-test-results.csv", "text/csv");
        break;
    }
  } finally {
    busy = false;
  }
}
