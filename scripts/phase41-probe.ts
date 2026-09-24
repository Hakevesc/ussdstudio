/**
 * scripts/phase41-probe.ts
 * Conformance probe for Phase 4.1 — the USSD limits & pagination engine.
 * Read-only: builds projects in memory, never touches saved data.
 * Run with: npx tsx scripts/phase41-probe.ts
 */
import { paginateScreen, paginationContext, rowsForText } from "../src/core/pagination";
import { countChars } from "../src/core/character-counter";
import {
  createDefaultProject,
  newId,
  normalizeProject,
  type USScreen,
  type USSDProject,
} from "../src/models/types";

function screen(title: string, items: string[]): USScreen {
  return {
    id: newId(),
    start: 1,
    actions: { cancel: "Cancel", send: "Send" },
    input: { type: "none", prompt: "" },
    lines: [
      { type: "title", text: title },
      ...items.map((text) => ({ type: "item" as const, text })),
    ],
  };
}

function project(over: Partial<USSDProject["settings"]> = {}): USSDProject {
  const p = createDefaultProject("probe");
  p.settings = { ...p.settings, ...over };
  return p;
}

let fail = 0;
const check = (label: string, pass: boolean, detail: string) => {
  if (!pass) fail++;
  console.log(`${pass ? "  PASS" : "! FAIL"}  ${label}\n         ${detail}`);
};

const en = paginationContext(project(), "en");
const am = paginationContext(project(), "am");

console.log("\n=== §1 — menu capacity (8 items) ===");
const twelve = Array.from({ length: 12 }, (_, i) => `Item ${i + 1}`);
const pagesEn = paginateScreen(screen("Main Menu", twelve), en);
const perPage = pagesEn.map((p) => p.screen.lines.filter((l) => l.type === "item").length);
check(
  "no page exceeds the 8-item capacity",
  perPage.every((n) => n <= 8),
  `pages = ${pagesEn.length}, items per page = [${perPage.join(", ")}]`
);

console.log("\n=== §3 + §9 — character limit enforced AFTER pagination ===");
const longItems = Array.from({ length: 9 }, (_, i) => `Option number ${i + 1} with a fairly long label`);
const pagesLong = paginateScreen(screen("Services Menu", longItems), en);
const gsmChars = pagesLong.map((p) => p.chars);
check(
  `every page fits the ${en.lang.maxCharacters}-char GSM-7 limit`,
  gsmChars.every((c) => c <= en.lang.maxCharacters),
  `pages = ${pagesLong.length}, chars = [${gsmChars.join(", ")}]`
);

console.log("\n=== §10 — Amharic paginates earlier than English, same flow ===");
const amharic = [
  "ገንዘብ ላክ",
  "የአየር ሰዓት ግዛ",
  "የክፍያ አገልግሎት",
  "ቀሪ ሂሳብ አረጋግጥ",
  "የግብይት ታሪክ",
  "ማስተካከያዎች",
  "እርዳታ",
  "ሌሎች አገልግሎቶች",
];
const amScreen = screen("የኤም-ፔሳ አገልግሎቶች", amharic);
const pagesAm = paginateScreen(amScreen, am);
const amChars = pagesAm.map((p) => p.chars);
check(
  `every Amharic page fits the ${am.lang.maxCharacters}-char UCS-2 limit`,
  amChars.every((c) => c <= am.lang.maxCharacters),
  `pages = ${pagesAm.length}, chars = [${amChars.join(", ")}], encoding = ${pagesAm[0].encoding}`
);
const sameFlowEn = paginateScreen(amScreen, en);
check(
  "the identical screen yields more pages in Amharic than in English",
  pagesAm.length > sameFlowEn.length,
  `Amharic = ${pagesAm.length} pages, English = ${sameFlowEn.length} page(s) — one flow, two renderings`
);

console.log("\n=== §11 — pagination is language-parameterised ===");
check(
  "paginateScreen takes a language context",
  paginateScreen.length > 1,
  `paginateScreen() arity = ${paginateScreen.length}`
);

console.log("\n=== §7 — Next / Back added automatically ===");
check(
  "page 1 of a split screen ends with a generated Next row",
  pagesEn[0].screen.lines.some((l) => l.type === "next"),
  `page 1 types = [${pagesEn[0].screen.lines.map((l) => l.type).join(", ")}]`
);
check(
  "page 2 carries a generated Back row",
  Boolean(pagesEn[1]?.screen.lines.some((l) => l.type === "star")),
  `page 2 types = [${(pagesEn[1]?.screen.lines ?? []).map((l) => l.type).join(", ")}]`
);
check(
  "the last page has no Next row",
  !pagesEn[pagesEn.length - 1].screen.lines.some((l) => l.type === "next"),
  `last page types = [${pagesEn[pagesEn.length - 1].screen.lines.map((l) => l.type).join(", ")}]`
);

console.log("\n=== §8 — numbering continues, and can be switched to restart ===");
check(
  "numbering continues across pages by default",
  (pagesEn[1]?.screen.start ?? 0) > pagesEn[0].screen.start,
  `page starts = [${pagesEn.map((p) => p.screen.start).join(", ")}]`
);
const restart = paginationContext(
  project({ pagination: { auto: true, autoNext: true, autoBack: true, autoHome: false, numbering: "restart" } }),
  "en"
);
const restarted = paginateScreen(screen("Main Menu", twelve), restart);
check(
  "restart mode numbers every page from the screen's start",
  restarted.every((p) => p.screen.start === 1),
  `page starts = [${restarted.map((p) => p.screen.start).join(", ")}]`
);

console.log("\n=== §12 — pages are derived, never stored ===");
const authored = screen("Main Menu", twelve);
const before = JSON.stringify(authored);
paginateScreen(authored, en);
check(
  "paginating does not mutate the authored screen",
  JSON.stringify(authored) === before,
  `authored screen still holds ${authored.lines.filter((l) => l.type === "item").length} items in one screen`
);
const v2 = {
  type: "ussd-project",
  version: 2,
  id: "p",
  title: "legacy",
  screens: [
    { id: "a", start: 1, lines: [{ type: "title", text: "Main" }, { type: "item", text: "One" }, { type: "item", text: "Two" }] },
    { id: "b", start: 3, isContinuation: true, lines: [{ type: "title", text: "Main" }, { type: "item", text: "Three" }, { type: "star", text: "* Back" }] },
    { id: "c", start: 1, lines: [{ type: "title", text: "Other" }, { type: "item", text: "Go", target: "b" }] },
  ],
  settings: { screenCharLimit: 182 },
};
const migrated = normalizeProject(v2);
check(
  "a v2 file's stored pages are folded back into their screen",
  migrated !== null && migrated.screens.length === 2 &&
    migrated.screens[0].lines.filter((l) => l.type === "item").length === 3,
  migrated
    ? `screens = ${migrated.screens.length}, screen A items = ${migrated.screens[0].lines
        .filter((l) => l.type === "item")
        .map((l) => l.text)
        .join("/")}`
    : "normalizeProject returned null"
);
check(
  "a link that pointed at a stored page is retargeted to its screen",
  migrated?.screens[1].lines.find((l) => l.text === "Go")?.target === "a",
  `target = ${migrated?.screens[1].lines.find((l) => l.text === "Go")?.target}`
);

console.log("\n=== §5 — countCharacters(text, encoding) ===");
check(
  "the counter honours an explicit encoding",
  countChars.length > 1 && countChars("abc", "UCS-2").encoding === "UCS-2",
  `arity = ${countChars.length}; countChars("abc","UCS-2") = ${JSON.stringify(countChars("abc", "UCS-2"))}`
);
check(
  'the encoding label is "UCS-2" as the spec names it',
  countChars(amharic[0]).encoding === "UCS-2",
  `detected = ${countChars(amharic[0]).encoding}`
);

console.log("\n=== §19 — wrapping is measured, not a fixed title estimate ===");
check(
  "wrapping is computed per line over the real text",
  rowsForText("a".repeat(70), 34) === 3 && rowsForText("short", 34) === 1,
  `rowsForText('a'x70, 34) = ${rowsForText("a".repeat(70), 34)}, rowsForText('short',34) = ${rowsForText("short", 34)}`
);
check(
  "a long title costs rows, reducing the items that fit",
  paginateScreen(screen("A very long menu title that will certainly wrap across several device rows indeed", twelve), en)[0]
    .screen.lines.filter((l) => l.type === "item").length <
    paginateScreen(screen("Menu", twelve), en)[0].screen.lines.filter((l) => l.type === "item").length,
  `long title → ${paginateScreen(screen("A very long menu title that will certainly wrap across several device rows indeed", twelve), en)[0].screen.lines.filter((l) => l.type === "item").length} items, short title → ${paginateScreen(screen("Menu", twelve), en)[0].screen.lines.filter((l) => l.type === "item").length} items`
);

console.log("\n=== §2 — navigation rows consume capacity ===");
const rowsOk = pagesEn.every((p) => p.rows <= en.rowCapacity);
check(
  "no page exceeds the device row capacity once nav rows are counted",
  rowsOk,
  `rows per page = [${pagesEn.map((p) => p.rows).join(", ")}] (capacity ${en.rowCapacity})`
);

console.log(`\n${fail === 0 ? "All checks passed." : `${fail} check(s) failed.`}\n`);
process.exit(fail === 0 ? 0 : 1);
