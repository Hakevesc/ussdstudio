/**
 * components/ImportReview.tsx
 * Review step after importing a journey deck. Detection is a best guess, so
 * every screen it found is listed for the designer to correct (title, options,
 * question type) or leave out before the project is created.
 */
import { nextRowText } from "../core/nav-codes";
import { useState } from "react";
import type { InputType, USSDLine, USSDProject, USScreen } from "../models/types";
import { cloneProject } from "../models/types";
import { titleOfScreen } from "../core/flow-graph";
import { presetById, presetGroups } from "../core/input-presets";
import { CheckIcon, XIcon } from "./icons";

interface Props {
  project: USSDProject;
  /** Where the journey came from, e.g. the file name. */
  source: string;
  onCancel: () => void;
  onConfirm: (project: USSDProject) => void;
}

const QUESTION_NONE = "";

/** Enough rows to show a title whole: its lines, plus wrapping at about 32 characters. */
function rowsFor(text: string): number {
  const rows = text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 32)), 0);
  return Math.min(6, Math.max(2, rows));
}

/** The project with left-out screens removed and every link to them cleared. */
function withoutScreens(project: USSDProject, dropped: Set<string>): USSDProject {
  const p = cloneProject(project);
  p.screens = p.screens.filter((s) => !dropped.has(s.id));
  const gone = (id?: string) => (id && dropped.has(id) ? undefined : id);
  for (const s of p.screens) {
    s.onSubmit = gone(s.onSubmit);
    s.lines = s.lines.map((l) => (l.target && dropped.has(l.target) ? { ...l, target: undefined } : l));
    if (s.input.matchScreen && dropped.has(s.input.matchScreen)) s.input.matchScreen = undefined;
  }
  return p;
}

export function ImportReview({ project, source, onCancel, onConfirm }: Props) {
  const [draft, setDraft] = useState(() => cloneProject(project));
  const [dropped, setDropped] = useState<Set<string>>(new Set());

  const byId = new Map(draft.screens.map((s) => [s.id, s]));
  const nameOf = (id?: string) => (id && byId.has(id) ? titleOfScreen(byId.get(id)!) : "");
  const kept = draft.screens.length - dropped.size;

  const update = (id: string, change: (s: USScreen) => void) =>
    setDraft((d) => {
      const next = cloneProject(d);
      const s = next.screens.find((x) => x.id === id);
      if (s) change(s);
      return next;
    });

  const setTitle = (id: string, text: string) =>
    update(id, (s) => {
      const t = s.lines.find((l) => l.type === "title");
      if (t) t.text = text;
      else s.lines.unshift({ type: "title", text });
    });

  /** One option per line; an option keeps its link while it stays in the same place. */
  const setOptions = (id: string, text: string) =>
    update(id, (s) => {
      const old = s.lines.filter((l) => l.type === "item");
      const items: USSDLine[] = text
        .split("\n")
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t, i) => ({ type: "item", text: t, target: old[i]?.target }));
      const title = s.lines.filter((l) => l.type === "title");
      const rest = s.lines.filter((l) => l.type === "next" || l.type === "star");
      s.lines = [...title, ...items, ...rest];
    });

  const setQuestion = (id: string, presetId: string) =>
    update(id, (s) => {
      const preset = presetById(presetId);
      s.input = preset
        ? { ...preset.input, prompt: s.input.prompt, preset: preset.id }
        : { type: "none" as InputType, prompt: s.input.prompt };
    });

  const toggle = (id: string) =>
    setDropped((d) => {
      const next = new Set(d);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="import-overlay" role="dialog" aria-modal="true" aria-label="Review imported journey">
      <div className="import-dialog">
        <header className="import-head">
          <div>
            <h2>Review imported journey</h2>
            <p>
              {draft.screens.length} screens found in {source}. Check each one, fix anything that came
              through wrong, and untick screens you don't want.
            </p>
          </div>
          <button className="import-x" onClick={onCancel} title="Cancel import">
            <XIcon size={16} />
          </button>
        </header>

        <div className="import-meta">
          <label>
            <span>Project title</span>
            <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <label>
            <span>USSD code</span>
            <input
              value={draft.settings.ussdCode ?? ""}
              onChange={(e) =>
                setDraft({ ...draft, settings: { ...draft.settings, ussdCode: e.target.value } })
              }
            />
          </label>
        </div>

        <ol className="import-list">
          {draft.screens.map((s, i) => {
            const off = dropped.has(s.id);
            const items = s.lines.filter((l) => l.type === "item");
            const footers = s.lines.filter((l) => l.type === "next" || l.type === "star");
            return (
              <li key={s.id} className={"import-card" + (off ? " off" : "")}>
                <div className="import-card-head">
                  <label className="import-keep">
                    <input type="checkbox" checked={!off} onChange={() => toggle(s.id)} />
                    <span>Screen {i + 1}</span>
                  </label>
                  {s.description && <span className="import-note">{s.description}</span>}
                </div>
                {!off && (
                  <div className="import-card-body">
                    <label className="import-field">
                      <span>Title</span>
                      <textarea
                        rows={rowsFor(titleOfScreen(s))}
                        value={s.lines.find((l) => l.type === "title")?.text ?? ""}
                        onChange={(e) => setTitle(s.id, e.target.value)}
                      />
                    </label>
                    <label className="import-field">
                      <span>Options (one per line, numbered from {s.start})</span>
                      <textarea
                        rows={Math.max(2, items.length + 1)}
                        defaultValue={items.map((l) => l.text).join("\n")}
                        onBlur={(e) => setOptions(s.id, e.target.value)}
                        placeholder="No options"
                      />
                    </label>
                    <label className="import-field">
                      <span>Question</span>
                      <select
                        value={s.input.type === "none" ? QUESTION_NONE : s.input.preset ?? "__custom"}
                        onChange={(e) => setQuestion(s.id, e.target.value)}
                      >
                        <option value={QUESTION_NONE}>None — menu or message</option>
                        {s.input.type !== "none" && !s.input.preset && (
                          <option value="__custom">Free text</option>
                        )}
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
                    <ul className="import-links">
                      {items.map((l, n) =>
                        l.target ? (
                          <li key={n}>
                            {s.start + n}. {l.text} → <b>{nameOf(l.target)}</b>
                            {dropped.has(l.target) && <em> (left out)</em>}
                          </li>
                        ) : null
                      )}
                      {s.onSubmit && (
                        <li>
                          Send → <b>{nameOf(s.onSubmit)}</b>
                          {dropped.has(s.onSubmit) && <em> (left out)</em>}
                        </li>
                      )}
                      {footers.map((l, n) => (
                        <li key={"f" + n} className="import-footer">
                          {l.type === "next" ? nextRowText(l.text) : l.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <footer className="import-foot">
          <span>
            {kept} of {draft.screens.length} screens will be imported. Links can be changed in the
            editor afterwards.
          </span>
          <button className="import-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button
            className="import-ok"
            disabled={kept === 0}
            onClick={() => onConfirm(withoutScreens(draft, dropped))}
          >
            <CheckIcon size={14} />
            Create project
          </button>
        </footer>
      </div>
    </div>
  );
}
