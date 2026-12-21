/**
 * components/PropertiesPanel.tsx
 * Right-hand rail. Shows the selected option's properties (label, target,
 * "create screen") plus the current screen's input type, Send target and
 * navigation rules. The input section shows in Lite mode too: asking an
 * open-ended question is part of drawing the flow, not an advanced extra.
 */
import type { InputType } from "../models/types";
import { activeLanguageOf } from "../models/types";
import { countChars, screenText } from "../core/character-counter";
import { renderedPagesOf } from "../core/pagination";
import { optionNumberAt, optionRoutes, titleOfScreen } from "../core/flow-graph";
import { sampleEntry } from "../core/slide-answer";
import { footerText } from "../core/nav-codes";
import { presetGroups } from "../core/input-presets";
import { selectCurrentScreen, useProjectStore } from "../store/useProjectStore";
import { AlertTriangleIcon, ChevronRightIcon, PlusIcon, XIcon } from "./icons";

const INPUT_TYPES: InputType[] = ["none", "text", "number", "phone", "amount", "pin"];

/** One entry per non-blank line, or undefined when there are none. */
function listOf(text: string): string[] | undefined {
  const list = text.split("\n").map((t) => t.trim()).filter(Boolean);
  return list.length ? list : undefined;
}

export function PropertiesPanel() {
  const project = useProjectStore((s) => s.project);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const selectedLine = useProjectStore((s) => s.selectedLine);

  const setLineText = useProjectStore((s) => s.setLineText);
  const setLineTarget = useProjectStore((s) => s.setLineTarget);
  const createScreenFromOption = useProjectStore((s) => s.createScreenFromOption);
  const createScreenFromSubmit = useProjectStore((s) => s.createScreenFromSubmit);
  const applyInputPreset = useProjectStore((s) => s.applyInputPreset);
  const setInput = useProjectStore((s) => s.setInput);
  const setInputType = useProjectStore((s) => s.setInputType);
  const setInputBounds = useProjectStore((s) => s.setInputBounds);
  const setInputRules = useProjectStore((s) => s.setInputRules);
  const setOnSubmit = useProjectStore((s) => s.setOnSubmit);
  const setOnInvalid = useProjectStore((s) => s.setOnInvalid);
  const setSlideAnswer = useProjectStore((s) => s.setSlideAnswer);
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

      {advanced && selectedLine && opt && (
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
          <span>Question</span>
          <select
            value={current.input.preset ?? ""}
            onChange={(e) => e.target.value && applyInputPreset(current.id, e.target.value)}
          >
            <option value="">{current.input.type === "none" ? "— Menu screen —" : "Custom"}</option>
            {presetGroups().map(({ group, presets }) => (
              <optgroup key={group} label={group}>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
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
        {current.input.type !== "none" && (
          <label className="props-field">
            <span>Prompt</span>
            {/* Committed on blur: the store trims, which would eat spaces mid-typing. */}
            <input
              key={current.id + "|" + current.input.prompt}
              type="text"
              placeholder="Enter distributor number"
              defaultValue={current.input.prompt}
              onBlur={(e) => setInput(current.id, e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </label>
        )}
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
        {current.input.type !== "none" && !current.onSubmit && (
          <>
            <p className="props-note">Send ends the session here.</p>
            <button className="props-btn" onClick={() => createScreenFromSubmit(current.id)}>
              <PlusIcon size={13} />
              Create next screen
            </button>
          </>
        )}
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
            <label className="props-field">
              <span>Error message</span>
              <input
                type="text"
                placeholder="Shown when the entry is rejected"
                value={current.input.errorMessage ?? ""}
                onChange={(e) =>
                  setInputRules(current.id, { errorMessage: e.target.value || undefined })
                }
              />
            </label>
            <label className="props-field">
              <span>Must match</span>
              <select
                title="The entry must repeat what was typed on another screen, e.g. Confirm PIN"
                value={current.input.matchScreen ?? ""}
                onChange={(e) =>
                  setInputRules(current.id, { matchScreen: e.target.value || undefined })
                }
              >
                <option value="">— No —</option>
                {options
                  .filter((s) => s.id !== current.id && s.input.type !== "none")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {titleOfScreen(s)}
                    </option>
                  ))}
              </select>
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

      {project.settings.showAnswers && (
        <div className="props-section">
          <p className="props-title">Slide answer</p>
          <p className="props-note">
            {current.input.type === "none"
              ? "The option shown as chosen (in red) on this slide, with its number in the reply box."
              : "The entry shown typed in the reply box on this slide."}
          </p>
          {current.input.type === "none" ? (
            <label className="props-field">
              <span>Chosen option</span>
              <select
                value={current.hideAnswer ? "none" : current.slideAnswer ?? "auto"}
                onChange={(e) => setSlideAnswer(current.id, e.target.value)}
              >
                <option value="auto">Automatic (leads to the next step)</option>
                <option value="none">None</option>
                {optionRoutes(current).map((r) => (
                  <option key={r.lineIndex} value={String(r.number)}>
                    {r.number}. {r.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <label className="props-field">
                <span>Typed answer</span>
                <input
                  key={current.id + "|a|" + (current.slideAnswer ?? "")}
                  defaultValue={current.slideAnswer ?? ""}
                  placeholder={sampleEntry(current) ?? "e.g. 0911223344"}
                  disabled={current.hideAnswer}
                  onBlur={(e) => setSlideAnswer(current.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  }}
                />
              </label>
              <label className="props-check">
                <input
                  type="checkbox"
                  checked={current.hideAnswer === true}
                  onChange={(e) =>
                    setSlideAnswer(current.id, e.target.checked ? "none" : current.slideAnswer ?? "auto")
                  }
                />
                <span>Leave the reply box empty</span>
              </label>
            </>
          )}
        </div>
      )}

      {current.input.type !== "none" && (
        <div className="props-section">
          <p className="props-title">Test data</p>
          <p className="props-note">
            Entries the Run view offers as one-tap answers, to walk the happy and sad paths.
          </p>
          {/* Committed on blur so Enter can start a new line while typing. */}
          <label className="props-field">
            <span>Valid entries (one per line)</span>
            <textarea
              key={current.id + "|v|" + (current.input.validValues ?? []).join(",")}
              rows={3}
              placeholder={"10023\n4500871"}
              defaultValue={(current.input.validValues ?? []).join("\n")}
              onBlur={(e) => setInputRules(current.id, { validValues: listOf(e.target.value) })}
            />
          </label>
          <label className="props-check">
            <input
              type="checkbox"
              checked={current.input.onlyValid === true}
              onChange={(e) => setInputRules(current.id, { onlyValid: e.target.checked || undefined })}
            />
            <span>Accept only these (like a lookup)</span>
          </label>
          <label className="props-field">
            <span>Invalid entries (one per line)</span>
            <textarea
              key={current.id + "|i|" + (current.input.invalidValues ?? []).join(",")}
              rows={3}
              placeholder={"99999\n12"}
              defaultValue={(current.input.invalidValues ?? []).join("\n")}
              onBlur={(e) => setInputRules(current.id, { invalidValues: listOf(e.target.value) })}
            />
          </label>
          <label className="props-field">
            <span>If rejected →</span>
            <select
              title="Screen shown when the entry is not accepted; with none, the error message shows on this screen"
              value={current.onInvalid ?? ""}
              onChange={(e) => setOnInvalid(current.id, e.target.value || undefined)}
            >
              <option value="">— Show the error here —</option>
              {options
                .filter((s) => s.id !== current.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {titleOfScreen(s)}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}

      {advanced && (
        <>
      <div className="props-section">
        <p className="props-title">Navigation</p>
        <label className="props-field">
          <span>{footerText(project.settings.nav.back.code, project.settings.nav.back.label)}</span>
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
          <span>{footerText(project.settings.nav.home.code, project.settings.nav.home.label)}</span>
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