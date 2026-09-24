/**
 * export/ppt.ts
 * Presentation deck: one slide per editor page, filled with the capture of
 * that page so the deck matches the screen exactly.
 */
import PptxGenJS from "pptxgenjs";
import type { USSDProject } from "../models/types";
import { downloadBlob, slugify } from "./download";
import { capturePages } from "./live-capture";

/** Slide size in inches, per pptxgenjs layout. */
function slideSize(ratio: USSDProject["settings"]["ratio"]) {
  return ratio === "4:3" ? { w: 10, h: 7.5 } : { w: 10, h: 5.625 };
}

/** Builds the deck; `reuse` lets the package share one capture pass. */
export async function buildPpt(
  project: USSDProject,
  reuse?: HTMLCanvasElement[]
): Promise<PptxGenJS> {
  const pages = reuse ?? (await capturePages(project));
  const pptx = new PptxGenJS();
  pptx.layout = project.settings.ratio === "4:3" ? "LAYOUT_4x3" : "LAYOUT_16x9";
  const { w: SW, h: SH } = slideSize(project.settings.ratio);

  for (const canvas of pages) {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };
    const scale = Math.min(SW / canvas.width, SH / canvas.height);
    const w = canvas.width * scale;
    const h = canvas.height * scale;
    slide.addImage({
      data: canvas.toDataURL("image/png"),
      x: (SW - w) / 2,
      y: (SH - h) / 2,
      w,
      h,
    });
  }

  return pptx;
}

export async function exportPpt(project: USSDProject): Promise<void> {
  const pptx = await buildPpt(project);
  // write() + our own download path, so the anchor is attached to the document
  // like every other export (writeFile() silently did nothing in some browsers).
  const blob = (await pptx.write({ outputType: "blob" })) as Blob;
  downloadBlob(blob, slugify(project.title) + ".pptx");
}
