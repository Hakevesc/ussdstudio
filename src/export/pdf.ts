/**
 * export/pdf.ts
 * Presentation PDF: one page per slide, captured from the editor so the
 * output matches the screen. (The technical specification PDF is separate —
 * see spec-pdf.ts.)
 */
import { jsPDF } from "jspdf";
import type { USSDProject } from "../models/types";
import { pageDims } from "../core/geometry";
import { downloadBlob, slugify } from "./download";
import { capturePages } from "./live-capture";

export async function exportPdf(project: USSDProject): Promise<void> {
  const pages = await capturePages(project);
  if (!pages.length) return;

  const { W, H } = pageDims(project.settings.ratio);
  const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: [W, H] });

  pages.forEach((canvas, i) => {
    if (i > 0) pdf.addPage([W, H], "landscape");
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, W, H, "F");
    // Fit the capture inside the slide, preserving its own proportions.
    const scale = Math.min(W / canvas.width, H / canvas.height);
    const w = canvas.width * scale;
    const h = canvas.height * scale;
    pdf.addImage(canvas.toDataURL("image/png"), "PNG", (W - w) / 2, (H - h) / 2, w, h);
  });

  downloadBlob(pdf.output("blob"), slugify(project.title) + ".pdf");
}
