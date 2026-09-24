/**
 * export/spec-pdf.ts
 * The technical specification as a real text PDF (Phase 5, #15): selectable,
 * searchable text rather than screenshots. The presentation deck in pdf.ts
 * stays image-based — the two exports serve different audiences.
 */
import { jsPDF } from "jspdf";
import type { ProjectDocument } from "../documentation/document-engine";

const PAGE_W = 595.28; // A4 portrait, points
const PAGE_H = 841.89;
const MARGIN = 48;
const BODY_W = PAGE_W - MARGIN * 2;

class Writer {
  private y = MARGIN;

  constructor(private readonly pdf: jsPDF) {}

  private room(height: number) {
    if (this.y + height > PAGE_H - MARGIN) {
      this.pdf.addPage();
      this.y = MARGIN;
    }
  }

  gap(height = 10) {
    this.y += height;
  }

  heading(text: string, size = 15) {
    this.room(size + 18);
    this.gap(8);
    this.pdf.setFont("helvetica", "bold");
    this.pdf.setFontSize(size);
    this.pdf.setTextColor(28, 28, 33);
    this.pdf.text(text, MARGIN, this.y);
    this.y += 6;
    this.pdf.setDrawColor(254, 53, 61);
    this.pdf.setLineWidth(1.4);
    this.pdf.line(MARGIN, this.y, MARGIN + BODY_W, this.y);
    this.y += 14;
  }

  subheading(text: string) {
    this.room(24);
    this.gap(6);
    this.pdf.setFont("helvetica", "bold");
    this.pdf.setFontSize(11.5);
    this.pdf.setTextColor(28, 28, 33);
    this.pdf.text(text, MARGIN, this.y);
    this.y += 14;
  }

  paragraph(text: string, opts: { mono?: boolean; muted?: boolean; size?: number } = {}) {
    const size = opts.size ?? 10;
    this.pdf.setFont(opts.mono ? "courier" : "helvetica", "normal");
    this.pdf.setFontSize(size);
    if (opts.muted) this.pdf.setTextColor(110, 110, 125);
    else this.pdf.setTextColor(28, 28, 33);
    for (const line of this.pdf.splitTextToSize(text, BODY_W) as string[]) {
      this.room(size + 4);
      this.pdf.text(line, MARGIN, this.y);
      this.y += size + 3;
    }
  }

  keyValues(rows: Array<[string, string]>) {
    for (const [key, value] of rows) {
      this.room(16);
      this.pdf.setFont("helvetica", "normal");
      this.pdf.setFontSize(10);
      this.pdf.setTextColor(110, 110, 125);
      this.pdf.text(key, MARGIN, this.y);
      this.pdf.setFont("helvetica", "bold");
      this.pdf.setTextColor(28, 28, 33);
      const wrapped = this.pdf.splitTextToSize(value, BODY_W - 150) as string[];
      wrapped.forEach((line, i) => {
        if (i > 0) {
          this.room(13);
          this.y += 13;
        }
        this.pdf.text(line, MARGIN + 150, this.y);
      });
      this.y += 15;
    }
  }

  table(headers: string[], rows: string[][], widths: number[]) {
    const total = widths.reduce((a, b) => a + b, 0);
    const cols = widths.map((w) => (w / total) * BODY_W);
    const cell = (text: string, w: number) => this.pdf.splitTextToSize(text, w - 8) as string[];

    const drawRow = (values: string[], bold: boolean) => {
      const wrapped = values.map((v, i) => cell(v, cols[i]));
      const height = Math.max(...wrapped.map((w) => w.length)) * 11 + 8;
      this.room(height);
      if (bold) {
        this.pdf.setFillColor(244, 244, 248);
        this.pdf.rect(MARGIN, this.y - 9, BODY_W, height, "F");
      }
      this.pdf.setFont(bold ? "helvetica" : "helvetica", bold ? "bold" : "normal");
      this.pdf.setFontSize(9);
      this.pdf.setTextColor(28, 28, 33);
      let x = MARGIN;
      wrapped.forEach((lines, i) => {
        lines.forEach((line, li) => this.pdf.text(line, x + 4, this.y + li * 11));
        x += cols[i];
      });
      this.y += height;
      this.pdf.setDrawColor(216, 216, 224);
      this.pdf.setLineWidth(0.5);
      this.pdf.line(MARGIN, this.y - 6, MARGIN + BODY_W, this.y - 6);
    };

    drawRow(headers, true);
    for (const row of rows) drawRow(row, false);
    this.gap(8);
  }
}

export function buildSpecPdf(doc: ProjectDocument): jsPDF {
  const pdf = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const w = new Writer(pdf);
  const o = doc.overview;

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(24);
  pdf.setTextColor(28, 28, 33);
  pdf.text("USSD Service Specification", MARGIN, MARGIN + 14);
  w.gap(48);
  w.paragraph(`${o.service} · ${o.ussdCode} · version ${o.version} · generated ${o.generated}`, {
    muted: true,
  });

  w.heading("Service overview");
  w.keyValues([
    ["Service", o.service],
    ["USSD code", o.ussdCode],
    ["Specification version", o.version],
    ["Status", o.status],
    ["Screens", `${o.screenCount} (${o.pageCount} phone pages)`],
    ["Flow depth", String(o.flowDepth)],
    ["Test cases", `${o.testCount} — ${doc.tests.passed} passed, ${doc.tests.failed} failed`],
    ["Screen coverage", `${doc.tests.coveragePercent}%`],
    ["Validation", `${o.errors} errors · ${o.warnings} warnings · ${o.infos} notes`],
    ["Flow health", `${o.healthScore} — ${o.healthLabel}`],
    ["Longest response", `${o.longestScreenChars} / ${o.charLimit} characters`],
  ]);

  w.heading("Flow diagram");
  w.paragraph(doc.flow.tree, { mono: true, size: 8.5 });

  w.heading("Screen specifications");
  for (const screen of doc.screens) {
    w.subheading(`${screen.docId} — ${screen.name}${screen.isContinuation ? " (pagination page)" : ""}`);
    w.keyValues([
      ["Type", screen.kind],
      ["Previous", screen.previous.join(", ") || "—"],
      ["Next", screen.next.join(", ") || "—"],
      [
        "Characters",
        `${screen.characters.chars} / ${screen.characters.limit} (${screen.characters.encoding}, ${screen.characters.segments} segment${screen.characters.segments > 1 ? "s" : ""})`,
      ],
      ["Internal id", screen.uuid],
    ]);
    const body = [screen.message, "", ...screen.lines];
    if (screen.input) body.push("", screen.input.label || "Reply:", "[            ]");
    w.paragraph(body.join("\n"), { mono: true, size: 9 });
    if (screen.input) {
      w.paragraph(
        `Field ${screen.input.name} · ${screen.input.type}${screen.input.masked ? " (masked)" : ""} · ` +
          `${screen.input.required ? "required" : "optional"} · ${screen.input.validation.join("; ")} · ` +
          `on failure: ${screen.input.errorMessage}`,
        { size: 9 }
      );
    }
    w.table(
      ["Input", "Condition", "Destination"],
      screen.transitions.map((t) => [t.input, t.condition, t.destination]),
      [18, 26, 56]
    );
  }

  w.heading("Requirements matrix");
  if (doc.tests.requirements.length) {
    w.table(
      ["Requirement", "Screen", "Test", "Status"],
      doc.tests.requirements.map((r) => [r.requirement, r.screen, r.test, r.status]),
      [26, 30, 30, 14]
    );
  } else {
    w.paragraph("The entry screen has no options yet, so there is nothing to trace.", { muted: true });
  }

  w.heading("Test cases");
  if (doc.tests.total) {
    w.table(
      ["ID", "Name", "Inputs", "Expected", "Status"],
      doc.tests.tests.map((t) => [
        t.docId,
        t.name,
        t.inputs.join(" → ") || "—",
        t.expected,
        t.result === "passed" ? "PASS" : "FAIL",
      ]),
      [14, 24, 22, 28, 12]
    );
  } else {
    w.paragraph("No test cases recorded yet.", { muted: true });
  }

  w.heading("Validation");
  if (doc.validation.length) {
    w.table(
      ["ID", "Severity", "Screen", "Message"],
      doc.validation.map((v) => [
        v.id,
        v.severity,
        v.screenId ? (doc.ids.byUuid.get(v.screenId) ?? "—") : "—",
        v.message,
      ]),
      [12, 14, 14, 60]
    );
  } else {
    w.paragraph("No issues found.");
  }

  return pdf;
}
