/**
 * store/useProjectStore.ts
 * Zustand store for the whole editor: current project, selection, grid page,
 * edit mode, undo/redo history and the autosave status indicator.
 *
 * Every mutating action follows the pattern of the original prototype:
 * snapshot before change (undo), apply, re-paginate when content can
 * overflow, and mark the project dirty (autosave subscribes to that flag).
 */
import { navOf, setActiveNav } from "../core/nav-codes";
import { navRowTexts } from "../core/pagination";
import type { NavCode, NavCodes } from "../models/types";
import { create } from "zustand";
import type {
  GridRows,
  InputType,
  Ratio,
  ScreenActions,
  ProjectFlow,
  TestCase,
  PaginationOptions,
  USSDInput,
  USSDLanguageConfig,
  USSDNavigation,
  USSDLine,
  USSDProject,
  USScreen,
} from "../models/types";
import { clampRows, cloneProject, createDefaultProject, createDefaultScreen, newId } from "../models/types";
import { isFooterLine, titleOf } from "../core/character-count";
import { preserveTargets } from "../core/flow-graph";
import { presetById } from "../core/input-presets";
import { logicalIdOf, renderedPagesOf, type RenderedPage } from "../core/pagination";
import { pageCountOf } from "../core/geometry";

export type EditMode = "" | "content";
export type ViewMode = "screens" | "flow" | "sim";
export type SaveState = "saved" | "saving" | "dirty";
/** Lite hides the advanced surfaces (flow, simulator, QA, developer exports). */
export type UiMode = "lite" | "advanced";
/** Rail appearance. The slide canvas stays paper-white in both. */
export type Theme = "dark" | "light";

const UI_MODE_KEY = "ussd-studio:ui-mode";
const THEME_KEY = "ussd-studio:theme";

function loadUiMode(): UiMode {
  try {
    return localStorage.getItem(UI_MODE_KEY) === "lite" ? "lite" : "advanced";
  } catch {
    return "advanced";
  }
}

function loadTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export const UNDO_LIMIT = 80;

export interface ScreenSelection {
  screenId: string;
  index: number;
}

interface ProjectState {
  project: USSDProject;
  currentScreenId: string;
  gridPage: number;
  mode: EditMode;
  view: ViewMode;
  selectedLine: ScreenSelection | null;
  saveState: SaveState;
  stickScroll: boolean;
  /** Set when the open project was just copied from a share link; shows the "your own copy" notice. */
  sharedCopy: boolean;
  setSharedCopy: (on: boolean) => void;
  /** Rail visibility — view state only, never part of the project or history. */
  menuOpen: boolean;
  propsOpen: boolean;
  uiMode: UiMode;
  theme: Theme;
  undoStack: USSDProject[];
  redoStack: USSDProject[];

  /** Pass a title to keep new projects distinct; defaults to the demo name. */
  newProject: (title?: string) => void;
  loadProject: (p: USSDProject) => void;
  setProjectTitle: (t: string) => void;

  addScreen: () => void;
  deleteCurrentScreen: () => void;
  selectScreen: (id: string) => void;
  setGridPage: (p: number) => void;
  toggleMode: () => void;
  setView: (v: ViewMode) => void;
  consumeStick: () => void;
  toggleMenu: () => void;
  toggleProps: () => void;
  setUiMode: (m: UiMode) => void;
  setTheme: (t: Theme) => void;

  addLines: (lines: USSDLine[]) => void;
  replaceItems: (items: USSDLine[]) => void;
  applyTitle: (text: string) => void;
  setLineText: (screenId: string, index: number, text: string) => void;
  setScreenDescription: (screenId: string, description: string) => void;
  setInput: (screenId: string, prompt: string) => void;
  setInputType: (screenId: string, type: InputType) => void;
  setActions: (screenId: string, actions: ScreenActions) => void;
  setStart: (value: number) => void;

  setLineTarget: (screenId: string, index: number, target: string | undefined) => void;
  setOnSubmit: (screenId: string, target: string | undefined) => void;
  /** Screen a rejected entry goes to (the sad path of an input screen). */
  setOnInvalid: (screenId: string, target: string | undefined) => void;
  setNavigation: (screenId: string, patch: Partial<USSDNavigation>) => void;
  createScreenFromOption: (screenId: string, index: number) => void;
  /** Add a blank screen and make it the Send target of an input screen. */
  createScreenFromSubmit: (screenId: string) => void;
  /** Replace an input's settings with a question preset's; keeps a typed prompt. */
  applyInputPreset: (screenId: string, presetId: string) => void;
  selectLine: (screenId: string, index: number) => void;
  clearSelection: () => void;

  setRowsPerSlide: (v: GridRows) => void;
  setRatio: (r: Ratio) => void;
  setUssdCode: (code: string) => void;
  setScreenCharLimit: (n: number) => void;
  /** Project-wide menu capacity — content items per page, before nav rows. */
  setMaxMenuItems: (n: number) => void;
  setMaxChoiceLength: (n: number) => void;
  setShowAnswers: (on: boolean) => void;
  /**
   * Changes the code or name of the Back, Home or Next page row. Rows
   * already on screens that used the old wording are rewritten to match.
   */
  setNavCode: (key: keyof NavCodes, patch: Partial<NavCode>) => void;
  /** The answer a screen's slide shows: a value, "auto" (unset) or "none". */
  setSlideAnswer: (screenId: string, answer: string) => void;
  /** Which language the editor renders in. */
  setActiveLanguage: (code: string) => void;
  /** Patch one language's encoding / character limit / capacity override. */
  setLanguageConfig: (code: string, patch: Partial<USSDLanguageConfig>) => void;
  setPaginationOption: (patch: Partial<PaginationOptions>) => void;
  setSpecVersion: (v: string) => void;
  setInputBounds: (screenId: string, bounds: { min?: number; max?: number }) => void;
  /** Length/format rules on an input (Phase 4.1 §13). */
  setInputRules: (
    screenId: string,
    patch: Partial<
      Pick<
        USSDInput,
        | "required"
        | "minLength"
        | "maxLength"
        | "pattern"
        | "errorMessage"
        | "matchScreen"
        | "validValues"
        | "invalidValues"
        | "onlyValid"
      >
    >
  ) => void;

  /** The flow shown in Flow, Run and the video, or null for the whole project. */
  activeFlowId: string | null;
  setActiveFlow: (id: string | null) => void;
  /** Adds flows and shows the first of them. */
  addFlows: (flows: ProjectFlow[]) => void;
  updateFlow: (id: string, patch: Partial<Omit<ProjectFlow, "id">>) => void;
  deleteFlow: (id: string) => void;

  addTestCase: (t: Omit<TestCase, "id">) => void;
  updateTestCase: (id: string, patch: Partial<Omit<TestCase, "id">>) => void;
  deleteTestCase: (id: string) => void;

  undo: () => void;
  redo: () => void;

  markSaving: () => void;
  markSaved: () => void;
}

const defaultValue = createDefaultProject();

/**
 * Index of the *authored* screen a selection refers to.
 *
 * Selection ids may be rendered page ids ("<uuid>#p2") because the grid shows
 * pages, but every edit belongs to the one screen behind them (Phase 4.1 §12).
 */
function indexOfScreen(project: USSDProject, screenId: string): number {
  const logical = logicalIdOf(screenId);
  return project.screens.findIndex((s) => s.id === logical);
}

function clampGridPage(project: USSDProject, page: number): number {
  return Math.max(0, Math.min(page, pageCountOf(project) - 1));
}

function pickCurrentId(project: USSDProject, want: string): string {
  if (project.screens.some((s) => s.id === want)) return want;
  return project.screens[0]?.id ?? "";
}

export const useProjectStore = create<ProjectState>((set, get) => {
  const pushHistory = (project: USSDProject) => {
    const next = [...get().undoStack, cloneProject(project)];
    if (next.length > UNDO_LIMIT) next.shift();
    return next;
  };

  const setProjectDirty = (
    patch: Partial<ProjectState>,
    before: USSDProject
  ): Partial<ProjectState> => ({
    ...patch,
    undoStack: pushHistory(before),
    redoStack: [],
    saveState: "dirty" as SaveState,
  });

  return {
    project: defaultValue,
    currentScreenId: defaultValue.screens[0].id,
    gridPage: 0,
    mode: "",
    view: "screens",
    selectedLine: null,
    saveState: "saved",
    stickScroll: false,
    sharedCopy: false,
    setSharedCopy: (on) => set({ sharedCopy: on }),
    menuOpen: true,
    propsOpen: true,
    uiMode: loadUiMode(),
    theme: loadTheme(),
    undoStack: [],
    redoStack: [],

    newProject: (title) => {
      const before = get().project;
      const fresh = createDefaultProject(title);
      set({
        sharedCopy: false,
        project: fresh,
        activeFlowId: null,
        currentScreenId: fresh.screens[0].id,
        gridPage: 0,
        mode: "",
        view: "screens",
        selectedLine: null,
        stickScroll: true,
        undoStack: pushHistory(before),
        redoStack: [],
        saveState: "dirty",
      });
    },

    loadProject: (p) => {
      set({
        sharedCopy: false,
        project: cloneProject(p),
        activeFlowId: null,
        currentScreenId: p.screens[0]?.id ?? "",
        gridPage: 0,
        mode: "",
        view: "screens",
        selectedLine: null,
        stickScroll: true,
        undoStack: [],
        redoStack: [],
        saveState: "saved",
      });
    },

    setProjectTitle: (t) => {
      const before = get().project;
      const v = t.trim();
      if (v !== before.title) {
        set(
          (st) => setProjectDirty({ project: { ...st.project, title: v } }, before)
        );
      }
    },

    addScreen: () => {
      const before = get().project;
      const idx = indexOfScreen(before, get().currentScreenId);
      const start = idx >= 0 ? before.screens[idx].start : 0;
      const ns = createDefaultScreen(start);
      set((st) => {
        const screens = [...st.project.screens, ns];
        return setProjectDirty(
          {
            project: { ...st.project, screens },
            currentScreenId: ns.id,
            gridPage: pageCountOf({ ...st.project, screens }) - 1,
            stickScroll: true,
          },
          before
        );
      });
    },

    deleteCurrentScreen: () => {
      const before = get().project;
      if (before.screens.length <= 1) return;
      const idx = indexOfScreen(before, get().currentScreenId);
      if (idx < 0) return;
      set((st) => {
        const screens = [...st.project.screens];
        screens.splice(idx, 1);
        const after: USSDProject = { ...st.project, screens };
        return setProjectDirty(
          {
            project: after,
            currentScreenId: after.screens[Math.min(idx, after.screens.length - 1)].id,
            gridPage: clampGridPage(after, st.gridPage),
            mode: "",
            selectedLine: null,
          },
          before
        );
      });
    },

    selectScreen: (id) => set({ currentScreenId: id, selectedLine: null }),

    selectLine: (screenId, index) =>
      set({ currentScreenId: screenId, selectedLine: { screenId, index } }),

    clearSelection: () => set({ selectedLine: null }),

    setGridPage: (p) =>
      set((st) => ({ gridPage: clampGridPage(st.project, p) })),

    toggleMode: () =>
      set((st) => ({ mode: st.mode === "content" ? "" : "content" })),

    setView: (v) => set({ view: v }),

    consumeStick: () => set({ stickScroll: false }),

    toggleMenu: () => set((st) => ({ menuOpen: !st.menuOpen })),
    toggleProps: () => set((st) => ({ propsOpen: !st.propsOpen })),

    setUiMode: (m) => {
      try {
        localStorage.setItem(UI_MODE_KEY, m);
      } catch {
        /* private mode — the choice just won't persist */
      }
      // Lite has no flow/simulator views, so fall back to the editor.
      set((st) => ({ uiMode: m, view: m === "lite" ? "screens" : st.view }));
    },

    setTheme: (t) => {
      try {
        localStorage.setItem(THEME_KEY, t);
      } catch {
        /* private mode — the choice just won't persist */
      }
      set({ theme: t });
    },

    addLines: (lines) => {
      if (!lines.length) return;
      const before = get().project;
      const idx = indexOfScreen(before, get().currentScreenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const s = project.screens[idx];
        // One screen holds the whole list now; the engine decides where the
        // page breaks fall, so there is no page to append to. Items join the
        // end of the list, footer/nav rows stay below them.
        const at = s.lines.findIndex(isFooterLine);
        const insertAt = at === -1 ? s.lines.length : at;
        const items = lines.filter((l) => !isFooterLine(l)).map((l) => ({ ...l }));
        const footers = lines.filter(isFooterLine).map((l) => ({ ...l }));
        s.lines.splice(insertAt, 0, ...items);
        s.lines.push(...footers);
        return setProjectDirty({ project }, before);
      });
    },

    replaceItems: (items) => {
      const before = get().project;
      const idx = indexOfScreen(before, get().currentScreenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const s = project.screens[idx];
        const titles = s.lines.filter((l) => l.type === "title");
        const footers = s.lines.filter(isFooterLine);
        // Rewriting the list must not drop the links already set on it.
        const linked = preserveTargets(s.lines, items.map((l) => ({ ...l })));
        s.lines = [
          ...titles.map((l) => ({ ...l })),
          ...linked,
          ...footers.map((l) => ({ ...l })),
        ];
        return setProjectDirty({ project }, before);
      });
    },

    applyTitle: (text) => {
      const v = text.trim();
      if (!v) return;
      const before = get().project;
      const idx = indexOfScreen(before, get().currentScreenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const s = project.screens[idx];
        const ti = s.lines.findIndex((l) => l.type === "title");
        if (ti === -1) {
          let insertAt = s.lines.findIndex((l) => l.type !== "title");
          if (insertAt === -1) insertAt = s.lines.length;
          s.lines.splice(insertAt, 0, { type: "title", text: v });
        } else if (s.lines[ti].text !== v) {
          s.lines[ti].text = v;
        } else {
          return {};
        }
        return setProjectDirty({ project }, before);
      });
    },

    setLineText: (screenId, index, text) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const s = project.screens[idx];
        const line = s.lines[index];
        if (!line) return {};
        const v = text.replace(/^\d+\.\s*/, "").trim();
        if (v === line.text) return {};
        if (v === "") s.lines.splice(index, 1);
        else s.lines[index].text = v;
        return setProjectDirty({ project }, before);
      });
    },

    setScreenDescription: (screenId, description) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const s = project.screens[idx];
        if (s.description === description) return {};
        s.description = description;
        return setProjectDirty({ project }, before);
      });
    },

    setInput: (screenId, prompt) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const v = prompt.trim();
        if (v === st.project.screens[idx].input.prompt) return {};
        project.screens[idx].input = { ...project.screens[idx].input, prompt: v };
        return setProjectDirty({ project }, before);
      });
    },

    setInputType: (screenId, type) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        if (st.project.screens[idx].input.type === type) return {};
        project.screens[idx].input = { ...project.screens[idx].input, type };
        return setProjectDirty({ project }, before);
      });
    },

    setActions: (screenId, actions) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const cur = project.screens[idx].actions;
        const cancel = actions.cancel.trim() || "Cancel";
        const send = actions.send.trim() || "Send";
        if (cancel === cur.cancel && send === cur.send) return {};
        project.screens[idx].actions = { cancel, send };
        return setProjectDirty({ project }, before);
      });
    },

    setStart: (value) => {
      const before = get().project;
      const idx = indexOfScreen(before, get().currentScreenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        project.screens[idx].start = value;
        return setProjectDirty({ project }, before);
      });
    },

    setLineTarget: (screenId, index, target) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const line = project.screens[idx].lines[index];
        if (!line) return {};
        if (!target) {
          if (!line.target) return {};
          const { target: _drop, ...rest } = line;
          project.screens[idx].lines[index] = rest;
        } else if (line.target === target) {
          return {};
        } else {
          project.screens[idx].lines[index] = { ...line, target };
        }
        return setProjectDirty({ project }, before);
      });
    },

    setOnSubmit: (screenId, target) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const val = target || undefined;
        if ((st.project.screens[idx].onSubmit ?? undefined) === val) return {};
        project.screens[idx].onSubmit = val;
        return setProjectDirty({ project }, before);
      });
    },

    setOnInvalid: (screenId, target) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const val = target || undefined;
        if ((st.project.screens[idx].onInvalid ?? undefined) === val) return {};
        project.screens[idx].onInvalid = val;
        return setProjectDirty({ project }, before);
      });
    },

    setNavigation: (screenId, patch) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const cur = project.screens[idx].navigation ?? {};
        const next = { ...cur, ...patch };
        // `exit` is kept even when false — that is how a screen opts out of
        // the engine's 0/00 exit tokens.
        const nav: USSDNavigation = {
          ...(next.back ? { back: next.back } : {}),
          ...(next.home ? { home: next.home } : {}),
          ...(typeof next.exit === "boolean" ? { exit: next.exit } : {}),
        };
        const empty = !nav.back && !nav.home && nav.exit === undefined;
        project.screens[idx].navigation = empty ? undefined : nav;
        return setProjectDirty({ project }, before);
      });
    },

    createScreenFromOption: (screenId, index) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      const line = before.screens[idx]?.lines[index];
      if (!line || (line.type !== "item" && line.type !== "next")) return;
      set((st) => {
        const project = cloneProject(st.project);
        const s = project.screens[indexOfScreen(project, screenId)];
        const ns: USScreen = {
          id: newId(),
          start: 0,
          actions: { cancel: "Cancel", send: "Send" },
          input: { type: "none", prompt: "" },
          lines: [{ type: "title", text: line.text }],
        };
        s.lines[index] = { ...s.lines[index], target: ns.id };
        project.screens.push(ns);
        return {
          project,
          currentScreenId: ns.id,
          gridPage: pageCountOf(project) - 1,
          stickScroll: true,
          selectedLine: null,
          undoStack: pushHistory(before),
          redoStack: [],
          saveState: "dirty" as SaveState,
        };
      });
    },

    createScreenFromSubmit: (screenId) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const ns = createDefaultScreen(0);
        project.screens[idx].onSubmit = ns.id;
        project.screens.push(ns);
        return {
          project,
          currentScreenId: ns.id,
          gridPage: pageCountOf(project) - 1,
          stickScroll: true,
          selectedLine: null,
          undoStack: pushHistory(before),
          redoStack: [],
          saveState: "dirty" as SaveState,
        };
      });
    },

    applyInputPreset: (screenId, presetId) => {
      const preset = presetById(presetId);
      if (!preset) return;
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const cur = project.screens[idx].input;
        project.screens[idx].input = {
          ...preset.input,
          prompt: cur.prompt || preset.prompt,
          preset: preset.id,
          // Only a confirmation keeps pointing at the entry it repeats.
          matchScreen: preset.id === "confirm-pin" ? cur.matchScreen : undefined,
        };
        return setProjectDirty({ project }, before);
      });
    },

    setRowsPerSlide: (v) => {
      const before = get().project;
      set(
        (st) =>
          setProjectDirty(
            {
              project: {
                ...st.project,
                settings: {
                  ...st.project.settings,
                  rowsPerSlide: clampRows(v, st.project.settings.ratio),
                },
              },
              gridPage: 0,
            },
            before
          )
      );
    },

    setRatio: (r) => {
      const before = get().project;
      set(
        (st) =>
          setProjectDirty(
            {
              project: {
                ...st.project,
                settings: {
                  ...st.project.settings,
                  ratio: r,
                  // 16:9 cannot hold 3 rows — keep the setting inside the new
                  // ratio's range instead of leaving an unreachable value.
                  rowsPerSlide: clampRows(st.project.settings.rowsPerSlide, r),
                },
              },
              gridPage: 0,
            },
            before
          )
      );
    },

    setUssdCode: (code) => {
      const before = get().project;
      const v = code.trim() || "*777#";
      if (v === before.settings.ussdCode) return;
      set(
        (st) =>
          setProjectDirty(
            { project: { ...st.project, settings: { ...st.project.settings, ussdCode: v } } },
            before
          )
      );
    },

    setScreenCharLimit: (n) => {
      const before = get().project;
      const v = Math.round(n);
      if (!(v > 0) || v === before.settings.screenCharLimit) return;
      set(
        (st) =>
          setProjectDirty(
            { project: { ...st.project, settings: { ...st.project.settings, screenCharLimit: v } } },
            before
          )
      );
    },

    setMaxMenuItems: (n) => {
      const before = get().project;
      const v = Math.round(n);
      if (!(v > 0) || v === before.settings.maxMenuItems) return;
      set((st) =>
        setProjectDirty(
          { project: { ...st.project, settings: { ...st.project.settings, maxMenuItems: v } } },
          before
        )
      );
    },

    setMaxChoiceLength: (n) => {
      const before = get().project;
      const v = Math.round(n);
      if (!(v > 0) || v === before.settings.maxChoiceLength) return;
      set((st) =>
        setProjectDirty(
          { project: { ...st.project, settings: { ...st.project.settings, maxChoiceLength: v } } },
          before
        )
      );
    },

    setShowAnswers: (on) => {
      const before = get().project;
      if (on === before.settings.showAnswers) return;
      set((st) =>
        setProjectDirty(
          { project: { ...st.project, settings: { ...st.project.settings, showAnswers: on } } },
          before
        )
      );
    },

    setNavCode: (key, patch) => {
      const before = get().project;
      const old = navOf(before);
      const code = patch.code !== undefined ? patch.code.trim() || old[key].code : old[key].code;
      const label = patch.label !== undefined ? patch.label.trim() : old[key].label;
      if (code === old[key].code && label === old[key].label) return;
      const nav: NavCodes = { ...old, [key]: { code, label } };
      const from = navRowTexts(old)[key];
      const to = navRowTexts(nav)[key];
      const type = key === "next" ? "next" : "star";
      set((st) => {
        const project = cloneProject(st.project);
        project.settings = { ...project.settings, nav };
        for (const s of project.screens) {
          for (const l of s.lines) {
            if (l.type === type && l.text.trim() === from) l.text = to;
          }
        }
        return setProjectDirty({ project }, before);
      });
    },

    setSlideAnswer: (screenId, answer) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      const v = answer.trim();
      const hide = v === "none" ? true : undefined;
      const value = v && v !== "auto" && v !== "none" ? v : undefined;
      const cur = before.screens[idx];
      if (cur.hideAnswer === hide && cur.slideAnswer === value) return;
      set((st) => {
        const project = cloneProject(st.project);
        project.screens[idx].hideAnswer = hide;
        project.screens[idx].slideAnswer = value;
        return setProjectDirty({ project }, before);
      });
    },

    setActiveLanguage: (code) => {
      const before = get().project;
      if (code === before.settings.activeLanguage) return;
      if (!before.settings.languages.some((l) => l.code === code)) return;
      const lang = before.settings.languages.find((l) => l.code === code)!;
      set((st) =>
        setProjectDirty(
          {
            project: {
              ...st.project,
              settings: {
                ...st.project.settings,
                activeLanguage: code,
                // The legacy single limit shadows the active language so older
                // readers of the file still see a sensible number.
                screenCharLimit: lang.maxCharacters,
              },
            },
          },
          before
        )
      );
    },

    setLanguageConfig: (code, patch) => {
      const before = get().project;
      const idx = before.settings.languages.findIndex((l) => l.code === code);
      if (idx < 0) return;
      const current = before.settings.languages[idx];
      const next = { ...current, ...patch };
      if (next.maxCharacters !== undefined && !(next.maxCharacters > 0)) return;
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      set((st) => {
        const languages = st.project.settings.languages.map((l, i) => (i === idx ? next : l));
        const active = languages.find((l) => l.code === st.project.settings.activeLanguage);
        return setProjectDirty(
          {
            project: {
              ...st.project,
              settings: {
                ...st.project.settings,
                languages,
                screenCharLimit: active ? active.maxCharacters : st.project.settings.screenCharLimit,
              },
            },
          },
          before
        );
      });
    },

    setPaginationOption: (patch) => {
      const before = get().project;
      const next = { ...before.settings.pagination, ...patch };
      if (JSON.stringify(next) === JSON.stringify(before.settings.pagination)) return;
      set((st) =>
        setProjectDirty(
          { project: { ...st.project, settings: { ...st.project.settings, pagination: next } } },
          before
        )
      );
    },

    setSpecVersion: (v) => {
      const before = get().project;
      const value = v.trim() || "1.0";
      if (value === before.settings.specVersion) return;
      set(
        (st) =>
          setProjectDirty(
            { project: { ...st.project, settings: { ...st.project.settings, specVersion: value } } },
            before
          )
      );
    },

    setInputBounds: (screenId, bounds) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const cur = project.screens[idx].input;
        if (cur.min === bounds.min && cur.max === bounds.max) return {};
        project.screens[idx].input = { ...cur, min: bounds.min, max: bounds.max };
        return setProjectDirty({ project }, before);
      });
    },

    setInputRules: (screenId, patch) => {
      const before = get().project;
      const idx = indexOfScreen(before, screenId);
      if (idx < 0) return;
      set((st) => {
        const project = cloneProject(st.project);
        const cur = project.screens[idx].input;
        const next = { ...cur, ...patch };
        if (JSON.stringify(next) === JSON.stringify(cur)) return {};
        project.screens[idx].input = next;
        return setProjectDirty({ project }, before);
      });
    },

    activeFlowId: null,
    setActiveFlow: (id) => set({ activeFlowId: id }),

    addFlows: (flows) => {
      if (!flows.length) return;
      const before = get().project;
      set((st) =>
        setProjectDirty(
          {
            project: { ...st.project, flows: [...(st.project.flows ?? []), ...flows] },
            activeFlowId: flows[0].id,
          },
          before
        )
      );
    },

    updateFlow: (id, patch) => {
      const before = get().project;
      set((st) =>
        setProjectDirty(
          {
            project: {
              ...st.project,
              flows: (st.project.flows ?? []).map((f) => (f.id === id ? { ...f, ...patch } : f)),
            },
          },
          before
        )
      );
    },

    deleteFlow: (id) => {
      const before = get().project;
      set((st) =>
        setProjectDirty(
          {
            project: { ...st.project, flows: (st.project.flows ?? []).filter((f) => f.id !== id) },
            activeFlowId: null,
          },
          before
        )
      );
    },

    addTestCase: (t) => {
      const before = get().project;
      const tc: TestCase = { ...t, id: newId(), inputs: [...t.inputs] };
      set(
        (st) =>
          setProjectDirty(
            { project: { ...st.project, testCases: [...(st.project.testCases ?? []), tc] } },
            before
          )
      );
    },

    updateTestCase: (id, patch) => {
      const before = get().project;
      set((st) => {
        const project = cloneProject(st.project);
        const list = project.testCases ?? [];
        if (!list.some((t) => t.id === id)) return {};
        project.testCases = list.map((t) =>
          t.id === id
            ? { ...t, ...patch, inputs: patch.inputs ? [...patch.inputs] : t.inputs }
            : t
        );
        return setProjectDirty({ project }, before);
      });
    },

    deleteTestCase: (id) => {
      const before = get().project;
      set((st) => {
        const project = cloneProject(st.project);
        const list = project.testCases ?? [];
        if (!list.some((t) => t.id === id)) return {};
        project.testCases = list.filter((t) => t.id !== id);
        return setProjectDirty({ project }, before);
      });
    },

    undo: () => {
      const { undoStack, project } = get();
      if (!undoStack.length) return;
      set((st) => {
        const prev = undoStack[undoStack.length - 1];
        return {
          project: prev,
          currentScreenId: pickCurrentId(prev, st.currentScreenId),
          gridPage: clampGridPage(prev, st.gridPage),
          selectedLine: null,
          undoStack: undoStack.slice(0, -1),
          redoStack: [...st.redoStack, cloneProject(project)],
          saveState: "dirty" as SaveState,
        };
      });
    },

    redo: () => {
      const { redoStack, project } = get();
      if (!redoStack.length) return;
      set((st) => {
        const next = redoStack[redoStack.length - 1];
        return {
          project: next,
          currentScreenId: pickCurrentId(next, st.currentScreenId),
          gridPage: clampGridPage(next, st.gridPage),
          selectedLine: null,
          redoStack: redoStack.slice(0, -1),
          undoStack: [...st.undoStack, cloneProject(project)],
          saveState: "dirty" as SaveState,
        };
      });
    },

    markSaving: () => set({ saveState: "saving" }),
    markSaved: () => set({ saveState: "saved" }),
  };
});

/**
 * The authored screen the selection points at. A rendered page id resolves to
 * the screen it came from, so editing page 2 edits the one real screen.
 */
export function selectCurrentScreen(state: ProjectState): USScreen | undefined {
  const logical = logicalIdOf(state.currentScreenId);
  return state.project.screens.find((s) => s.id === logical);
}

/**
 * Every page of the flow as the handset would show them, in the active
 * language. Memoised on the project reference, so this is safe to select.
 */
export function selectRenderedPages(state: ProjectState): RenderedPage[] {
  return renderedPagesOf(state.project);
}

/** The rendered page the selection points at, falling back to its first page. */
export function selectCurrentPage(state: ProjectState): RenderedPage | undefined {
  const pages = selectRenderedPages(state);
  return (
    pages.find((p) => p.id === state.currentScreenId) ??
    pages.find((p) => p.logicalId === logicalIdOf(state.currentScreenId))
  );
}

export function selectCurrentTitle(state: ProjectState): string {
  const s = selectCurrentScreen(state);
  return s ? titleOf(s) : "";
}

// Helpers that only see one screen (option numbers, line formatting) read the
// open project's navigation codes from core/nav-codes. Subscribed here, before
// any component, so they are current by the time anything re-renders.
setActiveNav(useProjectStore.getState().project.settings.nav);
useProjectStore.subscribe((state, prev) => {
  if (state.project.settings.nav !== prev.project.settings.nav) setActiveNav(state.project.settings.nav);
});
