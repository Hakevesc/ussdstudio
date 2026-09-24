/**
 * core/geometry.ts
 * Slide/deck layout geometry used by the preview grid and all exporters.
 * A slide is 4 columns of phone cards, with `rowsPerSlide` card rows.
 */
import type { ProjectSettings, Ratio, USScreen, USSDProject } from "../models/types";
import { titleLineCount } from "./character-count";
import { renderedPagesOf } from "./pagination";

export function screensPerPage(settings: Pick<ProjectSettings, "rowsPerSlide">): number {
  return 4 * settings.rowsPerSlide;
}

/**
 * Slides needed to show the whole flow. Counted over the *rendered* pages, not
 * the authored screens: one screen with fifteen options occupies several phone
 * cards, and the deck has to have room for all of them.
 */
export function pageCountOf(project: USSDProject): number {
  const cards = renderedPagesOf(project).length;
  return Math.max(1, Math.ceil(cards / screensPerPage(project.settings)));
}

export interface PageRef {
  start: number;
  count: number;
  rows: number;
}

export function exportPages(project: USSDProject): PageRef[] {
  const pages: PageRef[] = [];
  const per = screensPerPage(project.settings);
  const rows = project.settings.rowsPerSlide;
  const total = renderedPagesOf(project).length;
  for (let s = 0; s < total; s += per) {
    pages.push({ start: s, count: Math.min(per, total - s), rows });
  }
  if (pages.length === 0) pages.push({ start: 0, count: 0, rows });
  return pages;
}

export function pageDims(ratio: Ratio): { W: number; H: number } {
  return ratio === "4:3" ? { W: 1024, H: 768 } : { W: 1280, H: 720 };
}

export interface PageGrid {
  W: number;
  H: number;
  cols: number;
  margin: number;
  gap: number;
  titleH: number;
  cw: number;
  ch: number;
  rows: number;
}

export function pageGrid(
  canvases: Array<{ width: number; height: number }>,
  rows: number,
  ratio: Ratio
): PageGrid {
  const { W, H } = pageDims(ratio);
  const cols = 4;
  const margin = 48;
  const gap = 22;
  const titleH = 100;
  const aspect = canvases.length ? canvases[0].height / canvases[0].width : 16 / 19;
  const cw = (W - 2 * margin - gap * (cols - 1)) / cols;
  const maxCh = (H - titleH - gap) / rows - gap;
  const ch = Math.max(50, Math.min(cw * aspect, maxCh));
  return { W, H, cols, margin, gap, titleH, cw, ch, rows };
}

export function ratioClass(ratio: Ratio): string {
  return ratio === "4:3" ? "ratio43" : "ratio169";
}

/* ---------------------- phone card sizing ---------------------- */
/**
 * Natural height of a phone card at scale 1, in px. The constants mirror the
 * `.ussd` rules in styles.css — every one of them is multiplied by `--pscale`
 * there, so the whole card scales linearly and this estimate stays valid.
 */
const PHONE_PAD = 16; // .ussd padding, top + bottom
const CARD_PAD = 22; // .card padding, top + bottom
const ROW_H = 17; // 12.5px × 1.35 line-height
const TITLE_GAP = 12; // .linrow.lt margin-bottom
const SPACER_MIN = 8;
const INPUT_H = 29; // input line + its margins
const ACTIONS_H = 33; // Cancel / Send row (measured)
const SAFETY = 6; // rounding + borders

/**
 * Smallest scale the row height is budgeted for; below this the grid scrolls
 * instead of packing the cards tighter.
 */
export const MIN_CARD_SCALE = 0.55;

/**
 * Hard floor for a card's own contents. It sits under MIN_CARD_SCALE because
 * the row-height estimate cannot see how a narrow column wraps labels, and a
 * screen that misses the budget by a few pixels should shrink the last step
 * rather than drop a menu option off the bottom of the card.
 */
export const MIN_FIT_SCALE = 0.45;

/**
 * The row count whose card size is the house standard. A 1-row slide has the
 * height for far taller cards, but a stretched phone reads as a different
 * device rather than a bigger one, so it borrows this size and leaves the
 * spare room empty. Only a 3-row slide, which has less height than this,
 * shrinks below it.
 */
export const BASELINE_ROWS = 2;

/** Height of one card row when `rows` of them share `avail` px. */
export function rowHeight(avail: number, rows: number, gap: number): number {
  return Math.floor((avail - gap * (rows - 1)) / rows);
}

/**
 * The card height for a slide: the row's own share of the height, but never
 * more than the baseline, so cards are the same size at 1 and 2 rows.
 */
export function cardHeight(avail: number, rows: number, gap: number): number {
  return Math.min(rowHeight(avail, rows, gap), rowHeight(avail, BASELINE_ROWS, gap));
}

/**
 * Height a card needs at scale 1 assuming no label wraps. Used only for the
 * grid's scroll threshold — the exact fit is measured in the DOM, since a
 * narrow column wraps labels and adds rows this cannot see.
 */
export function estimateCardHeight(screen: Pick<USScreen, "lines">): number {
  const titleRows = titleLineCount(screen);
  const contentRows = screen.lines.filter((l) => l.type !== "title").length;
  return (
    PHONE_PAD +
    CARD_PAD +
    titleRows * ROW_H +
    (titleRows ? TITLE_GAP : 0) +
    contentRows * ROW_H +
    SPACER_MIN +
    INPUT_H +
    ACTIONS_H +
    SAFETY
  );
}