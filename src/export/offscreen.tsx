/**
 * export/offscreen.tsx
 * Renders a phone screen using the same React component as the editor, into
 * an offscreen DOM node, so html2canvas captures exactly what the user sees.
 */
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import html2canvas from "html2canvas";
import type { USScreen } from "../models/types";
import { PhoneScreen } from "../components/PhoneScreen";

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function ensureHost(): HTMLDivElement {
  if (!host) {
    host = document.createElement("div");
    host.id = "offscreen";
    document.body.appendChild(host);
  }
  return host;
}

/** Synchronously render a PhoneScreen into the offscreen host. */
export function renderPhoneOffscreen(screen: USScreen, widthPx = 640): HTMLElement {
  const h = ensureHost();
  let usedRoot = root;
  if (!usedRoot) {
    usedRoot = createRoot(h);
    root = usedRoot;
  }
  flushSync(() => {
    usedRoot.render(<PhoneScreen screen={screen} editable={false} active={false} />);
  });
  const node = h.firstElementChild as HTMLElement | null;
  if (!node) throw new Error("Offscreen render produced no element");
  node.style.width = widthPx + "px";
  return node;
}

export async function screenToCanvas(screen: USScreen): Promise<HTMLCanvasElement> {
  const node = renderPhoneOffscreen(screen);
  return html2canvas(node, { backgroundColor: "#1c1c21", scale: 2 });
}

/**
 * Empties the host through React. Detaching the node ourselves would leave the
 * root pointing at DOM that no longer exists, and every later render would
 * produce nothing — which silently broke every export past the first screen.
 */
export function clearOffscreen(): void {
  const usedRoot = root;
  if (!usedRoot) return;
  flushSync(() => usedRoot.render(null));
}

export async function allCanvases(screens: USScreen[]): Promise<HTMLCanvasElement[]> {
  const out: HTMLCanvasElement[] = [];
  try {
    for (const s of screens) out.push(await screenToCanvas(s));
  } finally {
    clearOffscreen();
  }
  return out;
}

export { downloadUrl } from "./download";