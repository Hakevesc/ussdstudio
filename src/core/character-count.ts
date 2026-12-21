/**
 * core/character-count.ts
 * Character/layout rules shared by the editor, simulator, exporter and
 * validator. A phone screen shows 10 "rows" total; every wrapped title line
 * consumes one row.
 */
import { nextRowText } from "./nav-codes";
import type { USSDLine, USScreen } from "../models/types";

export const CHARS_PER_TITLE_LINE = 34;
export const SCREEN_ROW_CAPACITY = 10;

export function titleOf(screen: Pick<USScreen, "lines">): string {
  const t = screen.lines.find((l) => l.type === "title");
  return (t && t.text) || "";
}

export function isFooterLine(l: USSDLine): boolean {
  return l.type === "star" || l.type === "next";
}

/** The default option number of a "next page" row; projects can change it (core/nav-codes). */
export const NEXT_OPTION_NUMBER = 99;

/**
 * One line exactly as the handset paints it, numbering included.
 *
 * This is the single source of that formatting: the simulator draws from it,
 * the character counter measures it (the numbering is part of the payload the
 * gateway sends) and the pagination engine wraps it. If they disagreed, a
 * screen could pass validation and still overflow on a phone.
 */
export function renderedLineText(l: USSDLine, number: number): string {
  if (l.type === "item") return number + ". " + l.text;
  if (l.type === "next") return nextRowText(l.text);
  return l.text;
}

/** How many rows a screen's title occupies (at least 1 when present). */
export function titleLineCount(screen: Pick<USScreen, "lines">): number {
  const t = titleOf(screen);
  if (!t) return 0;
  return Math.max(1, Math.ceil(t.length / CHARS_PER_TITLE_LINE));
}

/** How many item/footer rows fit below the title on one phone screen. */
export function screenCapacity(screen: Pick<USScreen, "lines">): number {
  return Math.max(0, SCREEN_ROW_CAPACITY - titleLineCount(screen));
}