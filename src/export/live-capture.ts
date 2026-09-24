/**
 * export/live-capture.ts
 * Captures the slide exactly as it appears in the editor.
 *
 * Every visual export (PNG/PDF/PPT/Word) renders *this* — the real `#frame`
 * element, page by page — so a download is pixel-for-pixel what the user was
 * looking at. Re-rendering the screens offscreen with their own layout maths
 * is what used to make exports drift from the editor.
 */
import html2canvas from "html2canvas";
import type { USSDProject } from "../models/types";
import { pageCountOf } from "../core/geometry";
import { useProjectStore } from "../store/useProjectStore";

/**
 * Waits for React to commit and layout to settle.
 *
 * Deliberately timer-based: a background or hidden tab never fires
 * requestAnimationFrame, which would hang the export forever. Layout still
 * happens in a hidden tab, and that is all html2canvas needs.
 */
function settle(ms = 70): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => undefined);
    window.setTimeout(resolve, ms);
  });
}

export interface CapturedPage {
  canvas: HTMLCanvasElement;
  index: number;
}

/**
 * Renders every slide page of the project to a canvas. The editor is driven
 * page by page and put back exactly as it was, so an export never disturbs
 * the user's place in the project.
 */
export async function capturePages(project: USSDProject): Promise<HTMLCanvasElement[]> {
  const store = useProjectStore.getState();
  const originalPage = store.gridPage;
  const originalView = store.view;
  const originalMode = store.mode;

  // The frame only exists in the screen editor, and Edit Content dims the
  // cards that are not selected — neither belongs in an export.
  if (originalView !== "screens") store.setView("screens");
  if (originalMode === "content") store.toggleMode();
  await settle();

  const frame = document.getElementById("frame");
  if (!frame) {
    throw new Error("The slide frame is not on screen, so there is nothing to export.");
  }

  const canvases: HTMLCanvasElement[] = [];
  frame.classList.add("exporting");
  try {
    const pages = pageCountOf(project);
    for (let i = 0; i < pages; i++) {
      useProjectStore.getState().setGridPage(i);
      await settle();
      canvases.push(
        await html2canvas(frame, {
          backgroundColor: "#ffffff",
          scale: 2,
          logging: false,
          // The frame is fully on screen; capturing its own box avoids
          // scroll-offset drift inside html2canvas.
          width: frame.clientWidth,
          height: frame.clientHeight,
          windowWidth: document.documentElement.clientWidth,
          windowHeight: document.documentElement.clientHeight,
        })
      );
    }
  } finally {
    frame.classList.remove("exporting");
    const s = useProjectStore.getState();
    s.setGridPage(originalPage);
    if (originalView !== "screens") s.setView(originalView);
    if (originalMode === "content" && s.mode !== "content") s.toggleMode();
  }

  return canvases;
}
