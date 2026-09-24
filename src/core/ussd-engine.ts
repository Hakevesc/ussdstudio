/**
 * core/ussd-engine.ts
 * The USSD engine facade: everything the UI, simulator and exporters need
 * to reason about a USSD flow goes through this module.
 */
import type { USScreen } from "../models/types";
import {
  CHARS_PER_TITLE_LINE,
  NEXT_OPTION_NUMBER,
  SCREEN_ROW_CAPACITY,
  isFooterLine,
  renderedLineText,
  screenCapacity,
  titleLineCount,
  titleOf,
} from "./character-count";
import {
  DEVICE_ROW_CAPACITY,
  paginateOne,
  paginateProject,
  paginateScreen,
  paginationContext,
  rowsForText,
} from "./pagination";

export {
  // Display-only metrics: these size cards on a slide, and are deliberately
  // NOT what the limits engine paginates by (Phase 4.1 §19).
  CHARS_PER_TITLE_LINE,
  SCREEN_ROW_CAPACITY,
  screenCapacity,
  titleLineCount,
  // The limits engine.
  DEVICE_ROW_CAPACITY,
  NEXT_OPTION_NUMBER,
  isFooterLine,
  paginateOne,
  paginateProject,
  paginateScreen,
  paginationContext,
  renderedLineText,
  rowsForText,
  titleOf,
};
export type { PaginationContext, RenderedPage } from "./pagination";

export interface NumberedItem {
  number: number;
  text: string;
}

/** Item lines with their running numbers (starting at screen.start). */
export function numberedItems(screen: USScreen): NumberedItem[] {
  const items: NumberedItem[] = [];
  let n = screen.start;
  for (const l of screen.lines) {
    if (l.type !== "item") continue;
    items.push({ number: n, text: l.text });
    n += 1;
  }
  return items;
}
/** A screen line as the handset paints it, with menu numbering applied. */
export interface DisplayLine {
  type: USScreen["lines"][number]["type"];
  /** Ready-to-print text, e.g. "3. Internet" or "99. Next". */
  text: string;
}

/**
 * Formats every line of a screen for a device display. Both simulator
 * handsets render from this, so numbering can never drift between them.
 */
export function displayLines(screen: USScreen): DisplayLine[] {
  let n = screen.start;
  return screen.lines.map((l) => {
    const text = renderedLineText(l, n);
    if (l.type === "item") n += 1;
    return { type: l.type, text };
  });
}
