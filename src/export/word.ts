/**
 * export/word.ts
 * Word (.doc) presentation export: the captured slide pages as images, so the
 * document shows exactly what the editor shows.
 */
import type { USSDProject } from "../models/types";
import { downloadBlob, slugify } from "./download";
import { capturePages } from "./live-capture";

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function exportWord(project: USSDProject): Promise<void> {
  const pages = await capturePages(project);

  const body = [
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" ',
    'xmlns:w="urn:schemas-microsoft-com:office:word" ',
    'xmlns="http://www.w3.org/TR/REC-html40">',
    '<head><meta charset="utf-8"><title>',
    escapeHtml(project.title.trim() || "USSD Flow"),
    "</title></head><body style=\"font-family:Arial\">",
    '<h1 style="color:#1c1c21;text-align:center">',
    escapeHtml(project.title.trim() || "USSD Flow"),
    "</h1>",
    ...pages.map(
      (c, i) =>
        '<p style="text-align:center' +
        (i > 0 ? ";page-break-before:always" : "") +
        '"><img src="' +
        c.toDataURL("image/png") +
        '" style="width:100%"></p>'
    ),
    "</body></html>",
  ].join("");

  downloadBlob(
    new Blob([body], { type: "application/msword" }),
    slugify(project.title) + ".doc"
  );
}
