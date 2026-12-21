/**
 * core/pagination.ts
 * The USSD limits engine (Phase 4.1).
 *
 * One authored screen is rendered into the sequence of pages a handset would
 * actually show, for one language. Three limits are enforced together:
 *
 *   1. menu capacity   — how many content items a page may list
 *   2. device rows     — how many wrapped lines the screen can paint
 *   3. character limit — how much the gateway will carry, per encoding
 *
 * The character check runs *after* the row/capacity split and can pull an item
 * back off a page (§3, §9), which is why Amharic paginates earlier than English
 * from the very same flow (§10).
 *
 * Two measurements live here and must not be confused (§19):
 *   - `columns`/rows is a *display* metric — how the text wraps on glass.
 *   - `chars` is a *transport* metric — GSM-7 septets or UCS-2 units.
 * A screen can fail either one independently.
 *
 * Nothing in this module mutates the project. Pages are derived on demand
 * (§12), so editing an item re-renders the pages instead of rewriting them.
 */
import type {
  PaginationOptions,
  USSDEncoding,
  USSDLanguageConfig,
  USSDLine,
  USSDProject,
  USScreen,
} from "../models/types";
import { activeLanguageOf, menuCapacityOf } from "../models/types";
import { renderedLineText } from "./character-count";
import { footerText, navOf } from "./nav-codes";
import type { NavCodes } from "../models/types";
import { countChars, screenText } from "./character-counter";

/** Rows a feature-phone USSD dialog can paint before it must paginate. */
export const DEVICE_ROW_CAPACITY = 10;

/**
 * Characters one device row holds. A display metric, deliberately separate
 * from any character limit — it decides wrapping, never whether the payload
 * fits the gateway.
 */
export const DEFAULT_DEVICE_COLUMNS = 34;

/** The wording of the rows the engine adds: "Next" for the next-page row, "* Back", "** Home". */
export function navRowTexts(nav: NavCodes): { next: string; back: string; home: string } {
  return {
    next: nav.next.label || "Next",
    back: footerText(nav.back.code, nav.back.label),
    home: footerText(nav.home.code, nav.home.label),
  };
}

export interface PaginationContext {
  lang: USSDLanguageConfig;
  maxMenuItems: number;
  options: PaginationOptions;
  /** Characters per device row. Display metric (see the note above). */
  columns: number;
  rowCapacity: number;
  /** Footer rows the engine adds, worded from the project's navigation codes. */
  navText: { next: string; back: string; home: string };
}

/** One page as a handset would show it, plus the trace back to the author's screen. */
export interface RenderedPage {
  /** Stable derived id: the screen's id for page 1, `${id}#p2` after that. */
  id: string;
  /** The authored screen this page was rendered from. */
  logicalId: string;
  /** 0-based page number within that screen. */
  pageIndex: number;
  pageCount: number;
  /** Renderable screen. Never stored — rebuilt whenever the author edits. */
  screen: USScreen;
  /**
   * For each line in `screen.lines`, its index in the *authored* screen's
   * `lines`, or -1 when the engine generated the row. This is what lets the
   * editor write an edit back to the right place without storing pages.
   */
  lineMap: number[];
  chars: number;
  encoding: USSDEncoding;
  rows: number;
  /** Still over the character limit with nothing left to move off the page. */
  overflow: boolean;
}

/** Derived id for page `pageIndex` of a screen. Page 1 keeps the screen's id. */
export function pageIdOf(logicalId: string, pageIndex: number): string {
  return pageIndex === 0 ? logicalId : `${logicalId}#p${pageIndex + 1}`;
}

/** The authored screen id behind a rendered page id. */
export function logicalIdOf(pageId: string): string {
  const hash = pageId.indexOf("#p");
  return hash === -1 ? pageId : pageId.slice(0, hash);
}

export function isFooterLine(l: USSDLine): boolean {
  return l.type === "star" || l.type === "next";
}

/**
 * Rows one line of text occupies once wrapped to `columns`, breaking on words
 * the way a handset does and hard-breaking a word longer than the row.
 */
export function rowsForText(text: string, columns: number): number {
  if (!text || columns <= 0) return 1;
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 1;

  let rows = 1;
  let used = 0;
  for (const word of words) {
    if (word.length > columns) {
      if (used > 0) rows += 1;
      rows += Math.ceil(word.length / columns) - 1;
      used = word.length % columns || columns;
      continue;
    }
    const need = used === 0 ? word.length : word.length + 1;
    if (used + need <= columns) used += need;
    else {
      rows += 1;
      used = word.length;
    }
  }
  return rows;
}

export function paginationContext(
  project: USSDProject,
  langCode?: string,
  columns = DEFAULT_DEVICE_COLUMNS
): PaginationContext {
  const settings = project.settings;
  const lang =
    (langCode && settings.languages.find((l) => l.code === langCode)) || activeLanguageOf(settings);
  return {
    lang,
    maxMenuItems: menuCapacityOf(settings, lang),
    options: settings.pagination,
    columns,
    rowCapacity: DEVICE_ROW_CAPACITY,
    navText: navRowTexts(navOf(project)),
  };
}

interface Assembled {
  lines: USSDLine[];
  lineMap: number[];
  rows: number;
  chars: number;
  itemCount: number;
  /** Display number the page's first item carries. */
  start: number;
}

/**
 * Builds the lines of one page: the screen's title, the items allotted to it,
 * the navigation rows the engine owes it, and — only on the final page — the
 * footer rows the author wrote by hand. Generated rows map to -1.
 */
function assemble(
  screen: USScreen,
  titleIdx: number[],
  itemIdx: number[],
  footerIdx: number[],
  isFirst: boolean,
  isLast: boolean,
  startNumber: number,
  ctx: PaginationContext
): Assembled {
  const lines: USSDLine[] = [];
  const lineMap: number[] = [];
  const push = (line: USSDLine, origin: number) => {
    lines.push(line);
    lineMap.push(origin);
  };

  for (const i of titleIdx) push({ ...screen.lines[i] }, i);
  for (const i of itemIdx) push({ ...screen.lines[i] }, i);

  // Author's own footers ride the last page, so a generated "Next" on earlier
  // pages never sits below a hand-written "* Back".
  const authored = isLast ? footerIdx.map((i) => ({ line: screen.lines[i], origin: i })) : [];
  const authoredTexts = new Set(authored.map((a) => a.line.text.trim()));

  const opts = ctx.options;
  const nav = ctx.navText;
  if (!isLast && opts.autoNext && !authoredTexts.has(nav.next)) {
    push({ type: "next", text: nav.next }, -1);
  }
  if (!isFirst && opts.autoBack && !authoredTexts.has(nav.back)) {
    push({ type: "star", text: nav.back }, -1);
  }
  if (!isFirst && opts.autoHome && !authoredTexts.has(nav.home)) {
    push({ type: "star", text: nav.home }, -1);
  }
  for (const a of authored) push({ ...a.line }, a.origin);

  const draft: USScreen = { ...screen, start: startNumber, lines };
  // Wrapping is measured on what the handset paints — "10. Internet" is wider
  // than "Internet", and that difference decides whether a row is spent.
  let num = startNumber;
  let rows = 0;
  for (const l of lines) {
    rows += rowsForText(renderedLineText(l, num), ctx.columns);
    if (l.type === "item") num += 1;
  }
  const { chars } = countChars(screenText(draft), ctx.lang.encoding);
  return { lines, lineMap, rows, chars, itemCount: itemIdx.length, start: startNumber };
}

/**
 * Renders one authored screen into its page sequence for a single language.
 *
 * The inner loop adds one item at a time and keeps it only while all three
 * limits still hold; the moment a candidate breaks one, the page closes and
 * the item starts the next page. An item that fits none of them alone is still
 * placed (so the loop always advances) and the page is marked `overflow`.
 */
export function paginateScreen(screen: USScreen, ctx: PaginationContext): RenderedPage[] {
  const titleIdx: number[] = [];
  const itemIdx: number[] = [];
  const footerIdx: number[] = [];
  screen.lines.forEach((l, i) => {
    if (l.type === "title") titleIdx.push(i);
    else if (l.type === "item") itemIdx.push(i);
    else if (isFooterLine(l)) footerIdx.push(i);
  });

  const build = (
    items: number[],
    isFirst: boolean,
    isLast: boolean,
    startNumber: number
  ): Assembled => assemble(screen, titleIdx, items, footerIdx, isFirst, isLast, startNumber, ctx);

  // Pagination off, or nothing to split: one page carrying everything.
  if (!ctx.options.auto || itemIdx.length === 0) {
    const a = build(itemIdx, true, true, screen.start);
    return [finish(screen, a, 0, 1, ctx)];
  }

  const groups: number[][] = [];
  let remaining = [...itemIdx];

  while (remaining.length > 0) {
    const isFirst = groups.length === 0;
    const page: number[] = [];

    while (remaining.length > 0) {
      const candidate = [...page, remaining[0]];
      // Whether this page needs a "Next" row depends on what is left *after*
      // taking this item — and that row costs a device row and characters, so
      // it has to be part of the very measurement that decides the candidate.
      // Measuring it as the last page when it isn't would let a candidate in
      // on the strength of a Next row the rebuild then puts back.
      const isLast = remaining.length === 1;
      const a = build(candidate, isFirst, isLast, startFor(groups, screen, ctx));

      const fits =
        candidate.length <= ctx.maxMenuItems &&
        a.rows <= ctx.rowCapacity &&
        a.chars <= ctx.lang.maxCharacters;

      if (!fits) break;
      page.push(remaining.shift()!);
    }

    // Guarantee progress: a single item that busts every limit still gets a page.
    if (page.length === 0) page.push(remaining.shift()!);
    groups.push(page);
  }

  const pageCount = groups.length;
  return groups.map((items, i) => {
    const a = build(items, i === 0, i === pageCount - 1, startFor(groups.slice(0, i), screen, ctx));
    return finish(screen, a, i, pageCount, ctx);
  });
}

/** Display number the first item of the next page carries. */
function startFor(previous: number[][], screen: USScreen, ctx: PaginationContext): number {
  if (ctx.options.numbering === "restart") return screen.start;
  return screen.start + previous.reduce((n, g) => n + g.length, 0);
}

function finish(
  screen: USScreen,
  a: Assembled,
  pageIndex: number,
  pageCount: number,
  ctx: PaginationContext
): RenderedPage {
  // Wire the rows the engine generated to the pages either side of this one.
  // Without this a simulated "99. Next" would have nowhere to go — the author
  // never typed the row, so it carries no target of its own (§7).
  const lines = a.lines.map((l, j) => {
    if (a.lineMap[j] !== -1) return l;
    if (l.type === "next" && pageIndex + 1 < pageCount) {
      return { ...l, target: pageIdOf(screen.id, pageIndex + 1) };
    }
    if (l.type === "star" && l.text === ctx.navText.back && pageIndex > 0) {
      return { ...l, target: pageIdOf(screen.id, pageIndex - 1) };
    }
    return l;
  });

  return {
    id: pageIdOf(screen.id, pageIndex),
    logicalId: screen.id,
    pageIndex,
    pageCount,
    screen: {
      ...screen,
      id: pageIdOf(screen.id, pageIndex),
      start: a.start,
      lines,
      isContinuation: pageIndex > 0 ? true : undefined,
    },
    lineMap: a.lineMap,
    chars: a.chars,
    encoding: ctx.lang.encoding,
    rows: a.rows,
    overflow: a.chars > ctx.lang.maxCharacters,
  };
}

/** Every page of every screen, in flow order, for one language. */
export function paginateProject(project: USSDProject, langCode?: string): RenderedPage[] {
  const ctx = paginationContext(project, langCode);
  return project.screens.flatMap((s) => paginateScreen(s, ctx));
}

/**
 * `paginateProject`, memoised on the project reference.
 *
 * The store replaces the project object on every edit, so reference equality is
 * an exact cache key — and React components can select these pages without
 * getting a freshly built array (and therefore a re-render) on every unrelated
 * state change.
 */
let pageCache: { project: USSDProject; lang: string; pages: RenderedPage[] } | null = null;

export function renderedPagesOf(project: USSDProject, langCode?: string): RenderedPage[] {
  const lang = langCode ?? project.settings.activeLanguage;
  if (pageCache && pageCache.project === project && pageCache.lang === lang) {
    return pageCache.pages;
  }
  const pages = paginateProject(project, lang);
  pageCache = { project, lang, pages };
  return pages;
}

/**
 * The project as it is *presented*: same settings and metadata, but `screens`
 * holds the rendered pages instead of the authored screens.
 *
 * This is what the simulator runs and what the exporters draw, so a caller
 * pressing "99. Next" walks onto page 2 exactly as they would on a handset,
 * and every existing helper that iterates `project.screens` keeps working
 * without knowing pagination happened.
 */
let renderedCache: { project: USSDProject; lang: string; rendered: USSDProject } | null = null;

export function renderedProject(project: USSDProject, langCode?: string): USSDProject {
  const lang = langCode ?? project.settings.activeLanguage;
  if (renderedCache && renderedCache.project === project && renderedCache.lang === lang) {
    return renderedCache.rendered;
  }
  const rendered: USSDProject = {
    ...project,
    screens: renderedPagesOf(project, lang).map((p) => p.screen),
  };
  renderedCache = { project, lang, rendered };
  return rendered;
}

/** Pages belonging to one authored screen. */
export function paginateOne(
  project: USSDProject,
  screen: USScreen,
  langCode?: string
): RenderedPage[] {
  return paginateScreen(screen, paginationContext(project, langCode));
}
