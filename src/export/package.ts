/**
 * export/package.ts
 * "Export Developer Package" (Phase 5, #14): one click, one zip containing
 * everything a development team needs — overview, flow diagram, screen specs,
 * requirements matrix, test report, machine-readable specs, screen images and
 * the stakeholder deck.
 */
import JSZip from "jszip";
import type { USSDProject } from "../models/types";
import { buildDocument } from "../documentation/document-engine";
import { requirementsCsv, testsCsv } from "../documentation/csv";
import { downloadBlob, slugify } from "./download";
import { capturePages } from "./live-capture";
import { renderedPagesOf } from "../core/pagination";
import { allCanvases } from "./offscreen";
import { buildPpt } from "./ppt";
import { buildSpecPdf } from "./spec-pdf";
import {
  flowHtml,
  overviewHtml,
  requirementsHtml,
  screensHtml,
  sectionHtml,
  testsHtml,
  validationHtml,
} from "./spec-html";

/** Rasterise the flow SVG so the package carries both vector and bitmap. */
async function svgToPng(svg: string): Promise<Blob | null> {
  try {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("SVG rasterisation failed"));
        img.src = url;
      });
      const canvas = document.createElement("canvas");
      canvas.width = (img.naturalWidth || 800) * 2;
      canvas.height = (img.naturalHeight || 600) * 2;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null; // the vector diagram is always there, so this is optional
  }
}

export async function exportDeveloperPackage(project: USSDProject): Promise<void> {
  const doc = buildDocument(project);
  const zip = new JSZip();

  zip.file(
    "README.html",
    sectionHtml(doc, "USSD Service Specification", overviewHtml(doc) + flowHtml(doc))
  );
  zip.file("specification.pdf", buildSpecPdf(doc).output("blob"));
  zip.file("flow.svg", doc.flow.svg);
  const flowPng = await svgToPng(doc.flow.svg);
  if (flowPng) zip.file("flow.png", flowPng);

  const docs = zip.folder("documentation")!;
  docs.file("screens.html", sectionHtml(doc, "Screen specifications", screensHtml(doc)));
  docs.file(
    "requirements.html",
    sectionHtml(doc, "Requirements & validation", requirementsHtml(doc) + validationHtml(doc))
  );
  docs.file("requirements.csv", requirementsCsv(doc));
  docs.file("test-cases.html", sectionHtml(doc, "Test cases", testsHtml(doc)));
  docs.file("test-cases.csv", testsCsv(doc));

  const spec = zip.folder("specification")!;
  spec.file("ussd.json", JSON.stringify(doc.spec, null, 2));
  spec.file("ussd.yaml", doc.yaml);
  spec.file("api.md", doc.api);
  spec.file("project.ussd.json", JSON.stringify(project, null, 2));

  // Screen images, named by their documentation id so the specs line up.
  const canvases = await allCanvases(renderedPagesOf(project).map((p) => p.screen));
  const images = zip.folder("assets")!.folder("screen-images")!;
  project.screens.forEach((screen, i) => {
    const canvas = canvases[i];
    if (!canvas) return;
    const id = doc.ids.byUuid.get(screen.id) ?? "screen-" + (i + 1);
    images.file(id + ".png", canvas.toDataURL("image/png").split(",")[1], { base64: true });
  });

  // The deck mirrors the editor, so it uses slide captures rather than the
  // per-screen images above.
  const slides = await capturePages(project);
  slides.forEach((canvas, i) => {
    zip
      .folder("assets")!
      .file("slide-" + (i + 1) + ".png", canvas.toDataURL("image/png").split(",")[1], {
        base64: true,
      });
  });

  const pptx = await buildPpt(project, slides);
  const deck = (await pptx.write({ outputType: "blob" })) as Blob;
  zip.folder("presentation")!.file("ussd-flow.pptx", deck);

  const archive = await zip.generateAsync({ type: "blob" });
  downloadBlob(archive, slugify(project.title) + "-developer-package.zip");
}
