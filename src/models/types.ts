/**
 * models/types.ts
 * The core, React-independent data model for USSD Studio.
 *
 * Version history:
 *  - v1: Phase 1 foundation (screens with `input: string`).
 *  - v2: Phase 2 — screen linking. Adds `target` on lines, typed inputs
 *        (`input: USSDInput`), `onSubmit`, structured `navigation` and an
 *        `isContinuation` marker. v1 files are migrated automatically.
 *  - v3: Phase 4.1 — the USSD limits engine. Adds per-language configuration
 *        (encoding + character limit), a menu capacity, pagination options and
 *        `minLength`/`pattern` on inputs. The old single `screenCharLimit`
 *        migrates onto the default English language. Pagination pages are no
 *        longer stored: v2 files carrying `isContinuation` screens have them
 *        merged back into the screen they came from on load.
 */

export const PROJECT_FORMAT_VERSION = 3 as const;
export const SUPPORTED_PROJECT_VERSIONS = [1, 2, 3] as const;
export const PROJECT_TYPE = "ussd-project" as const;

export type Ratio = "16:9" | "4:3";
export type LineType = "title" | "item" | "star" | "next";
export type GridRows = 1 | 2 | 3;

/**
 * Row counts a slide ratio can hold. A 16:9 slide is short, so a third row of
 * phone cards would squeeze every screen below a legible size; the taller 4:3
 * slide has the height for it.
 */
export const ROW_OPTIONS: Record<Ratio, GridRows[]> = {
  "16:9": [1, 2],
  "4:3": [1, 2, 3],
};

/** Nearest row count the given ratio allows (3 rows on 16:9 becomes 2). */
export function clampRows(rows: unknown, ratio: Ratio): GridRows {
  const allowed = ROW_OPTIONS[ratio];
  const n = typeof rows === "number" && Number.isFinite(rows) ? Math.round(rows) : NaN;
  if (allowed.includes(n as GridRows)) return n as GridRows;
  if (!Number.isFinite(n)) return allowed[allowed.length - 1];
  return n < allowed[0] ? allowed[0] : allowed[allowed.length - 1];
}

/**
 * How a language's characters are billed by the gateway. GSM-7 packs a septet
 * per character (with an extension table that costs two); UCS-2 bills every
 * UTF-16 unit, which is why Amharic runs out of room far sooner.
 */
export type USSDEncoding = "GSM-7" | "UCS-2";

/**
 * One language a flow is rendered in. The limits are deliberately per-project
 * rather than global constants: the real ceiling depends on the operator and
 * on whether the payload is a single response or a concatenated one, so the
 * project owner sets it (see Phase 4.1 §4).
 */
export interface USSDLanguageConfig {
  code: string;
  label: string;
  encoding: USSDEncoding;
  maxCharacters: number;
  /** Optional per-language override of the project-wide menu capacity. */
  maxMenuItems?: number;
}

/** Whether page 2 keeps counting or starts from the first number again. */
export type NumberingMode = "continue" | "restart";

export interface PaginationOptions {
  /** Master switch. When off, a long screen is reported but never split. */
  auto: boolean;
  autoNext: boolean;
  autoBack: boolean;
  autoHome: boolean;
  numbering: NumberingMode;
}

export const DEFAULT_MAX_MENU_ITEMS = 8;
export const DEFAULT_MAX_CHOICE_LENGTH = 50;

export const DEFAULT_LANGUAGES: USSDLanguageConfig[] = [
  { code: "en", label: "English", encoding: "GSM-7", maxCharacters: 182 },
  { code: "am", label: "Amharic", encoding: "UCS-2", maxCharacters: 70 },
];

export const DEFAULT_PAGINATION: PaginationOptions = {
  auto: true,
  autoNext: true,
  autoBack: true,
  autoHome: false,
  numbering: "continue",
};

export type InputType = "none" | "text" | "number" | "phone" | "amount" | "pin";

/**
 * One menu line. Only `item`/`next` lines may carry a `target` (the id of
 * the screen the user is routed to). Target always references a screen id,
 * never an array index.
 */
export interface USSDLine {
  type: LineType;
  text: string;
  target?: string;
}

export interface ScreenActions {
  cancel: string;
  send: string;
}

export interface USSDInput {
  type: InputType;
  /** The prompt shown on the response line, e.g. "Enter amount:". */
  prompt: string;
  required?: boolean;
  /** Numeric bounds (number/amount screens). */
  min?: number;
  max?: number;
  /** Character-count bounds accepted (see Phase 4.1 §13). */
  minLength?: number;
  maxLength?: number;
  /**
   * Regular-expression source the entry must match, e.g. "^09\d{8}$" for an
   * Ethiopian mobile number. Stored as a string so it survives JSON.
   */
  pattern?: string;
  /** Message shown when an entry is rejected; replaces the type's default. */
  errorMessage?: string;
  /** Id of an earlier input screen whose entry this one must repeat (confirm PIN). */
  matchScreen?: string;
  /** Id of the question preset this input was set up from (see core/input-presets). */
  preset?: string;
  /**
   * Test data for the simulator: entries that should get through (a known
   * till, a registered number) and ones that should not, offered as one-tap
   * happy- and sad-path answers.
   */
  validValues?: string[];
  invalidValues?: string[];
  /** Accept only `validValues`, like a lookup against real records. */
  onlyValid?: boolean;
}

/** Structured USSD navigation (Phase 2, #7). Optional screen-level targets. */
export interface USSDNavigation {
  back?: string; // "* Back" target — overrides session history in the simulator
  home?: string; // "** Home" target
  /** Whether 0/00 end the session here. Undefined means yes (the default). */
  exit?: boolean;
}

/**
 * One phone screen. `start` is the number the first item line is numbered
 * from (continuation screens created by pagination use higher numbers).
 * `lines` holds the screen content: a title line, item lines and footer/nav
 * lines. `input` describes the response/input line.
 */
export interface USScreen {
  id: string;
  start: number;
  lines: USSDLine[];
  input: USSDInput;
  actions: ScreenActions;
  /** Screen to jump to when the user presses Send on an input screen. */
  onSubmit?: string;
  /** Screen to show when an input screen's entry is rejected (the sad path). */
  onInvalid?: string;
  navigation?: USSDNavigation;
  /** True when this screen was auto-created by pagination overflow. */
  isContinuation?: boolean;
  /** Optional step description text for flow documentation. */
  description?: string;
  /**
   * The answer the slides show on this screen: an option number for a menu,
   * the typed entry for a question. Unset picks one (see core/slide-answer).
   */
  slideAnswer?: string;
  /** Show no answer on this screen's slide. */
  hideAnswer?: boolean;
}

/** One footer navigation key: what the caller types and what the row says. */
export interface NavCode {
  code: string;
  label: string;
}

/** The footer navigation a flow uses (see core/nav-codes). */
export interface NavCodes {
  back: NavCode;
  home: NavCode;
  next: NavCode;
}

export const DEFAULT_NAV: NavCodes = {
  back: { code: "*", label: "Back" },
  home: { code: "**", label: "Home" },
  next: { code: "99", label: "Next" },
};

function normalizeNav(raw: unknown): NavCodes {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof NavCodes, Partial<NavCode>>>;
  const one = (k: keyof NavCodes): NavCode => {
    const v = r[k] ?? {};
    const code = typeof v.code === "string" && v.code.trim() ? v.code.trim() : DEFAULT_NAV[k].code;
    const label = typeof v.label === "string" ? v.label.trim() : DEFAULT_NAV[k].label;
    return { code, label };
  };
  return { back: one("back"), home: one("home"), next: one("next") };
}

export interface ProjectSettings {
  rowsPerSlide: GridRows;
  ratio: Ratio;
  /** Access code shown by the classic phone, e.g. "*805#". */
  ussdCode?: string;
  /**
   * Legacy single character limit (v2). Kept so old files round-trip; the
   * engine reads `languages` instead. Mirrors the active language's limit.
   */
  screenCharLimit?: number;
  /** Specification version stamped on generated documentation, e.g. "1.2". */
  specVersion?: string;
  /** Maximum content items on one page, before navigation rows. */
  maxMenuItems: number;
  /** Longest text allowed for one pasted list choice. */
  maxChoiceLength: number;
  /** Show each screen's chosen option and typed answer on the slides. */
  showAnswers: boolean;
  /** Codes and names of the Back, Home and Next page footer rows. */
  nav: NavCodes;
  /** Every language this flow is rendered in. Never empty. */
  languages: USSDLanguageConfig[];
  /** Code of the language the editor is currently showing. */
  activeLanguage: string;
  pagination: PaginationOptions;
}

/** Automated QA test case (Phase 4). */
export interface TestCase {
  id: string;
  name: string;
  inputs: string[];
  /** Expected final screen title (case-insensitive match). */
  expectedScreen?: string;
  /** Substring that must appear in the final error (negative tests). */
  expectedError?: string;
}

/** One screen of a flow, and the answer given on it. */
export interface FlowStep {
  /** Id of the screen. */
  screen: string;
  /** Option number on a menu, or the entry typed on a question. */
  answer?: string;
}

/** A named process through the project's screens (see core/flows). */
export interface ProjectFlow {
  id: string;
  name: string;
  steps: FlowStep[];
}

export interface USSDProject {
  id: string;
  version: typeof PROJECT_FORMAT_VERSION;
  type: typeof PROJECT_TYPE;
  title: string;
  screens: USScreen[];
  settings: ProjectSettings;
  /** Automated test cases (Phase 4 QA). */
  testCases?: TestCase[];
  /** The separate processes this menu offers. */
  flows?: ProjectFlow[];
  /** Local metadata (used for sorting the saved-project list). */
  updatedAt?: string;
}
/** Generate a unique screen/project id. */
export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function createDefaultScreen(start: number): USScreen {
  return {
    id: newId(),
    start,
    actions: { cancel: "Cancel", send: "Send" },
    input: { type: "none", prompt: "" },
    // Blank on purpose: new screens and projects start empty, not with demo content.
    lines: [{ type: "title", text: "" }],
  };
}

export function createDefaultProject(title = ""): USSDProject {
  return {
    id: newId(),
    version: PROJECT_FORMAT_VERSION,
    type: PROJECT_TYPE,
    title,
    screens: [createDefaultScreen(0)],
    settings: {
      rowsPerSlide: 2,
      ratio: "16:9",
      ussdCode: "*777#",
      screenCharLimit: 182,
      specVersion: "1.0",
      maxMenuItems: DEFAULT_MAX_MENU_ITEMS,
      maxChoiceLength: DEFAULT_MAX_CHOICE_LENGTH,
      showAnswers: true,
      nav: { back: { ...DEFAULT_NAV.back }, home: { ...DEFAULT_NAV.home }, next: { ...DEFAULT_NAV.next } },
      languages: DEFAULT_LANGUAGES.map((l) => ({ ...l })),
      activeLanguage: "en",
      pagination: { ...DEFAULT_PAGINATION },
    },
    updatedAt: new Date().toISOString(),
  };
}

export function cloneProject(p: USSDProject): USSDProject {
  return JSON.parse(JSON.stringify(p)) as USSDProject;
}

function normalizeSettings(raw: unknown): ProjectSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<ProjectSettings>;
  const ratio: Ratio = s.ratio === "4:3" ? "4:3" : "16:9";
  const rows = clampRows(s.rowsPerSlide, ratio);
  const limit = typeof s.screenCharLimit === "number" && Number.isFinite(s.screenCharLimit) && s.screenCharLimit > 0
    ? Math.round(s.screenCharLimit)
    : 182;
  const ussdCode = typeof s.ussdCode === "string" && s.ussdCode && s.ussdCode !== "*805#" ? s.ussdCode : "*777#";

  const posInt = (v: unknown, fallback: number): number =>
    typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : fallback;

  // v2 files have no `languages`. Their single screenCharLimit describes the
  // language they were authored in, so it seeds English and the Amharic
  // default comes along for the ride.
  const rawLangs = Array.isArray(s.languages) ? s.languages : [];
  let languages: USSDLanguageConfig[] = rawLangs
    .map((raw): USSDLanguageConfig | null => {
      const l = (raw && typeof raw === "object" ? raw : {}) as Partial<USSDLanguageConfig>;
      const code = typeof l.code === "string" && l.code.trim() ? l.code.trim() : "";
      if (!code) return null;
      return {
        code,
        label: typeof l.label === "string" && l.label.trim() ? l.label.trim() : code.toUpperCase(),
        encoding: l.encoding === "UCS-2" ? "UCS-2" : "GSM-7",
        maxCharacters: posInt(l.maxCharacters, 182),
        maxMenuItems:
          l.maxMenuItems === undefined ? undefined : posInt(l.maxMenuItems, DEFAULT_MAX_MENU_ITEMS),
      };
    })
    .filter((l): l is USSDLanguageConfig => l !== null);

  if (languages.length === 0) {
    languages = DEFAULT_LANGUAGES.map((l) =>
      l.code === "en" ? { ...l, maxCharacters: limit } : { ...l }
    );
  }
  // Duplicate codes would make language lookup ambiguous.
  const seen = new Set<string>();
  languages = languages.filter((l) => (seen.has(l.code) ? false : (seen.add(l.code), true)));

  const activeLanguage =
    typeof s.activeLanguage === "string" && languages.some((l) => l.code === s.activeLanguage)
      ? s.activeLanguage
      : languages[0].code;

  const rawPag = (s.pagination && typeof s.pagination === "object" ? s.pagination : {}) as Partial<PaginationOptions>;
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const pagination: PaginationOptions = {
    auto: bool(rawPag.auto, DEFAULT_PAGINATION.auto),
    autoNext: bool(rawPag.autoNext, DEFAULT_PAGINATION.autoNext),
    autoBack: bool(rawPag.autoBack, DEFAULT_PAGINATION.autoBack),
    autoHome: bool(rawPag.autoHome, DEFAULT_PAGINATION.autoHome),
    numbering: rawPag.numbering === "restart" ? "restart" : "continue",
  };

  const active = languages.find((l) => l.code === activeLanguage) ?? languages[0];
  return {
    rowsPerSlide: rows,
    ratio,
    ussdCode,
    // Kept in step with the active language so v2 readers still see a sane value.
    screenCharLimit: active.maxCharacters,
    specVersion: typeof s.specVersion === "string" && s.specVersion ? s.specVersion : "1.0",
    maxMenuItems: posInt(s.maxMenuItems, DEFAULT_MAX_MENU_ITEMS),
    maxChoiceLength: posInt(s.maxChoiceLength, DEFAULT_MAX_CHOICE_LENGTH),
    showAnswers: s.showAnswers !== false,
    nav: normalizeNav(s.nav),
    languages,
    activeLanguage,
    pagination,
  };
}

/** The language the editor is showing. Never throws — falls back to the first. */
export function activeLanguageOf(settings: ProjectSettings): USSDLanguageConfig {
  // Defensive: a settings blob that reached us without going through
  // normalizeSettings must not be able to take the whole editor down.
  const langs = Array.isArray(settings.languages) ? settings.languages : [];
  return (
    langs.find((l) => l.code === settings.activeLanguage) ??
    langs[0] ?? { ...DEFAULT_LANGUAGES[0] }
  );
}

/** Menu capacity that applies to a language (its override, else the project's). */
export function menuCapacityOf(settings: ProjectSettings, lang: USSDLanguageConfig): number {
  return lang.maxMenuItems ?? settings.maxMenuItems ?? DEFAULT_MAX_MENU_ITEMS;
}

/** v1 stored `input` as a plain string; v2 uses USSDInput. */
function normalizeInput(raw: unknown): USSDInput {
  if (!raw || typeof raw !== "object") {
    const s = typeof raw === "string" ? raw : "";
    return s ? { type: "text", prompt: s } : { type: "none", prompt: "" };
  }
  const i = raw as Partial<USSDInput>;
  const type: InputType =
    i.type === "none" || i.type === "number" || i.type === "phone" || i.type === "amount" || i.type === "pin"
      ? i.type
      : "text";
  const finite = (n: unknown): number | undefined =>
    typeof n === "number" && Number.isFinite(n) ? n : undefined;
  const list = (v: unknown): string[] | undefined => {
    const list = Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : [];
    return list.length ? list : undefined;
  };
  return {
    type,
    prompt: typeof i.prompt === "string" ? i.prompt : "",
    required: typeof i.required === "boolean" ? i.required : undefined,
    min: finite(i.min),
    max: finite(i.max),
    minLength: finite(i.minLength),
    maxLength: finite(i.maxLength),
    pattern: typeof i.pattern === "string" && i.pattern ? i.pattern : undefined,
    errorMessage: typeof i.errorMessage === "string" && i.errorMessage ? i.errorMessage : undefined,
    matchScreen: typeof i.matchScreen === "string" && i.matchScreen ? i.matchScreen : undefined,
    preset: typeof i.preset === "string" && i.preset ? i.preset : undefined,
    validValues: list(i.validValues),
    invalidValues: list(i.invalidValues),
    onlyValid: i.onlyValid === true ? true : undefined,
  };
}

function normalizeScreen(raw: unknown): USScreen {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<USScreen> & {
    input?: unknown;
    lines?: Array<{ type: LineType; text: unknown; target?: unknown }>;
  };
  const lines: USSDLine[] = Array.isArray(s.lines)
    ? s.lines.map((l): USSDLine => {
        const target =
          (l.type === "item" || l.type === "next") && typeof l.target === "string" && l.target
            ? { target: l.target }
            : {};
        return { type: l.type, text: typeof l.text === "string" ? l.text : "", ...target };
      })
    : [];
  const actions = (s.actions && typeof s.actions === "object" ? s.actions : {}) as Partial<ScreenActions>;
  const nav = (s.navigation && typeof s.navigation === "object" ? s.navigation : undefined) as Partial<USSDNavigation> | undefined;

  return {
    id: typeof s.id === "string" && s.id ? s.id : newId(),
    start: typeof s.start === "number" ? s.start : 0,
    lines,
    input: normalizeInput(s.input),
    actions: {
      cancel: typeof actions.cancel === "string" && actions.cancel ? actions.cancel : "Cancel",
      send: typeof actions.send === "string" && actions.send ? actions.send : "Send",
    },
    onSubmit: typeof s.onSubmit === "string" && s.onSubmit ? s.onSubmit : undefined,
    onInvalid: typeof s.onInvalid === "string" && s.onInvalid ? s.onInvalid : undefined,
    slideAnswer: typeof s.slideAnswer === "string" && s.slideAnswer.trim() ? s.slideAnswer.trim() : undefined,
    hideAnswer: s.hideAnswer === true ? true : undefined,
    navigation:
      nav &&
      (typeof nav.back === "string" || typeof nav.home === "string" || typeof nav.exit === "boolean")
        ? { back: nav.back, home: nav.home, exit: nav.exit }
        : undefined,
    isContinuation: s.isContinuation === true ? true : undefined,
  };
}

/**
 * v2 stored the pages pagination produced as real screens flagged
 * `isContinuation`. v3 derives them instead (Phase 4.1 §12), so on load each
 * run of stored pages is folded back into the screen it overflowed from:
 * its item lines return to the end of that screen's list and the generated
 * '* Back' row is dropped, because the engine re-adds it.
 *
 * Any link that pointed *at* a stored page now has nowhere to land, so it is
 * retargeted to the screen that absorbed it — otherwise the flow would come
 * back with broken targets.
 */
function mergeStoredContinuations(screens: USScreen[]): USScreen[] {
  if (!screens.some((s) => s.isContinuation)) {
    return screens.map((s) => ({ ...s, isContinuation: undefined }));
  }

  const out: USScreen[] = [];
  /** Stored page id → the id of the screen that absorbed it. */
  const absorbed = new Map<string, string>();

  for (const screen of screens) {
    const base = out.length ? out[out.length - 1] : undefined;
    if (screen.isContinuation && base) {
      absorbed.set(screen.id, base.id);
      const items = screen.lines.filter((l) => l.type === "item");
      const footers = base.lines.filter((l) => l.type === "star" || l.type === "next");
      const head = base.lines.filter((l) => l.type !== "star" && l.type !== "next");
      base.lines = [...head, ...items.map((l) => ({ ...l })), ...footers];
      continue;
    }
    out.push({ ...screen, lines: screen.lines.map((l) => ({ ...l })), isContinuation: undefined });
  }

  if (absorbed.size) {
    for (const s of out) {
      s.lines = s.lines.map((l) =>
        l.target && absorbed.has(l.target) ? { ...l, target: absorbed.get(l.target)! } : l
      );
      if (s.onSubmit && absorbed.has(s.onSubmit)) s.onSubmit = absorbed.get(s.onSubmit);
      if (s.navigation) {
        const nav = { ...s.navigation };
        if (nav.back && absorbed.has(nav.back)) nav.back = absorbed.get(nav.back);
        if (nav.home && absorbed.has(nav.home)) nav.home = absorbed.get(nav.home);
        s.navigation = nav;
      }
    }
  }
  return out;
}

function normalizeFlows(raw: unknown): ProjectFlow[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const flows = raw.map((f): ProjectFlow => {
    const flow = (f && typeof f === "object" ? f : {}) as Partial<ProjectFlow>;
    return {
      id: typeof flow.id === "string" && flow.id ? flow.id : newId(),
      name: typeof flow.name === "string" && flow.name.trim() ? flow.name : "Untitled flow",
      steps: (Array.isArray(flow.steps) ? flow.steps : [])
        .filter((s): s is FlowStep => !!s && typeof s.screen === "string" && s.screen !== "")
        .map((s) => (typeof s.answer === "string" && s.answer ? { screen: s.screen, answer: s.answer } : { screen: s.screen })),
    };
  });
  return flows.length ? flows : undefined;
}

/**
 * Validate + normalise raw JSON into a USSDProject. Accepts v1 (migrates:
 * string input → typed input), v2 (folds stored pagination pages back into
 * their screen) and v3. Returns null for unknown types or unsupported versions.
 */
export function normalizeProject(raw: unknown): USSDProject | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as {
    id?: unknown;
    version?: unknown;
    type?: unknown;
    title?: unknown;
    screens?: unknown;
    settings?: unknown;
    testCases?: unknown;
    flows?: unknown;
    updatedAt?: unknown;
  };
  if (r.type !== PROJECT_TYPE) return null;
  if (!SUPPORTED_PROJECT_VERSIONS.includes(r.version as 1 | 2 | 3)) return null;

  let screens: USScreen[] = Array.isArray(r.screens) ? r.screens.map((s) => normalizeScreen(s)) : [];
  screens = mergeStoredContinuations(screens);
  if (screens.length === 0) screens = [createDefaultScreen(0)];

  const testCases: TestCase[] | undefined = Array.isArray(r.testCases)
    ? r.testCases.map((t): TestCase => {
        const tc = (t && typeof t === "object" ? t : {}) as Partial<TestCase>;
        return {
          id: typeof tc.id === "string" && tc.id ? tc.id : newId(),
          name: typeof tc.name === "string" && tc.name ? tc.name : "Untitled test",
          inputs: Array.isArray(tc.inputs) ? tc.inputs.map((v) => String(v)) : [],
          expectedScreen:
            typeof tc.expectedScreen === "string" && tc.expectedScreen ? tc.expectedScreen : undefined,
          expectedError:
            typeof tc.expectedError === "string" && tc.expectedError ? tc.expectedError : undefined,
        };
      })
    : undefined;

  return {
    id: typeof r.id === "string" && r.id ? r.id : newId(),
    version: PROJECT_FORMAT_VERSION,
    type: PROJECT_TYPE,
    title: typeof r.title === "string" ? r.title : "Untitled Project",
    screens,
    settings: normalizeSettings(r.settings),
    testCases,
    flows: normalizeFlows(r.flows),
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : new Date().toISOString(),
  };
}