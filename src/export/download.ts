/**
 * export/download.ts
 * Small helpers shared by every exporter: blob/text downloads and the
 * file-name stem derived from the project title.
 */
export function slugify(title: string, fallback = "ussd-project"): string {
  const slug = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

/**
 * Triggers a file download. The anchor has to be *in the document* and the
 * object URL has to outlive the click — a detached anchor is ignored by
 * Firefox and by Chrome's stricter download handling, which is why exports
 * could silently do nothing.
 */
export function downloadUrl(url: string, filename: string, revoke = true): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    a.remove();
    if (revoke) URL.revokeObjectURL(url);
  }, 4000);
}

export function downloadBlob(blob: Blob, filename: string): void {
  downloadUrl(URL.createObjectURL(blob), filename);
}

export function downloadText(text: string, filename: string, mime: string): void {
  downloadBlob(new Blob([text], { type: mime + ";charset=utf-8" }), filename);
}
