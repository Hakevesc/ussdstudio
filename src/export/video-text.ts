/** export/video-text.ts — canvas text and shape helpers for the video. */
import { VIDEO_FONT } from "./video-assets";

export type Ctx = CanvasRenderingContext2D;

/** Switzer has no Ethiopic letters; Amharic falls through to a system font. */
const FAMILY = `"${VIDEO_FONT}", "Noto Sans Ethiopic", Nyala, "Segoe UI", system-ui, sans-serif`;

export function font(c: Ctx, size: number, weight: 500 | 600 | 700 = 500): void {
  c.font = `${weight} ${size}px ${FAMILY}`;
}

/** Wraps to the width, honouring line breaks and splitting over-long words. */
export function wrap(c: Ctx, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (let word of para.split(" ")) {
      const joined = line ? line + " " + word : word;
      if (c.measureText(joined).width <= width) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      while (c.measureText(word).width > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && c.measureText(word.slice(0, n)).width > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

/** At most `max` lines, the last one ending in "…" when text was cut. */
export function clamp(c: Ctx, text: string, width: number, max: number): string[] {
  const lines = wrap(c, text, width);
  if (lines.length <= max) return lines;
  let last = lines[max - 1];
  while (last && c.measureText(last + "…").width > width) last = last.slice(0, -1);
  return [...lines.slice(0, max - 1), last.trimEnd() + "…"];
}

export function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}
