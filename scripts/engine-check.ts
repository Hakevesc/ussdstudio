/**
 * scripts/engine-check.ts
 * Executable validation of the Phase 1 core: pagination, project JSON
 * format, geometry and the Zustand store workflow.
 * Run with: npx tsx scripts/engine-check.ts
 */
import {
  ROW_OPTIONS,
  clampRows,
  cloneProject,
  createDefaultProject,
  createDefaultScreen,
  normalizeProject,
} from "../src/models/types";
import { paginateScreen, paginationContext, renderedPagesOf } from "../src/core/pagination";
import { INPUT_PRESETS, presetById } from "../src/core/input-presets";
import { journeyFromSlides, parseScreen, type SlideData } from "../src/import/pptx-journey";
import { TEMPLATES, projectFromTemplate } from "../src/templates";
import { slideAnswer } from "../src/core/slide-answer";
import { findFlows, flowProject, followLinks } from "../src/core/flows";
import { walkActions, walkFlow, walkSlides } from "../src/core/walkthrough";
import { renderedLineText, screenCapacity, titleLineCount, titleOf } from "../src/core/character-count";
import { displayLines, numberedItems } from "../src/core/ussd-engine";
import { optionNumberAt, optionRoutes } from "../src/core/flow-graph";
import { traverse } from "../src/core/navigation";
import { countChars } from "../src/core/character-counter";
import { healthFromIssues } from "../src/core/health";
import { expireSession, runSequence, startSimulation, stepSimulation, validateInput } from "../src/core/simulation";
import { runTestCase, runTestSuite } from "../src/core/test-engine";
import { validateProject } from "../src/core/validation";
import { buildDocument } from "../src/documentation/document-engine";
import { toYaml } from "../src/documentation/developer-spec";
import { testsCsv } from "../src/documentation/csv";
import { fullSpecHtml } from "../src/export/spec-html";
import { emptyKeypad, keyFromKeyboard, pressClear, pressKey } from "../src/core/keypad";
import { applyConnection, readConnection } from "../src/components/flow-connect";
import type { TestCase } from "../src/models/types";
import { cardHeight, exportPages, pageCountOf, rowHeight, screensPerPage } from "../src/core/geometry";
import { selectCurrentScreen, useProjectStore } from "../src/store/useProjectStore";

let failed = 0;
function pass(name: string): void {
  console.log("  ✓", name);
}
function check(cond: boolean, name: string): void {
  if (cond) pass(name);
  else {
    failed++;
    console.error("  ✗ FAIL:", name);
  }
}

console.log("— character-count —");
const s1 = createDefaultScreen(0);
check(s1.lines.length === 1 && titleOf(s1) === "", "default screen starts blank");
check(titleLineCount(s1) === 0, "blank title takes no rows");
check(screenCapacity(s1) === 10, "blank screen capacity = 10");

// New screens start blank, so checks that need a full menu build one.
const nineItemScreen = (start: number) => ({
  ...createDefaultScreen(start),
  lines: [
    { type: "title" as const, text: "Main Menu" },
    ...["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"].map(
      (text) => ({ type: "item" as const, text })
    ),
  ],
});

const longTitle = createDefaultScreen(1);
longTitle.lines = [
  {
    type: "title",
    text: "A menu title that is deliberately quite long to force a two-line title wrap on the phone display",
  },
  ...Array.from({ length: 12 }, (_, i) => ({ type: "item" as const, text: "Choice " + (i + 1) })),
];
check(titleLineCount(longTitle) === 3, "long title wraps to 3 lines");
const cap = screenCapacity(longTitle);
check(cap === 7, "capacity = 7 after 3 title lines");

console.log("— pagination (language-aware, derived) —");
const paginationProject = createDefaultProject();
const ctxEn = paginationContext(paginationProject, "en");
const ctxAm = paginationContext(paginationProject, "am");

const itemsOnPages = (ps: ReturnType<typeof paginateScreen>) =>
  ps.reduce((n, p) => n + p.screen.lines.filter((l) => l.type === "item").length, 0);

const fits = {
  ...createDefaultScreen(0),
  lines: [
    { type: "title" as const, text: "Short Menu" },
    ...["One", "Two", "Three"].map((text) => ({ type: "item" as const, text })),
  ],
};
let pages = paginateScreen(fits, ctxEn);
check(pages.length === 1, "screen within every limit → 1 page");
check(itemsOnPages(pages) === 3, "all items preserved when it fits");
// Nine options is over the 8-item capacity, so the engine is expected to split it.
check(
  paginateScreen(nineItemScreen(0), ctxEn).length === 2,
  "a 9-item screen splits at the 8-item capacity"
);

pages = paginateScreen(longTitle, ctxEn);
check(pages.length >= 2, "12 items with a 3-row title → multiple pages");
check(itemsOnPages(pages) === 12, "no items lost across pages (" + itemsOnPages(pages) + ")");
check(pages[1].screen.start > pages[0].screen.start, "numbering continues onto page 2");
check(
  pages[0].screen.lines.some((l) => l.type === "next"),
  "page 1 gets a generated Next row"
);
check(
  pages[1].screen.lines.some((l) => l.type === "star" && l.text === "* Back"),
  "page 2 gets a generated Back row"
);
check(
  pages.every((p) => p.chars <= ctxEn.lang.maxCharacters),
  "every page fits the language character limit (" + pages.map((p) => p.chars).join(",") + ")"
);
check(
  pages.every((p) => p.rows <= ctxEn.rowCapacity),
  "every page fits the device row capacity (" + pages.map((p) => p.rows).join(",") + ")"
);
check(
  pages[0].lineMap.filter((i) => i >= 0).every((i) => i < longTitle.lines.length),
  "lineMap points back into the authored screen"
);

// The whole point of §12: rendering must not touch the design.
const authoredBefore = JSON.stringify(longTitle);
paginateScreen(longTitle, ctxEn);
paginateScreen(longTitle, ctxAm);
check(JSON.stringify(longTitle) === authoredBefore, "pagination never mutates the authored screen");

const mid = numberedItems(longTitle);
check(mid.length === 12 && mid[0].number === 1, "items numbered from screen.start");

console.log("— one flow, two languages —");
const amHeavy = {
  ...createDefaultScreen(0),
  lines: [
    { type: "title" as const, text: "የኤም-ፔሳ አገልግሎቶች" },
    ...["ገንዘብ ላክ", "የአየር ሰዓት ግዛ", "የክፍያ አገልግሎት", "ቀሪ ሂሳብ አረጋግጥ", "የግብይት ታሪክ", "ማስተካከያዎች"].map(
      (text) => ({ type: "item" as const, text })
    ),
  ],
};
const amPages = paginateScreen(amHeavy, ctxAm);
const enPages = paginateScreen(amHeavy, ctxEn);
check(amPages.length > enPages.length, "UCS-2 paginates earlier than GSM-7 for the same screen");
check(
  amPages.every((p) => p.chars <= ctxAm.lang.maxCharacters),
  "Amharic pages respect the 70-char UCS-2 limit (" + amPages.map((p) => p.chars).join(",") + ")"
);
check(amPages.every((p) => p.encoding === "UCS-2"), "Amharic pages report UCS-2");

console.log("— editing a long screen (pages stay derived) —");
useProjectStore.getState().loadProject({ ...createDefaultProject(), screens: [nineItemScreen(0)] });
useProjectStore.getState().selectScreen(useProjectStore.getState().project.screens[0].id);
const authoredItems = () =>
  useProjectStore
    .getState()
    .project.screens.flatMap((sc) => sc.lines.filter((l) => l.type === "item").map((l) => l.text));
const pagesNow = () => renderedPagesOf(useProjectStore.getState().project);

useProjectStore.getState().addLines(
  ["A1", "A2", "A3", "A4", "A5"].map((t) => ({ type: "item" as const, text: t }))
);
check(
  useProjectStore.getState().project.screens.length === 1,
  "overflow does NOT add screens to the project (" +
    useProjectStore.getState().project.screens.length +
    ")"
);
check(pagesNow().length >= 2, "overflow shows up as extra rendered pages (" + pagesNow().length + ")");
check(authoredItems().length === 14, "all 14 items live on the one screen");

useProjectStore.getState().addLines(["B1", "B2", "B3"].map((t) => ({ type: "item" as const, text: t })));
check(useProjectStore.getState().project.screens.length === 1, "a second edit still adds no screens");
check(authoredItems().length === 17, "no items lost or duplicated (" + authoredItems().length + ")");
check(authoredItems().slice(-3).join(",") === "B1,B2,B3", "newly added items land at the end");
check(
  pagesNow().reduce((n, p) => n + p.screen.lines.filter((l) => l.type === "item").length, 0) === 17,
  "every item appears exactly once across the rendered pages"
);

useProjectStore.getState().applyTitle("A longer menu title that wraps onto two rows");
check(
  authoredItems().length === 17 && new Set(authoredItems()).size === 17,
  "re-titling keeps every item exactly once (" + authoredItems().length + ")"
);
let acc = 0;
let contiguous = true;
for (const page of pagesNow()) {
  if (page.screen.start !== acc) contiguous = false;
  acc += page.screen.lines.filter((l) => l.type === "item").length;
}
check(
  contiguous,
  "numbering is contiguous across rendered pages (" +
    pagesNow().map((p) => p.screen.start).join(",") +
    ")"
);

console.log("— paste/update keeps links —");
const relink = createDefaultProject();
const relinkMain = relink.screens[0];
relinkMain.lines = [
  { type: "title", text: "Main" },
  { type: "item", text: "Send Money", target: "screen-x" },
  { type: "item", text: "Airtime", target: "screen-y" },
];
relink.screens = [
  relinkMain,
  { ...createDefaultScreen(0), id: "screen-x", lines: [{ type: "title", text: "X" }] },
  { ...createDefaultScreen(0), id: "screen-y", lines: [{ type: "title", text: "Y" }] },
];
useProjectStore.getState().loadProject(relink);
useProjectStore.getState().selectScreen(useProjectStore.getState().project.screens[0].id);
useProjectStore.getState().replaceItems([
  { type: "item", text: "Airtime" },
  { type: "item", text: "Send Money" },
  { type: "item", text: "Pay Bill" },
]);
const relinked = useProjectStore.getState().project.screens[0].lines.filter((l) => l.type === "item");
check(relinked[0].target === "screen-y" && relinked[1].target === "screen-x", "replaceItems keeps links through a reorder");
check(relinked[2].target === undefined, "a brand-new option has no target");
useProjectStore.getState().loadProject(createDefaultProject()); // leave the store pristine

console.log("— JSON project format —");
const raw = {
  version: 1,
  type: "ussd-project",
  title: "M-PESA Send Money",
  screens: [
    {
      id: "x1",
      start: 1,
      lines: [
        { type: "title", text: "Welcome" },
        { type: "item", text: "Send" },
      ],
      input: "Enter amount:",
      actions: { cancel: "Exit", send: "OK" },
    },
  ],
  settings: { rowsPerSlide: 3, ratio: "4:3" },
};
const norm = normalizeProject(raw);
check(!!norm, "accepts version-1 ussd-project JSON");
check(norm?.settings.ratio === "4:3" && norm?.settings.rowsPerSlide === 3, "settings normalized");
check(norm?.screens[0].actions.cancel === "Exit", "actions preserved");
check(
  norm?.screens[0].input.type === "text" && norm?.screens[0].input.prompt === "Enter amount:",
  "v1 string input migrated to typed input"
);
const norm2 = normalizeProject(JSON.parse(JSON.stringify(norm)));
check(
  !!norm2 && JSON.stringify(cloneProject(norm2)) === JSON.stringify(cloneProject(norm)),
  "JSON round-trip is lossless"
);
check(
  normalizeProject({ version: 4, type: "ussd-project", title: "x", screens: [], settings: {} }) === null,
  "rejects future version"
);
check(
  normalizeProject({ version: 3, type: "ussd-project", title: "x", screens: [], settings: {} }) !== null,
  "accepts the current version"
);
check(
  normalizeProject({ version: 1, type: "other", title: "x", screens: [], settings: {} }) === null,
  "rejects wrong type"
);
check(
  normalizeProject({ version: 1, type: "ussd-project", title: "x", screens: [], settings: {} }) !== null,
  "empty screens get a default screen"
);

console.log("— geometry —");
check(screensPerPage({ rowsPerSlide: 1 }) === 4, "1 row × 4 cols = 4 screens per slide");
check(screensPerPage({ rowsPerSlide: 3 }) === 12, "3 rows × 4 cols = 12 screens per slide");
// One rendered card each, so the count under test is the slide grid's.
const base25 = Array.from({ length: 25 }, () => ({
  ...createDefaultScreen(0),
  lines: [
    { type: "title" as const, text: "Menu" },
    { type: "item" as const, text: "Only choice" },
  ],
}));
const big = {
  ...createDefaultProject(),
  screens: base25,
  settings: { ...createDefaultProject().settings, ratio: "4:3" as const, rowsPerSlide: 3 as const },
};
check(pageCountOf(big) === 3, "25 single-page screens → 3 slide pages at 3 rows");
const pgs = exportPages(big);
check(pgs.length === 3 && pgs[2].count === 1 && pgs[2].start === 24, "last page has the remainder");

// Rows per slide are ratio-bound: the short 16:9 slide tops out at 2 rows.
check(ROW_OPTIONS["16:9"].join() === "1,2", "16:9 offers 1 and 2 rows");
check(ROW_OPTIONS["4:3"].join() === "1,2,3", "4:3 offers 1, 2 and 3 rows");
check(clampRows(3, "16:9") === 2, "3 rows on 16:9 clamps to 2");
check(clampRows(3, "4:3") === 3, "3 rows stays on 4:3");
check(clampRows(1, "16:9") === 1, "1 row allowed on 16:9");
check(clampRows(0, "16:9") === 1, "below-range rows clamp up to 1");
check(clampRows(undefined, "4:3") === 3, "missing rows fall back to the tallest option");

// A 1-row slide borrows the 2-row card size rather than stretching to fill.
check(rowHeight(616, 1, 16) === 616, "1 row would otherwise take the whole height");
check(cardHeight(616, 1, 16) === cardHeight(616, 2, 16), "1 row uses the 2-row card size");
check(cardHeight(616, 2, 16) === 300, "2 rows split the height, minus the gap");
check(cardHeight(616, 3, 16) === 194, "3 rows shrink below the baseline to fit");
check(
  normalizeProject({
    version: 2,
    type: "ussd-project",
    title: "x",
    screens: [],
    settings: { rowsPerSlide: 3, ratio: "16:9" },
  })?.settings.rowsPerSlide === 2,
  "loading a 3-row 16:9 project clamps it to 2"
);

console.log("— flow linking & validation —");
const fp = createDefaultProject();
const m = fp.screens[0];
m.lines = [
  { type: "title", text: "Main Menu" },
  { type: "item", text: "Send Money" },
  { type: "item", text: "Airtime" },
];
const snd = {
  ...createDefaultScreen(0),
  id: "screen-send",
  lines: [{ type: "title", text: "Send Money" }],
  input: { type: "number" as const, prompt: "Enter amount:" },
  onSubmit: "screen-confirm",
};
const air = { ...createDefaultScreen(0), id: "screen-airtime", lines: [{ type: "title", text: "Airtime" }] };
const conf = { ...createDefaultScreen(0), id: "screen-confirm", lines: [{ type: "title", text: "Success" }] };
fp.screens = [m, snd, air, conf];
m.lines[1] = { ...m.lines[1], target: "screen-send" };
m.lines[2] = { ...m.lines[2], target: "screen-airtime" };

check(optionNumberAt(m, 1) === 0 && optionNumberAt(m, 2) === 1, "option numbers come from position");
check(optionRoutes(m).length === 2, "two numbered routes on main menu");
check(m.lines[1].target === "screen-send", "target references a screen id, never an index");
const fpIssues = validateProject(fp);
check(
  !fpIssues.some((i) => i.severity === "error"),
  "valid linked flow → no errors (" + fpIssues.map((i) => i.rule).join(", ") + ")"
);

const broken = createDefaultProject();
const bm = broken.screens[0];
bm.lines = [
  { type: "title", text: "Main" },
  { type: "item", text: "Go", target: "screen-missing" },
];
const orphan = { ...createDefaultScreen(0), id: "orphan", lines: [{ type: "title", text: "Orphan" }, { type: "item", text: "x" }] };
broken.screens = [bm, orphan];
const bCodes = validateProject(broken).map((i) => i.rule);
check(bCodes.includes("broken-target"), "broken target detected");
check(bCodes.includes("unreachable-screen"), "unreachable screen detected");
check(bCodes.includes("dead-end"), "dead-end detected");

console.log("— navigation traversal —");
const tr = traverse(fp, m.id, ["0", "123"]);
check(tr.visited.length === 3 && tr.currentId === "screen-confirm", "traverse follows 0 → send → confirm");
const tr2 = traverse(fp, m.id, ["7"]);
check(tr2.currentId === m.id, "unknown option keeps current screen");

console.log("— simulator —");
const sim0 = startSimulation(fp);
check(sim0.status === "active" && sim0.currentScreenId === m.id, "session starts active at entry");
const sim1 = stepSimulation(fp, sim0, { kind: "input", value: "0" });
check(sim1.currentScreenId === "screen-send", "pressed 0 → Send Money");
const sim2 = stepSimulation(fp, sim1, { kind: "input", value: "100" });
check(sim2.currentScreenId === "screen-confirm", "entered amount → Confirmation");
check(sim2.inputValues["screen-send"] === "100", "typed value captured in inputValues");
const simBad = stepSimulation(fp, sim0, { kind: "input", value: "9" });
check(simBad.currentScreenId === m.id && simBad.status === "active", "invalid option stays active");
const simBadAmt = stepSimulation(fp, sim1, { kind: "input", value: "abc" });
check(simBadAmt.currentScreenId === "screen-send" && !!simBadAmt.lastError, "invalid amount rejected");
const simBack = stepSimulation(fp, sim2, { kind: "back" });
check(simBack.currentScreenId === "screen-send", "* Back returns to previous screen");
const simHome = stepSimulation(fp, sim2, { kind: "home" });
check(simHome.currentScreenId === m.id, "** Home returns to the start");
const simExit = stepSimulation(fp, sim2, { kind: "exit" });
check(simExit.status === "cancelled" && simExit.currentScreenId === null, "0 Exit cancels the session");
const simTok = stepSimulation(fp, sim0, { kind: "input", value: "00" });
check(simTok.status === "cancelled", "'00' typed exit ends the session");
const simTimeout = expireSession(sim0);
check(simTimeout.status === "timeout", "expireSession → timeout");
const simSeq = runSequence(fp, ["0", "100"]);
check(simSeq.currentScreenId === "screen-confirm", "runSequence replays a script");
const term = createDefaultProject();
term.screens = [nineItemScreen(0)];
const simTerm = stepSimulation(term, startSimulation(term), { kind: "input", value: "0" });
check(simTerm.status === "success", "terminal option completes the session");

console.log("— simulator navigation rules —");
const navProj = JSON.parse(JSON.stringify(fp)) as typeof fp;
navProj.screens[1].navigation = { back: navProj.screens[2].id }; // send → back to Airtime
const navSim = stepSimulation(navProj, startSimulation(navProj), { kind: "input", value: "0" });
check(
  stepSimulation(navProj, navSim, { kind: "back" }).currentScreenId === navProj.screens[2].id,
  "configured '* Back' target wins over session history"
);
navProj.screens[2].navigation = { exit: false }; // Airtime: no options, no exit
const atAir = stepSimulation(navProj, startSimulation(navProj), { kind: "input", value: "1" });
const noExit = stepSimulation(navProj, atAir, { kind: "input", value: "00" });
check(
  noExit.status === "active" && !!noExit.lastError,
  "navigation.exit === false blocks the 00 token"
);
check(
  stepSimulation(fp, startSimulation(fp), { kind: "input", value: "00" }).status === "cancelled",
  "exit stays available by default"
);

console.log("— simulator input bounds —");
const boundProj = JSON.parse(JSON.stringify(fp)) as typeof fp;
boundProj.screens[1].input = { type: "amount", prompt: "Enter amount:", min: 50, max: 5000 };
const atAmount = stepSimulation(boundProj, startSimulation(boundProj), { kind: "input", value: "0" });
const tooSmall = stepSimulation(boundProj, atAmount, { kind: "input", value: "10" });
check(
  tooSmall.currentScreenId === "screen-send" && (tooSmall.lastError ?? "").includes("Minimum"),
  "amount below min rejected (" + tooSmall.lastError + ")"
);
const tooBig = stepSimulation(boundProj, atAmount, { kind: "input", value: "9000" });
check((tooBig.lastError ?? "").includes("Maximum"), "amount above max rejected");
check(
  stepSimulation(boundProj, atAmount, { kind: "input", value: "100" }).currentScreenId === "screen-confirm",
  "amount inside the bounds is accepted"
);
boundProj.screens[1].input = { type: "text", prompt: "Name:", maxLength: 4 };
check(
  !!stepSimulation(boundProj, atAmount, { kind: "input", value: "abcdef" }).lastError,
  "maxLength enforced"
);
boundProj.screens[1].input = { type: "text", prompt: "Nickname:", required: false };
check(
  stepSimulation(boundProj, atAmount, { kind: "input", value: "  " }).currentScreenId === "screen-confirm",
  "an optional input may be skipped"
);

console.log("— character counting —");
const gsm = countChars("1. Send Money");
check(gsm.encoding === "GSM-7" && gsm.chars === 13, "GSM-7 detection + count (" + gsm.chars + ")");
const euro = countChars("Pay €10");
check(euro.encoding === "GSM-7" && euro.chars === 8, "extended char € counts as 2 → 8");
const uni = countChars("ይህ የዩኤስኤስዲ ፍሰት ነው");
check(uni.encoding === "UCS-2", "non-GSM text detected as UCS-2");
check(
  ["Grüße", "Señor", "¿Qué?", "ΔΦΓΛΩΠΨΣΘΞ", "Ça va"].every((t) => countChars(t).encoding === "GSM-7"),
  "accented letters and the GSM-7 Greek capitals are not mistaken for Unicode"
);
check(
  countChars("δοκιμή").encoding === "UCS-2",
  "lowercase Greek really is Unicode (not in the GSM-7 table)"
);
check(countChars("a".repeat(160)).segments === 1, "160 GSM-7 chars still fit one message");
check(countChars("a".repeat(161)).segments === 2, "161 GSM-7 chars need two segments");
check(countChars("ሀ".repeat(70)).segments === 1, "70 Unicode chars fit one message");
check(countChars("😀").chars === 2, "astral characters cost two UCS-2 units");

console.log("— navigation & input rules —");
const qa = createDefaultProject();
const qaMain = { ...createDefaultScreen(0), id: "qa-main", lines: [
  { type: "title" as const, text: "Main" },
  { type: "item" as const, text: "Send Money", target: "qa-amount" },
] };
const qaAmount = {
  ...createDefaultScreen(0),
  id: "qa-amount",
  lines: [{ type: "title" as const, text: "Amount" }],
  input: { type: "amount" as const, prompt: "Enter amount:" },
  onSubmit: "qa-done",
};
const qaDone = { ...createDefaultScreen(0), id: "qa-done", lines: [{ type: "title" as const, text: "Done" }] };
qa.screens = [qaMain, qaAmount, qaDone];
const qaRules = () => validateProject(qa).map((i) => i.rule);

check(qaRules().includes("no-back"), "mid-flow screen with no way back is flagged");
qaAmount.lines.push({ type: "star" as const, text: "* Back" });
check(!qaRules().includes("no-back"), "adding a '* Back' line clears the warning");
qaAmount.lines.pop();
qaAmount.navigation = { back: "qa-main" };
check(!qaRules().includes("no-back"), "a configured Back target clears it too");
check(
  !validateProject(qa).some(
    (i) => i.rule === "no-back" && (i.screenId === "qa-main" || i.screenId === "qa-done")
  ),
  "entry and terminal screens are never flagged as trapped"
);

check(qaRules().includes("no-exit"), "flow with no visible Exit option is flagged");
qaMain.lines.push({ type: "item" as const, text: "Exit" });
check(!qaRules().includes("no-exit"), "a visible Exit option clears it");
qaMain.navigation = { exit: false };
qaAmount.navigation = { back: "qa-main", exit: false };
qaDone.navigation = { exit: false };
check(qaRules().includes("exit-blocked"), "blocking 0/00 everywhere is flagged separately");

check(
  qaRules().includes("input-bounds"),
  "an amount input with no min/max is reported (bounds unenforced)"
);
qaAmount.input = { type: "amount", prompt: "Enter amount:", min: 10, max: 5000 };
check(!qaRules().includes("input-bounds"), "setting bounds clears it");
check(
  !validateProject(qa).some((i) => i.rule === "input-unchecked"),
  "probes confirm the bounded amount rejects bad values"
);
qaDone.input = { type: "text", prompt: "Enter PIN:" };
check(
  validateProject(qa).some((i) => i.rule === "input-type-mismatch"),
  "a PIN prompt on a text screen is flagged"
);
qaDone.input = { type: "none", prompt: "" };

console.log("— health score —");
const healthValid = healthFromIssues(fpIssues);
check(healthValid.errors === 0 && healthValid.score >= 70, "healthy flow scores well (" + healthValid.score + ")");
const fakeE: Parameters<typeof healthFromIssues>[0][number] = {
  id: "E001",
  severity: "error",
  rule: "broken-target",
  message: "",
};
const fakeW: Parameters<typeof healthFromIssues>[0][number] = {
  id: "W001",
  severity: "warning",
  rule: "no-exit",
  message: "",
};
check(healthFromIssues([fakeE, fakeE]).score === 50, "two errors → 50");
check(healthFromIssues([fakeW]).score === 95, "one warning → 95");

console.log("— test engine —");
const tcPass: TestCase = { id: "tc1", name: "Send money", inputs: ["0", "100"], expectedScreen: "Success" };
const rPass = runTestCase(fp, tcPass);
check(rPass.passed === true, "positive test passes (" + rPass.finalScreenTitle + ")");
const tcNeg: TestCase = { id: "tc2", name: "Bad amount", inputs: ["0", "abc"], expectedError: "valid number" };
check(runTestCase(fp, tcNeg).passed === true, "negative test (invalid input) passes");
const tcFail: TestCase = { id: "tc3", name: "Wrong target", inputs: ["0", "100"], expectedScreen: "Airtime" };
check(runTestCase(fp, tcFail).passed === false, "wrong expectation fails");
const suite = runTestSuite(fp, [tcPass, tcNeg, tcFail]);
check(suite.total === 3 && suite.passed === 2 && suite.failed === 1, "suite 2/3 passed");

console.log("— new project —");
check(createDefaultProject().title === "", "new projects start untitled");

console.log("— handset display lines —");
{
  // Both simulator handsets paint from this, so numbering cannot drift.
  const d = createDefaultScreen(0);
  d.lines = [
    { type: "title", text: "Main Menu" },
    { type: "item", text: "Send Money" },
    { type: "item", text: "Airtime" },
    { type: "next", text: "Next" },
    { type: "star", text: "* Back" },
  ];
  d.start = 1;
  const dl = displayLines(d);
  check(dl[0].text === "Main Menu", "the title prints unnumbered");
  check(dl[1].text === "1. Send Money", "items number from screen.start (" + dl[1].text + ")");
  check(dl[2].text === "2. Airtime", "numbering increments per item");
  check(dl[3].text === "99. Next", "the next-page line always shows 99");
  check(dl[4].text === "* Back", "footer lines print verbatim");

  // A continuation page starts mid-sequence.
  d.start = 9;
  const cont2 = displayLines(d);
  check(cont2[1].text === "9. Send Money", "a continuation page keeps its offset (" + cont2[1].text + ")");
  check(
    displayLines(d).map((l) => l.type).join(",") === "title,item,item,next,star",
    "line types survive formatting"
  );
}

console.log("— feature-phone keypad —");
{
  // Numeric replies (menu picks, PINs, amounts) type digits straight through.
  let k = emptyKeypad();
  for (const d of ["0", "9", "1", "2"]) k = pressKey(k, d, "numeric");
  check(k.text === "0912", "numeric mode types digits literally (" + k.text + ")");
  k = pressKey(k, "2", "numeric", true);
  check(k.text === "09122", "a repeated digit repeats in numeric mode, never cycles");

  // Text replies use multi-tap: 2-2 walks a → b within the tap window.
  let t = emptyKeypad();
  t = pressKey(t, "2", "text");
  check(t.text === "a", "first tap on 2 gives 'a'");
  t = pressKey(t, "2", "text", true);
  check(t.text === "b", "a second tap in the window cycles to 'b'");
  t = pressKey(t, "2", "text", true);
  check(t.text === "c", "a third tap cycles to 'c'");
  t = pressKey(t, "2", "text", true);
  check(t.text === "2", "the digit ends the cycle");
  t = pressKey(t, "2", "text", true);
  check(t.text === "a", "the cycle wraps back to 'a'");

  // A pause commits the character instead of cycling it.
  let pause = emptyKeypad();
  pause = pressKey(pause, "2", "text");
  pause = pressKey(pause, "2", "text", false);
  check(pause.text === "aa", "a pause commits, so the next tap appends (" + pause.text + ")");

  // A different key always commits the previous one.
  let word = emptyKeypad();
  word = pressKey(word, "4", "text");
  word = pressKey(word, "4", "text", true);
  word = pressKey(word, "4", "text", true);
  word = pressKey(word, "6", "text", true);
  word = pressKey(word, "6", "text", true);
  word = pressKey(word, "6", "text", true);
  check(word.text === "io", "switching keys commits the last letter (" + word.text + ")");

  // * and # are never letters, in either mode.
  let star = pressKey(emptyKeypad(), "*", "text");
  star = pressKey(star, "#", "text", true);
  check(star.text === "*#", "* and # type literally in text mode");

  // 0 is the space key on a handset.
  const space = pressKey(pressKey(emptyKeypad(), "6", "text"), "0", "text", true);
  check(space.text === "m ", "0 types a space in text mode (" + JSON.stringify(space.text) + ")");

  // Clear deletes one character and ends any pending cycle.
  let c = pressKey(emptyKeypad(), "2", "text");
  c = pressClear(c);
  check(c.text === "" && c.pendingKey === null, "clear deletes the character and ends the cycle");
  c = pressClear(c);
  check(c.text === "", "clearing an empty reply is harmless");

  // Clearing mid-cycle must not let the next tap resume it.
  let resume = pressKey(emptyKeypad(), "2", "text");
  resume = pressClear(resume);
  resume = pressKey(resume, "2", "text", true);
  check(resume.text === "a", "a cleared cycle restarts at 'a' (" + resume.text + ")");

  // The desktop keyboard maps onto the same handset keys.
  check(keyFromKeyboard("7") === "7", "keyboard digits map to keypad keys");
  check(keyFromKeyboard("#") === "#", "keyboard # maps to the # key");
  check(keyFromKeyboard("Shift") === null, "modifier keys are ignored");
  check(keyFromKeyboard("a") === null, "letters are not keypad keys");
}

console.log("— flow canvas connections —");
{
  const fc = createDefaultProject();
  const a = { ...createDefaultScreen(0), id: "fc-a", lines: [
    { type: "title" as const, text: "Main" },
    { type: "item" as const, text: "Send" },
    { type: "item" as const, text: "Airtime" },
  ] };
  const b = { ...createDefaultScreen(0), id: "fc-b", lines: [{ type: "title" as const, text: "Send" }],
    input: { type: "amount" as const, prompt: "Amount:" } };
  const c = { ...createDefaultScreen(0), id: "fc-c", lines: [{ type: "title" as const, text: "Done" }] };
  fc.screens = [a, b, c];
  useProjectStore.getState().loadProject(fc);

  const actions = {
    setLineTarget: (screenId: string, index: number, target: string | undefined) =>
      useProjectStore.getState().setLineTarget(screenId, index, target),
    setOnSubmit: (screenId: string, target: string | undefined) =>
      useProjectStore.getState().setOnSubmit(screenId, target),
  };
  const screens = () => useProjectStore.getState().project.screens;

  check(
    readConnection({ source: "fc-a", sourceHandle: "opt:1", target: "fc-b" })?.kind === "option",
    "an option handle reads as an option link"
  );
  check(
    readConnection({ source: "fc-b", sourceHandle: "submit", target: "fc-c" })?.kind === "submit",
    "the submit handle reads as a Send link"
  );
  check(readConnection({ source: "fc-a", sourceHandle: "bogus", target: "fc-b" }) === null, "unknown handles are ignored");
  check(readConnection({ source: "fc-a", sourceHandle: "opt:1", target: "fc-a" }) === null, "self-links are refused");
  check(readConnection({ source: "fc-a", sourceHandle: null, target: "fc-b" }) === null, "a connection without a handle is ignored");

  // Dragging option 1 of the menu onto the Send Money screen.
  check(applyConnection({ source: "fc-a", sourceHandle: "opt:1", target: "fc-b" }, actions), "connect applies");
  check(screens()[0].lines[1].target === "fc-b", "the dragged option now targets that screen");
  // Dragging the Send handle of the input screen onto the confirmation.
  applyConnection({ source: "fc-b", sourceHandle: "submit", target: "fc-c" }, actions);
  check(screens()[1].onSubmit === "fc-c", "the Send handle sets onSubmit");
  // Re-routing the same option to a different screen.
  applyConnection({ source: "fc-a", sourceHandle: "opt:1", target: "fc-c" }, actions);
  check(screens()[0].lines[1].target === "fc-c", "re-dragging re-routes the option");
  // Deleting a link on the canvas clears the target.
  applyConnection({ source: "fc-a", sourceHandle: "opt:1", target: undefined }, actions);
  check(screens()[0].lines[1].target === undefined, "deleting the link clears the target");
  applyConnection({ source: "fc-b", sourceHandle: "submit", target: undefined }, actions);
  check(screens()[1].onSubmit === undefined, "deleting the Send link clears onSubmit");

  const undoable = useProjectStore.getState().undoStack.length;
  useProjectStore.getState().undo();
  check(
    undoable > 0 && useProjectStore.getState().project.screens[1].onSubmit === "fc-c",
    "canvas edits are undoable like any other change"
  );

  // Hand the store back clean — later sections assume a pristine one.
  useProjectStore.getState().loadProject(createDefaultProject());
}

console.log("— documentation engine —");
const docProject = JSON.parse(JSON.stringify(fp)) as typeof fp;
docProject.title = "M-PESA Send Money";
docProject.settings.specVersion = "1.4";
docProject.screens[1].input = { type: "amount", prompt: "Enter amount:", min: 10, max: 50000 };
docProject.testCases = [
  { id: "t1", name: "Successful Send Money", inputs: ["0", "500"], expectedScreen: "Success" },
  { id: "t2", name: "Invalid amount", inputs: ["0", "abc"], expectedError: "valid amount" },
];
const built = buildDocument(docProject, new Date("2026-08-17T00:00:00Z"));

check(built.overview.service === "M-PESA Send Money", "overview names the service");
check(built.overview.version === "1.4", "spec version is stamped on the document");
check(built.overview.generated.includes("2026"), "generation date is stamped");
check(built.overview.flowDepth === 2, "flow depth measured from the entry screen (" + built.overview.flowDepth + ")");
check(built.overview.status === "Needs Review", "status derives from validation (" + built.overview.status + ")");

const mainDoc = built.screens[0];
check(mainDoc.docId === "USSD-001", "entry screen is USSD-001");
check(built.ids.byUuid.get("screen-send") === "USSD-002", "flow order drives the ids");
check(mainDoc.uuid === docProject.screens[0].id, "documentation keeps the permanent uuid");
check(mainDoc.kind === "menu", "menu screen classified");
check(
  mainDoc.transitions.some((t) => t.input === "0" && t.destination.startsWith("USSD-002")),
  "transition table routes option 0 to USSD-002"
);
check(
  mainDoc.transitions.some((t) => t.input === "*" && /Back|previous/i.test(t.condition + t.destination)),
  "transition table documents * Back"
);

const amountDoc = built.screens.find((s) => s.uuid === "screen-send")!;
check(amountDoc.kind === "input" && amountDoc.input?.name === "amount", "field name derived from the prompt");
check(
  amountDoc.input?.validation.join(" ").includes("Minimum: 10"),
  "input spec documents the configured bounds"
);
check(amountDoc.previous.some((p) => p.startsWith("USSD-001")), "previous screens are resolved");

check(built.flow.tree.includes("USSD-002"), "flow tree is generated");
check(built.flow.svg.startsWith("<svg") && built.flow.svg.includes("</svg>"), "flow SVG is generated");
check(built.flow.links.length >= 2, "flow links extracted (" + built.flow.links.length + ")");

check(built.tests.total === 2 && built.tests.passed === 2, "test docs run live (" + built.tests.passed + "/2)");
check(built.tests.tests[0].docId === "TEST-001", "test ids allocated");
check(built.tests.tests[0].coverage.includes("USSD-002"), "coverage records the screens a test touches");
check(built.tests.requirements.length === 2, "requirements matrix built from the entry menu");
check(
  built.tests.requirements[0].status === "covered",
  "a requirement with a passing test is marked covered"
);
check(built.tests.coveragePercent > 0, "screen coverage computed (" + built.tests.coveragePercent + "%)");

check(built.spec.screens[0].id === "USSD-001" && built.spec.entryScreen === "USSD-001", "developer JSON uses display ids");
check(
  built.spec.screens[0].options[0].target === "USSD-002",
  "developer JSON targets are display ids, not uuids"
);
check(
  built.spec.screens[1].input?.onSubmit === built.ids.byUuid.get("screen-confirm"),
  "input screens document their submit target (" + built.spec.screens[1].input?.onSubmit + ")"
);
check(built.yaml.includes("service:") && built.yaml.includes("USSD-001"), "YAML specification emitted");
check(!built.yaml.includes("[object Object]"), "YAML serialises nested structures");
check(built.api.includes("POST /ussd/session"), "API contract generated");
check(built.api.includes("`amount`"), "API contract documents fields");

const roundTrip = toYaml({ a: 1, b: ["x", "y"], c: { d: true, e: "yes" } });
check(roundTrip.includes("- x") && roundTrip.includes('e: "yes"'), "YAML quotes ambiguous scalars");

const html = fullSpecHtml(built);
check(html.startsWith("<!doctype html>") && html.includes("USSD-002"), "HTML specification renders");
check(html.includes("Requirements matrix") && html.includes("Transitions"), "HTML covers every section");
const csv = testsCsv(built);
check(csv.split("\r\n").length === 3, "test CSV has a header plus one row per test");

console.log("— store workflow —");
const st0 = useProjectStore.getState();
check(st0.saveState === "saved", "initial saveState = saved");
useProjectStore.getState().addScreen();
let st = useProjectStore.getState();
check(st.project.screens.length === 2 && st.undoStack.length === 1, "addScreen snapshot + grows list");

useProjectStore.getState().applyTitle("Hello Menu");
let scr = selectCurrentScreen(useProjectStore.getState());
check(!!scr && titleOf(scr) === "Hello Menu", "title updated on current screen");

useProjectStore.getState().undo();
scr = selectCurrentScreen(useProjectStore.getState());
check(!!scr && titleOf(scr) === "", "undo restores previous title");
useProjectStore.getState().redo();
scr = selectCurrentScreen(useProjectStore.getState());
check(!!scr && titleOf(scr) === "Hello Menu", "redo reapplies title");

const firstId = useProjectStore.getState().project.screens[0].id;
useProjectStore.getState().selectScreen(firstId);
useProjectStore.getState().addLines(
  Array.from({ length: 40 }, (_, i) => ({ type: "item" as const, text: "Overflow " + i }))
);
st = useProjectStore.getState();
check(
  st.project.screens.length === 2,
  "overflow leaves the project's screen count alone (" + st.project.screens.length + ")"
);
check(
  renderedPagesOf(st.project).length > 2,
  "overflow shows as extra rendered pages (" + renderedPagesOf(st.project).length + ")"
);

const lenBefore = useProjectStore.getState().project.screens.length;
useProjectStore.getState().deleteCurrentScreen();
check(
  useProjectStore.getState().project.screens.length === lenBefore - 1,
  "delete removes current screen"
);

useProjectStore.getState().loadProject({ ...createDefaultProject(), screens: [createDefaultScreen(0)] });
const oneLen = useProjectStore.getState().project.screens.length;
useProjectStore.getState().deleteCurrentScreen();
check(
  useProjectStore.getState().project.screens.length === oneLen,
  "delete guarded when only 1 screen"
);
check(useProjectStore.getState().saveState === "saved", "loadProject marks saved");

useProjectStore.getState().markSaving();
check(useProjectStore.getState().saveState === "saving", "markSaving → saving");
useProjectStore.getState().markSaved();
check(useProjectStore.getState().saveState === "saved", "markSaved → saved");

console.log("— store linking —");
useProjectStore.getState().loadProject(fp);
useProjectStore.getState().selectScreen(m.id);
useProjectStore.getState().setInputType(m.id, "amount");
let scrLink = selectCurrentScreen(useProjectStore.getState());
check(!!scrLink && scrLink.input.type === "amount", "input type updated via store");

useProjectStore.getState().createScreenFromOption(m.id, 1);
let stLink = useProjectStore.getState();
check(stLink.project.screens.length === fp.screens.length + 1, "createScreenFromOption adds a screen");
check(stLink.project.screens[0].lines[1].target === stLink.currentScreenId, "option now targets the new screen");

useProjectStore.getState().setLineTarget(m.id, 2, undefined);
stLink = useProjectStore.getState();
check(stLink.project.screens[0].lines[2].target === undefined, "clearing a target removes it");

useProjectStore.getState().setNavigation(m.id, { exit: true });
stLink = useProjectStore.getState();
check(stLink.project.screens[0].navigation?.exit === true, "navigation exit flag set");

console.log("— store test cases —");
useProjectStore.getState().loadProject({ ...createDefaultProject(), screens: [createDefaultScreen(0)] });
useProjectStore.getState().addTestCase({ name: "T1", inputs: ["1"], expectedScreen: "X" });
let stT = useProjectStore.getState();
check(stT.project.testCases?.length === 1, "test case added to project");
const tcId = stT.project.testCases![0].id;
useProjectStore.getState().updateTestCase(tcId, { name: "T2" });
stT = useProjectStore.getState();
check(stT.project.testCases?.[0].name === "T2", "test case updated");
useProjectStore.getState().deleteTestCase(tcId);
stT = useProjectStore.getState();
check((stT.project.testCases?.length ?? 0) === 0, "test case deleted");

console.log("— open-ended questions —");
{
  // An input screen with nothing linked after Send ends the flow instead of stalling.
  const p = createDefaultProject();
  p.screens = [
    {
      ...createDefaultScreen(0),
      id: "dist",
      lines: [{ type: "title" as const, text: "Enter distributor number" }],
      input: { type: "number" as const, prompt: "", minLength: 4, maxLength: 10 },
    },
  ];
  const done = runSequence(p, ["123456"]);
  check(done.status === "success", "an input screen with no next screen ends the session");
  check(done.inputValues.dist === "123456", "the final entry is still recorded");
  const short = runSequence(p, ["12"]);
  check(short.status === "active" && !!short.lastError, "a too-short entry is rejected, not ended");

  // A custom error message replaces the built-in wording.
  p.screens[0].input.errorMessage = "Distributor numbers have 4–10 digits.";
  check(
    runSequence(p, ["12"]).lastError === "Distributor numbers have 4–10 digits.",
    "the screen's own error message is shown"
  );

  // Confirm PIN must repeat the PIN typed on the earlier screen.
  const pin = createDefaultProject();
  pin.screens = [
    { ...createDefaultScreen(0), id: "pin1", onSubmit: "pin2",
      lines: [{ type: "title" as const, text: "New PIN" }],
      input: { type: "pin" as const, prompt: "", minLength: 4, maxLength: 4 } },
    { ...createDefaultScreen(0), id: "pin2",
      lines: [{ type: "title" as const, text: "Confirm PIN" }],
      input: { type: "pin" as const, prompt: "", minLength: 4, maxLength: 4, matchScreen: "pin1" } },
  ];
  check(runSequence(pin, ["1234", "1234"]).status === "success", "a matching confirmation is accepted");
  const mismatch = runSequence(pin, ["1234", "4321"]);
  check(mismatch.status === "active" && mismatch.currentScreenId === "pin2", "a different confirmation is rejected");

  // Every preset accepts its valid examples and turns away its invalid ones.
  for (const pr of INPUT_PRESETS) {
    const scr = { ...createDefaultScreen(0), input: { ...pr.input, prompt: pr.prompt } };
    check(pr.samples.valid.length > 0 && pr.samples.invalid.length > 0, `preset ${pr.id} has examples of both kinds`);
    for (const v of pr.samples.valid) check(validateInput(scr, v).ok, `preset ${pr.id} accepts “${v}”`);
    for (const v of pr.samples.invalid) check(!validateInput(scr, v).ok, `preset ${pr.id} rejects “${v}”`);
  }

  // Test data: a lookup-only list, and a sad path to an error screen.
  const till = createDefaultProject();
  till.screens = [
    { ...createDefaultScreen(0), id: "till", onSubmit: "ok", onInvalid: "bad",
      lines: [{ type: "title" as const, text: "Enter till number" }],
      input: { type: "number" as const, prompt: "", validValues: ["10023"], onlyValid: true } },
    { ...createDefaultScreen(0), id: "ok", lines: [{ type: "title" as const, text: "Pay to: ABC Distributor" }] },
    { ...createDefaultScreen(0), id: "bad", lines: [{ type: "title" as const, text: "Invalid till number" }] },
  ];
  check(runSequence(till, ["10023"]).currentScreenId === "ok", "a listed entry takes the happy path");
  const sad = runSequence(till, ["99999"]);
  check(sad.currentScreenId === "bad" && sad.status === "active", "an unlisted entry takes the sad path");
  check(
    validateProject(till).every((f) => !((f.rule === "unreachable-screen" || f.rule === "multiple-start") && f.screenId === "bad")),
    "the error screen counts as reachable"
  );

  // Navigation codes come from the project settings, not fixed "*", "**", "99".
  {
    const st = useProjectStore.getState();
    st.loadProject(projectFromTemplate("send-money"));
    const sid = useProjectStore.getState().project.screens[1].id;
    useProjectStore.getState().selectScreen(sid);
    useProjectStore.getState().addLines([{ type: "star", text: "* Back" }]);
    useProjectStore.getState().setNavCode("back", { code: "00" });
    useProjectStore.getState().setNavCode("next", { code: "98", label: "More" });
    const p = useProjectStore.getState().project;
    check(p.settings.nav.back.code === "00", "the Back code can be changed");
    check(
      p.screens[1].lines.some((l) => l.type === "star" && l.text === "00 Back"),
      "Back rows already on screens follow the new code"
    );
    check(renderedLineText({ type: "next", text: "More" }, 0) === "98. More", "the Next page row uses its code");
    check(optionRoutes({ ...p.screens[0], lines: [...p.screens[0].lines, { type: "next", text: "More" }] }).some((r) => r.number === 98), "the Next page code is its option number");
    const s1 = runSequence(p, ["1", "00"]);
    check(s1.currentScreenId === p.screens[0].id && s1.status === "active", "the custom Back code goes back instead of exiting");
    useProjectStore.getState().setNavCode("back", { code: "*" });
    useProjectStore.getState().setNavCode("next", { code: "99", label: "Next" });
    check(useProjectStore.getState().project.screens[1].lines.some((l) => l.text === "* Back"), "rows follow the code back again");
  }

  // Video walk-through: the slides' path, and a session taken in Run.
  {
    const sm = projectFromTemplate("send-money")!;
    const auto = walkSlides(sm);
    check(auto.map((w) => w.reply).join("|") === "*127#|1|0911223344|250|••••|", "the video dials, answers every screen and ends on the last one");
    check(auto[1].action === "Choose Send Money" && auto[1].line === 1, "a menu step names and marks the chosen option");
    const hidden = { ...sm, settings: { ...sm.settings, showAnswers: false } };
    check(walkSlides(hidden).length === auto.length, "hidden slide answers do not stop the video");
    const run = walkActions(sm, [{ kind: "input", value: "1" }, { kind: "input", value: "12" }, { kind: "back" }]);
    check(run.length === 5 && !!run[2].error && run[3].action === "Go back" && run[4].screen?.id === "sm-menu", "a run keeps its rejected entries and steps back");
    const quit = walkActions(sm, [{ kind: "input", value: "1" }, { kind: "input", value: "00" }]);
    check(quit.length === 3 && quit[2].action === "End the session", "leaving the session is named as such");
    const long = createDefaultProject("Long");
    long.screens = [
      { ...createDefaultScreen(1), id: "m", lines: [{ type: "title", text: "Pick" }, ...Array.from({ length: 15 }, (_, i) => ({ type: "item" as const, text: "Bank " + (i + 1), target: i === 14 ? "end" : undefined }))] },
      { ...createDefaultScreen(1), id: "end", lines: [{ type: "title", text: "Done" }] },
    ];
    const paged = walkSlides(long);
    check(paged[1].reply === "99" && paged[paged.length - 2].reply === "15" && paged[paged.length - 1].screen?.id === "end", "the video turns pages to reach an option further on");
    long.screens[1] = { ...long.screens[1], lines: [{ type: "title", text: "Again" }, { type: "item", text: "Loop", target: "m" }], slideAnswer: "1" };
    check(walkSlides(long).length < 12, "a flow that loops still ends");
  }

  // Slide answers: the option leading to the next step, the first valid entry.
  {
    const sm = projectFromTemplate("send-money");
    const [menu, phone, , pin] = sm.screens;
    const a1 = slideAnswer(sm, menu);
    check(a1?.text === "1" && a1.lineIndex !== null, "a menu slide picks the option leading to the next step");
    check(slideAnswer(sm, phone)?.text === "0911223344", "a question slide shows its first valid example");
    check(slideAnswer(sm, pin)?.text === "••••", "a PIN slide is masked");
    const own = { ...menu, slideAnswer: "3" };
    check(slideAnswer(sm, own)?.text === "3", "an option chosen by hand is kept");
    check(slideAnswer(sm, { ...menu, hideAnswer: true }) === null, "a slide can show no answer");
    check(
      slideAnswer({ ...sm, settings: { ...sm.settings, showAnswers: false } }, menu) === null,
      "answers can be turned off for the whole project"
    );
  }

  // Applying a preset sets the rules but keeps a prompt the designer already wrote.
  useProjectStore.getState().loadProject({ ...createDefaultProject(), screens: [createDefaultScreen(0)] });
  const sid = useProjectStore.getState().project.screens[0].id;
  useProjectStore.getState().setInput(sid, "Enter dealer code");
  useProjectStore.getState().applyInputPreset(sid, "distributor");
  const applied = useProjectStore.getState().project.screens[0].input;
  check(
    applied.type === "number" && applied.maxLength === 10 && applied.preset === "distributor",
    "applying a preset sets its input rules"
  );
  check(applied.prompt === "Enter dealer code", "applying a preset keeps an existing prompt");
  check(presetById("nope") === undefined, "unknown preset ids are ignored");

  // Send can grow the flow: a new screen is created and linked.
  useProjectStore.getState().createScreenFromSubmit(sid);
  const grown = useProjectStore.getState().project.screens;
  check(grown.length === 2 && grown[0].onSubmit === grown[1].id, "Create next screen links Send to a new screen");
}

console.log("— PowerPoint journey import —");
{
  const parsed = parseScreen("Merchant services1. Airtime\n2. Loans\n99. More\n00 Back");
  check(parsed.title.join() === "Merchant services", "a title glued to the first option is split off");
  check(parsed.items.length === 2 && parsed.next === "More", "numbered options and the 99 row are read");
  check(parsed.footers.join() === "00 Back", "00 Back is kept as a footer row");
  check(parseScreen("Enter till number\n_____\n00 Back").hasInput, "an underscore line marks an answer");

  // Phones are pictures; each has its screen text on top and maybe a caption underneath.
  const phone = (x: number, y = 0) => ({ x, y, w: 100, h: 200 });
  const box = (text: string, x: number, y = 40) => ({ text, rect: { x: x + 20, y, w: 60, h: 100 } });
  const note = (text: string, x: number) => ({ text, rect: { x: x + 10, y: 185, w: 80, h: 10 } });
  const deck: SlideData[] = [
    { texts: [
        { text: "PAY BILLS", rect: null, placeholder: "ctrTitle" },
        { text: "USSD journey | *888#", rect: null, placeholder: "subTitle" },
      ], pictures: [], hasTable: false },
    { texts: [
        { text: "WATER BILL", rect: null, placeholder: "ctrTitle" },
      ], pictures: [], hasTable: false },
    { texts: [
        box("*888#", 0),
        box("Main menu\n1. Airtime\n2. Pay Bill", 120),
        box("Select biller\n1. Electricity\n2. Water\n00 Back", 240),
        box("Enter customer account number\n_____", 360),
        note("Account shown on the bill", 360),
        box("Pay ETB xxx\nEnter PIN\n_____", 480),
        box("Failed, please try again.\n00 Back", 600),
      ], pictures: [0, 120, 240, 360, 480, 600].map((x) => phone(x)), hasTable: false },
  ];
  const j = journeyFromSlides(deck);
  const by = (t: string) => j.screens.find((s) => titleOf(s).startsWith(t))!;
  check(j.title === "Pay Bills" && j.settings.ussdCode === "*888#", "deck title and USSD code are read");
  check(j.screens.length === 5, "five screens: the dial code and the caption are not screens (" + j.screens.length + ")");
  check(by("Main menu").lines[2].target === by("Select biller").id, "an option links to the step it names");
  check(by("Select biller").lines[2].target === by("Enter customer").id, "the section name picks the option (Water)");
  check(by("Enter customer").input.preset === "bank-account" && by("Enter customer").onSubmit === by("Pay ETB").id,
    "an answer screen gets a question type and a Send link");
  check(by("Enter customer").description === "Account shown on the bill", "captions become screen notes");
  check(by("Pay ETB").input.type === "pin" && !by("Pay ETB").onSubmit, "a failure outcome is not linked as the next step");

  // A plain deck: one slide per screen, slide title plus a numbered list.
  const plain = journeyFromSlides([
    { texts: [
        { text: "Loans", rect: null, placeholder: "title" },
        { text: "1. Borrow\n2. Repay", rect: null, placeholder: "body" },
      ], pictures: [], hasTable: false },
  ]);
  check(plain.screens.length === 1 && titleOf(plain.screens[0]) === "Loans", "title + numbered list slides become screens");

  for (const t of TEMPLATES) {
    const p = projectFromTemplate(t.id)!;
    check(p.screens.length > 0 && validateProject(p).every((f) => f.severity !== "error"),
      "template " + t.id + " loads without errors");
  }
}

{
  console.log("\nNamed flows");
  const mtl = projectFromTemplate("merchant-term-loan")!;
  const flows = mtl.flows ?? [];
  const before = JSON.stringify(mtl.screens);
  check(flows.length === 15, "Merchant Term Loan comes with its 15 flows");
  for (const f of flows) {
    const steps = walkFlow(mtl, f);
    const end = f.steps[f.steps.length - 1].screen;
    check(
      steps.length === f.steps.length + 1 && steps[steps.length - 1].screen?.id === end && !steps.some((s) => s.error),
      `flow "${f.name}" plays from dialling to its own last screen`
    );
  }
  const covered = new Set(flows.flatMap((f) => f.steps.map((s) => s.screen)));
  check(mtl.screens.every((s) => covered.has(s.id)), "together the Merchant flows show every screen");
  check(JSON.stringify(mtl.screens) === before, "a flow leaves the project's own links alone");

  const repay = flows.find((f) => f.name === "Repay Loan")!;
  const run = walkActions(flowProject(mtl, repay), [{ kind: "input", value: "4" }, { kind: "input", value: "3" }]);
  check(run[run.length - 1].screen?.id === "mtl-21", "running a flow follows it where the links do not lead");

  const names = findFlows(mtl).map((f) => f.name).join();
  check(names === "Loans,Stock Finance,Working Capital,Repay Loan,Deactivate", "flows are found in a project without any");
  check(findFlows(projectFromTemplate("send-money")!)[0]?.steps.length === 5, "a single-path project has one flow");
  check(followLinks(mtl, "mtl-06", "4").map((s) => s.screen).join() === "mtl-06,mtl-28,mtl-29", "a new flow follows the links");

  const copy = normalizeProject(JSON.parse(JSON.stringify(mtl)))!;
  check(JSON.stringify(copy.flows) === JSON.stringify(flows), "flows survive saving, sharing and loading");
  check(normalizeProject({ ...mtl, flows: "x" })?.flows === undefined, "bad flow data is ignored");
  const cut = { ...mtl, screens: mtl.screens.filter((s) => s.id !== "mtl-24") };
  const short = walkFlow(cut, repay);
  check(short[short.length - 1].screen?.id === "mtl-25", "a flow skips a deleted screen");

  const st = useProjectStore.getState();
  st.loadProject({ ...mtl, flows: undefined });
  st.addFlows([repay]);
  check(useProjectStore.getState().activeFlowId === repay.id, "a new flow is shown at once");
  st.updateFlow(repay.id, { name: "Pay back" });
  check(useProjectStore.getState().project.flows?.[0].name === "Pay back", "a flow can be renamed");
  st.deleteFlow(repay.id);
  st.undo();
  check(useProjectStore.getState().project.flows?.length === 1, "undo brings a deleted flow back");
}

console.log("");
if (failed) {
  console.error(failed + " check(s) FAILED");
  process.exit(1);
}
console.log("All engine checks passed ✔");