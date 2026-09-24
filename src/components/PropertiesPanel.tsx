/**
 * components/PropertiesPanel.tsx
 * Right-hand rail. Shows the selected option's properties (label, target,
 * "create screen") plus the current screen's input type, Send target and
 * navigation rules.
 */
import type { InputType } from "../models/types";
import { activeLanguageOf } from "../models/types";
import { countChars, screenText } from "../core/character-counter";
import { renderedPagesOf } from "../core/pagination";
import { optionNumberAt, titleOfScreen } from "../core/flow-graph";
import { selectCurrentScreen, useProjectStore } from "../store/useProjectStore";
import { AlertTriangleIcon, ChevronRightIcon, PlusIcon, XIcon } from "./icons";

const INPUT_TYPES: InputType[] = ["none", "text", "number", "phone", "amount", "pin"];

export function PropertiesPanel() {
  const project = useProjectStore((s) => s.project);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const selectedLine = useProjectStore((s) => s.selectedLine);

  const setLineText = useProjectStore((s) => s.setLineText);
  const setLineTarget = useProjectStore((s) => s.setLineTarget);
  const createScreenFromOption = useProjectStore((s) => s.createScreenFromOption);
  const setInputType = useProjectStore((s) => s.setInputType);
  const setInputBounds = useProjectStore((s) => s.setInputBounds);
  const setInputRules = useProjectStore((s) => s.setInputRules);
  const setOnSubmit = useProjectStore((s) => s.setOnSubmit);
  const setNavigation = useProjectStore((s) => s.setNavigation);
  const clearSelection = useProjectStore((s) => s.clearSelection);
  const propsOpen = useProjectStore((s) => s.propsOpen);
  const toggleProps = useProjectStore((s) => s.toggleProps);
  const advanced = useProjectStore((s) => s.uiMode === "advanced");

  const current = useProjectStore(selectCurrentScreen);
  if (!current) return null;

  const options = project.screens.filter((s) => !s.isContinuation);
  const opt =
    selectedLine && current.id === selectedLine.screenId ? current.lines[selectedLine.index] : undefined;
  const optNumber = selectedLine ? optionNumberAt(current, selectedLine.index) : null;
  const isLinkable = !!opt && (opt.type === "item" || opt.type === "next");

  // Character budget is reported per language and per rendered page: the author
  // edits one screen, but each language splits it differently and it is the
  // pages that have to fit (Phase 4.1 §15, §16).
  const perLanguage = (project.settings.languages ?? []).map((lang) => {
    const pages = renderedPagesOf(project, lang.code).filter((p) => p.logicalId === current.id);
    return {
      lang,
      pageCount: pages.length,
      worst: pages.reduce((m, p) => Math.max(m, p.chars), 0),
      over: pages.some((p) => p.overflow),
    };
  });
  const activeLang = activeLanguageOf(project.settings);
  const segments = countChars(screenText(current), activeLang.encoding).segments;

  return (
    <div className="props">
      <div className="props-toolbar">
        <div className="props-head">
          <button
            className="rail-toggle red"
            onClick={toggleProps}
            title={propsOpen ? "Hide the properties panel" : "Show the properties panel"}
            aria-pressed={propsOpen}
          >
            <ChevronRightIcon size={16} />
          </button>
          <div className="props-head-title">
            <span>Properties</span>
            {selectedLine && (
              <button className="props-close" onClick={clearSelection} title="Clear selection">
                <XIcon size={13} />
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="props-screen">{titleOfScreen(current)}</div>

      {advanced && (
        <>
      {selectedLine && opt && (
        <div className="props-section">
          <p className="props-title">Option {optNumber ?? "–"}</p>
          <label className="props-field">
            <span>Label</span>
            <input
              value={opt.text}
              onChange={(e) => setLineText(current.id, selectedLine.index, e.target.value)}
            />
          </label>
          {isLinkable ? (
            <>
              <label className="props-field">
                <span>Go to</span>
                <select
                  value={opt.target ?? ""}
                  onChange={(e) =>
                    setLineTarget(current.id, selectedLine.index, e.target.value || undefined)
                  }
                >
                  <option value="">— None —</option>
                  {options
                    .filter((s) => s.id !== current.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {titleOfScreen(s)}
                      </option>
                    ))}
                </select>
              </label>
              <button
                className="props-btn"
                onClick={() => createScreenFromOption(current.id, selectedLine.index)}
              >
                <PlusIcon size={13} />
                Create Screen from Option
              </button>
            </>
          ) : (
            <p className="props-note">Only option lines can route to another screen.</p>
          )}
        </div>
      )}

      <div className="props-section">
        <p className="props-title">Screen input</p>
        <label className="props-field">
          <span>Input type</span>
          <select
            value={current.input.type}
            onChange={(e) => setInputType(current.id, e.target.value as InputType)}
          >
            {INPUT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="props-field">
          <span>Send →</span>
          <select
            value={current.onSubmit ?? ""}
            onChange={(e) => setOnSubmit(current.id, e.target.value || undefined)}
          >
            <option value="">— None —</option>
            {options
              .filter((s) => s.id !== current.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {titleOfScreen(s)}
                </option>
              ))}
          </select>
        </label>
        {current.input.type !== "none" && (
          <>
            <label className="props-check">
              <input
                type="checkbox"
                checked={current.input.required !== false}
                onChange={(e) => setInputRules(current.id, { required: e.target.checked })}
              />
              <span>Required</span>
            </label>
            <div className="props-row">
              <label className="props-field">
                <span>Min length</span>
                <input
                  type="number"
                  min={0}
                  value={current.input.minLength ?? ""}
                  onChange={(e) =>
                    setInputRules(current.id, {
                      minLength: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                />
              </label>
              <label className="props-field">
                <span>Max length</span>
                <input
                  type="number"
                  min={0}
                  value={current.input.maxLength ?? ""}
                  onChange={(e) =>
                    setInputRules(current.id, {
                      maxLength: e.target.value === "" ? undefined : Number(e.target.value),
                    })
                  }
                />
              </label>
            </div>
            <label className="props-field">
              <span>Pattern</span>
              <input
                type="text"
                placeholder="^09\d{8}$"
                value={current.input.pattern ?? ""}
                onChange={(e) =>
                  setInputRules(current.id, { pattern: e.target.value || undefined })
                }
              />
            </label>
          </>
        )}
        {(current.input.type === "number" || current.input.type === "amount") && (
          <div className="props-row">
            <label className="props-field">
              <span>Min</span>
              <input
                type="number"
                value={current.input.min ?? ""}
                onChange={(e) =>
                  setInputBounds(current.id, {
                    min: e.target.value === "" ? undefined : Number(e.target.value),
                    max: current.input.max,
                  })
                }
              />
            </label>
            <label className="props-field">
              <span>Max</span>
              <input
                type="number"
                value={current.input.max ?? ""}
                onChange={(e) =>
                  setInputBounds(current.id, {
                    min: current.input.min,
                    max: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
              />
            </label>
          </div>
        )}
      </div>

      <div className="props-section">
        <p className="props-title">Navigation</p>
        <label className="props-field">
          <span>* Back</span>
          <select
            value={current.navigation?.back ?? ""}
            onChange={(e) => setNavigation(current.id, { back: e.target.value || undefined })}
          >
            <option value="">— None —</option>
            {options
              .filter((s) => s.id !== current.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {titleOfScreen(s)}
                </option>
              ))}
          </select>
        </label>
        <label className="props-field">
          <span>** Home</span>
          <select
            value={current.navigation?.home ?? ""}
            onChange={(e) => setNavigation(current.id, { home: e.target.value || undefined })}
          >
            <option value="">— None —</option>
            {options
              .filter((s) => s.id !== current.id)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {titleOfScreen(s)}
                </option>
              ))}
          </select>
        </label>
        <label className="props-check">
          <input
            type="checkbox"
            checked={current.navigation?.exit !== false}
            onChange={(e) => setNavigation(current.id, { exit: e.target.checked })}
          />
          <span>Allow 0 / 00 to exit</span>
        </label>
      </div>

      <div className="props-section">
        <p className="props-title">Inspector</p>
        {perLanguage.map(({ lang, pageCount, worst, over }) => (
          <div key={lang.code} className={"props-static lang-stat" + (over ? " over" : "")}>
            <span className="lang-stat-name">{lang.label}</span>
            <span className="lang-stat-num">
              <b>{worst}</b> / {lang.maxCharacters}
            </span>
            <span className="lang-stat-meta">
              {lang.encoding} · {pageCount} {pageCount === 1 ? "page" : "pages"}
            </span>
          </div>
        ))}
        <div className="props-static">Estimated segments: {segments}</div>
        {perLanguage.some((l) => l.over) && (
          <div className="props-note">
            <AlertTriangleIcon size={12} />
            Over the limit even split — shorten the text.
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}