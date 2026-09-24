/**
 * export/png.ts
 * PNG export: the slide pages exactly as shown in the editor, stacked.
 */
import type { USSDProject } from "../models/types";
import { downloadBlob, slugify } from "./download";
import { capturePages } from "./live-capture";

export async function exportPng(project: USSDProject): Promise<void> {
  const pages = await capturePages(project);
  if (!pages.length) return;

  const width = Math.max(...pages.map((c) => c.width));
  const gap = 24;
  const height = pages.reduce((h, c) => h + c.height, 0) + gap * (pages.length - 1);

  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("Could not create the export canvas.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  let y = 0;
  for (const page of pages) {
    ctx.drawImage(page, 0, y);
    y += page.height + gap;
  }

  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not encode the PNG.");
  downloadBlob(blob, slugify(project.title) + ".png");
}
