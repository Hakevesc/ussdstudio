/**
 * export/video-assets.ts
 * The Switzer font and the M-PESA pattern the videos are drawn with, fetched
 * only when somebody opens the video dialog.
 */
import medium from "../assets/fonts/switzer-500.woff2?url";
import semibold from "../assets/fonts/switzer-600.woff2?url";
import bold from "../assets/fonts/switzer-700.woff2?url";
import patternUrl from "../assets/m-pesa-pattern.svg?url";

/** The pattern drawn once per background, already in its colour. */
export interface VideoAssets {
  onRed: HTMLCanvasElement;
  onWhite: HTMLCanvasElement;
}

/** Name of our own copy, so an installed Switzer cannot take its place. */
export const VIDEO_FONT = "Switzer Video";

const PATTERN_SIZE = 2000;

function tinted(img: HTMLImageElement, color: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PATTERN_SIZE;
  const c = canvas.getContext("2d")!;
  c.drawImage(img, 0, 0, PATTERN_SIZE, PATTERN_SIZE);
  c.globalCompositeOperation = "source-in";
  c.fillStyle = color;
  c.fillRect(0, 0, PATTERN_SIZE, PATTERN_SIZE);
  return canvas;
}

async function load(): Promise<VideoAssets> {
  const fonts = [
    [medium, "500"],
    [semibold, "600"],
    [bold, "700"],
  ].map(async ([url, weight]) => {
    document.fonts.add(await new FontFace(VIDEO_FONT, `url("${url}")`, { weight }).load());
  });
  const img = new Image();
  img.src = patternUrl;
  await Promise.all([...fonts, img.decode()]);
  return { onRed: tinted(img, "#ff8f98"), onWhite: tinted(img, "#cf001f") };
}

let loading: Promise<VideoAssets> | null = null;

export function videoAssets(): Promise<VideoAssets> {
  loading ??= load().catch((err) => {
    loading = null; // a failed fetch may be tried again
    throw err;
  });
  return loading;
}
