/**
 * import/pptx-journey.ts
 * Turns a journey deck (phone mock-ups with screen text on top, one flow per
 * section) into a project. Pure: it works on what pptx-reader extracted, so it
 * runs and is tested outside the browser.
 *
 * Conventions read from the deck, all optional:
 *  - a title slide's title names the project; a "*727#" in a subtitle is the
 *    USSD code; later title slides name the section the next slides draw
 *  - a text box sitting on a picture is a phone screen; other text boxes on
 *    that slide are notes and become the nearest screen's description
 *  - in a screen: leading text is the title, "1. …" lines are options,
 *    "99. …" is the next-page row, "00 Back" / "* Back" are footer rows, and a
 *    line of underscores means the user types an answer
 *  - screens left to right, top to bottom, are steps in that order; the same
 *    screen drawn on several slides becomes one screen
 *
 * Links are a best guess (an option is linked to the step whose title or
 * section it names); anything it cannot place is left for the designer.
 */
import type { USSDInput, USSDLine, USSDProject, USScreen } from "../models/types";
import { createDefaultProject, newId } from "../models/types";
import { presetById } from "../core/input-presets";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SlideText {
  text: string;
  /** Null for a placeholder that takes its box from the layout. */
  rect: Rect | null;
  /** Placeholder type ("title", "ctrTitle", "subTitle", "body", …), if any. */
  placeholder?: string;
}

export interface SlideData {
  texts: SlideText[];
  pictures: Rect[];
  hasTable: boolean;
}

interface ParsedScreen {
  title: string[];
  items: Array<{ n: number; text: string }>;
  next?: string;
  footers: string[];
  hasInput: boolean;
}

const OPTION = /^(\d{1,2})[.)]\s*(\S.*)$/;
const FOOTER = /^(\*{1,2}|0{1,2}|#)(?:\s+|[.):-]\s*)([A-Za-z].*)$/;
const INPUT_LINE = /^(_{3,}|\.{5,}|-{5,})$/;
const DIAL_CODE = /^\*[\d*]+#$/;
const FAILURE = /^(failed|failure|sorry|invalid|insufficient|unable|error|oops)\b/i;
/** Options that back out rather than move the journey forward. */
const RETREAT = /^(cancel|no|back|exit|decline|reject|home|main menu)$/i;
const STOP_WORDS = new Set([
  "select", "enter", "your", "the", "and", "for", "you", "are", "please", "with", "from", "have", "has",
  "this", "that", "menu", "apply", "dear", "customer", "etb", "xxx",
]);

/** Splits a text box into trimmed lines, un-gluing "Merchant services1. Airtime". */
export function screenLines(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/\r?\n|\v/)) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    const glued = /^(.*?[^\d\s.])\s*(1[.)]\s+\S.*)$/.exec(line);
    if (glued && !OPTION.test(line)) {
      out.push(glued[1].trim(), glued[2]);
      continue;
    }
    out.push(line);
  }
  return out;
}

export function parseScreen(text: string): ParsedScreen {
  const s: ParsedScreen = { title: [], items: [], footers: [], hasInput: false };
  for (const line of screenLines(text)) {
    if (INPUT_LINE.test(line)) {
      s.hasInput = true;
      continue;
    }
    if (FOOTER.test(line)) {
      s.footers.push(line);
      continue;
    }
    const opt = OPTION.exec(line);
    if (opt) {
      const n = Number(opt[1]);
      if (n === 99) s.next = opt[2];
      else if (n === 0 && /^(back|home|exit)\b/i.test(opt[2])) s.footers.push(line);
      else s.items.push({ n, text: opt[2] });
      continue;
    }
    s.title.push(line);
  }
  return s;
}

/** Comparable word stems: lower case, no punctuation, no filler, 4-letter prefixes. */
function stems(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().split(/[^a-z0-9-]+/)) {
    if (w.length < 3 || STOP_WORDS.has(w)) continue;
    out.add(w.length > 4 ? w.slice(0, 4) : w);
  }
  return out;
}

/**
 * Index of the still-unlinked option that best names `text`, or -1 when none
 * shares a word with it. Linked options are skipped so a word two options
 * share ("loan") cannot keep pointing at the one already used.
 */
function matchOption(items: USSDLine[], text: string): number {
  const want = stems(text);
  let best = -1;
  let bestScore = 0;
  items.forEach((item, i) => {
    if (item.target) return;
    let score = 0;
    for (const s of stems(item.text)) if (want.has(s)) score++;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  return best;
}

/** Center distance, to tell the screen text on a phone from a caption overlapping it. */
function centerDistance(r: Rect, p: Rect): number {
  return Math.hypot(r.x + r.w / 2 - (p.x + p.w / 2), r.y + r.h / 2 - (p.y + p.h / 2));
}

/** The question an input screen asks, judged from its instruction line first. */
function inputFor(p: ParsedScreen): USSDInput {
  const ask = p.title[p.title.length - 1] ?? "";
  const all = p.title.join(" ");
  const rules: Array<[RegExp, string]> = [
    [/\bpin\b/i, "pin"],
    [/amount/i, "amount"],
    [/distributor/i, "distributor"],
    [/\btill\b|merchant/i, "merchant"],
    [/\bagent\b/i, "agent"],
    [/phone|mobile/i, "mobile-et"],
    [/account/i, "bank-account"],
    [/\botp\b|verification code/i, "otp"],
  ];
  for (const text of [ask, all]) {
    for (const [re, id] of rules) {
      const preset = re.test(text) ? presetById(id) : undefined;
      if (preset) return { ...preset.input, prompt: "", preset: preset.id };
    }
  }
  return { type: "text", prompt: "" };
}

function titleCase(s: string): string {
  return s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s;
}

/** Boxes in reading order: rows top to bottom, then left to right within a row. */
function readingOrder<T extends { rect: Rect }>(boxes: T[]): T[] {
  const byY = [...boxes].sort((a, b) => a.rect.y - b.rect.y);
  const rows: T[][] = [];
  for (const b of byY) {
    const row = rows[rows.length - 1];
    if (row && b.rect.y - row[0].rect.y < row[0].rect.h / 2) row.push(b);
    else rows.push([b]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.rect.x - b.rect.x));
}

function centerInside(r: Rect, p: Rect): boolean {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h;
}

function looksLikeScreen(p: ParsedScreen): boolean {
  return p.items.length > 0 || p.hasInput || p.footers.length > 0 || !!p.next;
}

/**
 * Screens on a slide with no phone pictures: any box with options, an answer
 * line or footer rows. A slide built as "title + numbered list" (title and body
 * placeholders) becomes one screen, the slide title as its screen title.
 */
function plainScreens(slide: SlideData): Array<SlideText & { rect: Rect }> {
  const isTitle = (t: SlideText) => t.placeholder === "title" || t.placeholder === "ctrTitle";
  const out: Array<SlideText & { rect: Rect }> = [];
  slide.texts.forEach((t, i) => {
    if (isTitle(t) || t.placeholder === "subTitle" || !looksLikeScreen(parseScreen(t.text))) return;
    // Layout placeholders carry no box of their own; keep their slide order instead.
    out.push({ ...t, rect: t.rect ?? { x: i, y: 0, w: 1, h: 1 } });
  });
  const title = slide.texts.find(isTitle);
  if (title && out.length === 1 && out[0].placeholder) {
    out[0] = { ...out[0], text: title.text + "\n" + out[0].text };
  }
  return out;
}

export function journeyFromSlides(slides: SlideData[]): USSDProject {
  const project = createDefaultProject();
  project.screens = [];
  const byKey = new Map<string, USScreen>();
  let section = "";
  let named = false;

  const screenFor = (text: string, parsed: ParsedScreen): USScreen => {
    const key = screenLines(text).join("\n").toLowerCase();
    const known = byKey.get(key);
    if (known) return known;
    const lines: USSDLine[] = [
      { type: "title", text: parsed.title.join("\n") },
      ...parsed.items.map((i) => ({ type: "item" as const, text: i.text })),
      ...(parsed.next ? [{ type: "next" as const, text: parsed.next }] : []),
      ...parsed.footers.map((f) => ({ type: "star" as const, text: f })),
    ];
    const screen: USScreen = {
      id: newId(),
      start: parsed.items[0]?.n ?? 1,
      lines,
      input: parsed.hasInput ? inputFor(parsed) : { type: "none", prompt: "" },
      actions: { cancel: "Cancel", send: "Send" },
    };
    byKey.set(key, screen);
    project.screens.push(screen);
    return screen;
  };

  for (const slide of slides) {
    // Overview slides (a table and commentary) describe the journey; they draw no screens.
    if (slide.hasTable && slide.pictures.length === 0) continue;
    const placed = slide.texts.filter(
      (t): t is SlideText & { rect: Rect } => t.rect !== null && !t.placeholder
    );
    // Each phone picture holds one screen: the text box nearest its middle.
    // Captions can overlap a phone's edge, so being inside is not enough.
    const onPhones =
      slide.pictures.length > 0
        ? [
            ...new Set(
              slide.pictures
                .map((p) =>
                  placed
                    .filter((t) => centerInside(t.rect, p))
                    .sort((a, b) => centerDistance(a.rect, p) - centerDistance(b.rect, p))[0]
                )
                .filter((t): t is SlideText & { rect: Rect } => !!t)
            ),
          ]
        : plainScreens(slide);

    if (onPhones.length === 0) {
      // A title slide: the first names the project, later ones name a section.
      const title = slide.texts.find((t) => t.placeholder === "title" || t.placeholder === "ctrTitle");
      const sub = slide.texts.find((t) => t.placeholder === "subTitle");
      const code = /\*[\d*]+#/.exec(sub?.text ?? title?.text ?? "");
      if (code) project.settings.ussdCode = code[0];
      if (!named && title) {
        project.title = titleCase(title.text.replace(/\s+/g, " ").trim());
        named = true;
      } else {
        section = (sub?.text ?? title?.text ?? "").replace(/\s+/g, " ").trim();
      }
      continue;
    }

    // Steps in reading order; the dial-code screen only supplies the USSD code.
    const steps: Array<{ screen: USScreen; rect: Rect }> = [];
    for (const box of readingOrder(onPhones)) {
      const flat = box.text.replace(/\s+/g, "");
      if (DIAL_CODE.test(flat)) {
        project.settings.ussdCode = flat;
        continue;
      }
      steps.push({ screen: screenFor(box.text, parseScreen(box.text)), rect: box.rect });
    }

    // Notes go to the screen they sit under (closest horizontally, above them).
    for (const note of placed.filter((t) => !onPhones.includes(t))) {
      const cx = note.rect.x + note.rect.w / 2;
      const above = steps.filter((s) => s.rect.y < note.rect.y);
      const host = above.sort(
        (a, b) => Math.abs(a.rect.x + a.rect.w / 2 - cx) - Math.abs(b.rect.x + b.rect.w / 2 - cx)
      )[0];
      const text = note.text.replace(/\s+/g, " ").trim();
      if (host && !(host.screen.description ?? "").includes(text)) {
        host.screen.description = host.screen.description ? host.screen.description + "\n" + text : text;
      }
    }

    // Each step leads to the next, unless the next is a failure outcome.
    for (let i = 0; i + 1 < steps.length; i++) {
      const a = steps[i].screen;
      const b = steps[i + 1].screen;
      if (a === b || FAILURE.test(b.lines[0]?.text ?? "")) continue;
      if (a.input.type !== "none") {
        a.onSubmit ??= b.id;
        continue;
      }
      const items = a.lines.filter((l) => l.type === "item");
      if (!items.length || items.some((l) => l.target === b.id)) continue;
      let idx = matchOption(items, b.lines[0]?.text ?? "");
      if (idx < 0) idx = matchOption(items, section);
      if (idx >= 0) {
        const fresh = items.every((l) => !l.target);
        items[idx].target = b.id;
        // A pick-list ("Select Tenor": 7-Day, 14-Day…) leads every choice to the same question.
        if (fresh && b.input.type !== "none" && /^(select|choose)\b/i.test(a.lines[0]?.text ?? "")) {
          for (const l of items) if (!RETREAT.test(l.text.trim())) l.target ??= b.id;
        }
      } else if (items.every((l) => !l.target)) {
        // A pick-list whose choices all lead on (distributors, say): link them all.
        for (const l of items) if (!RETREAT.test(l.text.trim())) l.target = b.id;
      }
    }
  }

  // Options that name a place the flow already has: Home, or a label linked elsewhere.
  const home = project.screens[0];
  const linkedByLabel = new Map<string, string>();
  for (const s of project.screens) {
    for (const l of s.lines) {
      if (l.type === "item" && l.target) linkedByLabel.set([...stems(l.text)].join(" "), l.target);
    }
  }
  for (const s of project.screens) {
    for (const l of s.lines) {
      if (l.type !== "item" || l.target) continue;
      if (/^(home|main menu)$/i.test(l.text.trim()) && home && home !== s) l.target = home.id;
      else {
        const t = linkedByLabel.get([...stems(l.text)].join(" "));
        if (t && t !== s.id) l.target = t;
      }
    }
  }

  // Check the journey only in the language it is written in: an English deck
  // measured against the 70-character Amharic limit would be all errors.
  const all = project.screens.flatMap((s) => s.lines.map((l) => l.text)).join(" ");
  const code = /[\u1200-\u137f]/.test(all) ? "am" : "en";
  const lang = project.settings.languages.find((l) => l.code === code);
  if (lang) {
    project.settings.languages = [lang];
    project.settings.activeLanguage = code;
  }

  // Take the deck's own Back / Home codes ("00 Back", "0 Main menu") as the
  // project's, so the footer buttons and the simulator match the journey.
  const footers = project.screens.flatMap((s) => s.lines.filter((l) => l.type === "star").map((l) => l.text));
  const nav = { ...project.settings.nav };
  for (const [key, words] of [
    ["back", /^(back|previous|prev)$/i],
    ["home", /^(home|main menu|menu)$/i],
  ] as const) {
    const counts = new Map<string, number>();
    for (const f of footers) {
      const m = FOOTER.exec(f.trim());
      if (m && words.test(m[2].trim())) counts.set(m[1] + "|" + m[2].trim(), (counts.get(m[1] + "|" + m[2].trim()) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((x, y) => y[1] - x[1])[0];
    if (top) {
      const [c, label] = top[0].split("|");
      nav[key] = { code: c, label };
    }
  }
  project.settings.nav = nav;

  return project;
}
