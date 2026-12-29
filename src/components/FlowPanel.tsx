/**
 * components/FlowPanel.tsx
 * The flow list beside the canvas: create a flow from a screen or from another
 * flow, and set the screens it goes through and the answer given on each.
 */
import { useState } from "react";
import type { FlowStep, ProjectFlow, USSDProject } from "../models/types";
import { newId } from "../models/types";
import { optionRoutes, screenById } from "../core/flow-graph";
import { flowSteps, followLinks, linkedNext, screenLabel, stepOption } from "../core/flows";
import { sampleEntry } from "../core/slide-answer";
import { suggestFlows } from "../templates";
import { useProjectStore } from "../store/useProjectStore";
import { PlayIcon, PlusIcon, XIcon } from "./icons";

export function FlowPanel() {
  const project = useProjectStore((s) => s.project);
  const activeId = useProjectStore((s) => s.activeFlowId);
  const setActive = useProjectStore((s) => s.setActiveFlow);
  const addFlows = useProjectStore((s) => s.addFlows);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState("");

  const flows = project.flows ?? [];
  const active = flows.find((f) => f.id === activeId);

  const find = () => {
    const found = suggestFlows(project);
    addFlows(found);
    setNotice(found.length ? "" : "No linked screens to make a flow from yet.");
  };

  return (
    <aside className="flow-panel" aria-label="Flows">
      <header>
        <h2>Flows</h2>
        <button className="sim-btn" onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
          <PlusIcon size={13} />
          New flow
        </button>
      </header>

      {creating && <NewFlow project={project} onDone={() => setCreating(false)} />}

      <div className={"flow-list" + (active ? " short" : "")}>
        <button className={active ? "" : "on"} aria-pressed={!active} onClick={() => setActive(null)}>
          All screens <small>{project.screens.length}</small>
        </button>
        {flows.map((f) => (
          <button
            key={f.id}
            className={f.id === active?.id ? "on" : ""}
            aria-pressed={f.id === active?.id}
            onClick={() => setActive(f.id)}
          >
            {f.name} <small>{flowSteps(project, f).length}</small>
          </button>
        ))}
      </div>

      {!flows.length && (
        <div className="flow-none">
          <p>A flow is one process, such as Activate or Repay Loan. Each can be run and downloaded as its own video.</p>
          <button className="sim-btn primary" onClick={find}>
            Find flows in this project
          </button>
          {notice && <p role="status">{notice}</p>}
        </div>
      )}

      {active && <FlowSteps key={active.id} project={project} flow={active} />}
    </aside>
  );
}

function NewFlow({ project, onDone }: { project: USSDProject; onDone: () => void }) {
  const addFlows = useProjectStore((s) => s.addFlows);
  const [name, setName] = useState("");
  const [from, setFrom] = useState("screen:" + project.screens[0].id);
  const flows = project.flows ?? [];

  const create = () => {
    const [kind, id] = [from.slice(0, from.indexOf(":")), from.slice(from.indexOf(":") + 1)];
    const copied = kind === "flow" ? flows.find((f) => f.id === id) : undefined;
    const steps = copied ? copied.steps.map((s) => ({ ...s })) : followLinks(project, id);
    const fallback = copied ? copied.name + " copy" : screenLabel(screenById(project, id));
    addFlows([{ id: newId(), name: name.trim() || fallback, steps }]);
    onDone();
  };

  return (
    <form
      className="flow-new"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <label>
        Name
        <input autoFocus value={name} placeholder="e.g. Repay Loan" onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Start from
        <select value={from} onChange={(e) => setFrom(e.target.value)}>
          {flows.length > 0 && (
            <optgroup label="Copy a flow">
              {flows.map((f) => (
                <option key={f.id} value={"flow:" + f.id}>
                  {f.name}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="A screen">
            {project.screens.map((s, i) => (
              <option key={s.id} value={"screen:" + s.id}>
                {i + 1}. {screenLabel(s)}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div className="flow-actions">
        <button type="submit" className="sim-btn primary">
          Create flow
        </button>
        <button type="button" className="sim-btn" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function FlowSteps({ project, flow }: { project: USSDProject; flow: ProjectFlow }) {
  const updateFlow = useProjectStore((s) => s.updateFlow);
  const deleteFlow = useProjectStore((s) => s.deleteFlow);
  const selectScreen = useProjectStore((s) => s.selectScreen);
  const setView = useProjectStore((s) => s.setView);
  const [name, setName] = useState(flow.name);

  const steps = flowSteps(project, flow);
  const used = new Set(steps.map((s) => s.screen));
  const last = steps[steps.length - 1];
  const linked = last && linkedNext(project, last);
  const save = (next: FlowStep[]) => updateFlow(flow.id, { steps: next });

  const rename = () => {
    const v = name.trim();
    if (!v) setName(flow.name);
    else if (v !== flow.name) updateFlow(flow.id, { name: v });
  };

  /** Another option usually means another path, so the rest follows its link. */
  const choose = (index: number, answer: string) => {
    const step = { ...steps[index], answer };
    const before = steps.slice(0, index);
    const target = linkedNext(project, step);
    const visited = [...before, step].map((s) => s.screen);
    const rest =
      target && target !== steps[index + 1]?.screen && !visited.includes(target)
        ? followLinks(project, target, undefined, visited)
        : steps.slice(index + 1);
    save([...before, step, ...rest]);
  };

  const setEntry = (index: number, answer: string) => {
    const value = answer.trim();
    if (value === (steps[index].answer ?? "")) return;
    save(steps.map((s, i) => (i !== index ? s : value ? { screen: s.screen, answer: value } : { screen: s.screen })));
  };

  const moveUp = (index: number) => {
    const next = [...steps];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    save(next);
  };

  return (
    <section className="flow-steps" aria-label="Steps of this flow">
      <input
        className="flow-name"
        aria-label="Flow name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <ol>
        {steps.map((step, i) => {
          const screen = screenById(project, step.screen)!;
          const routes = optionRoutes(screen);
          const isLast = i === steps.length - 1;
          return (
            <li key={step.screen}>
              <div className="flow-step-head">
                <button className="flow-step-title" onClick={() => selectScreen(screen.id)}>
                  <b>{i + 1}</b>
                  {screenLabel(screen)}
                </button>
                {i > 0 && (
                  <button className="flow-mini" onClick={() => moveUp(i)} aria-label="Move earlier" title="Move earlier">
                    ↑
                  </button>
                )}
                {steps.length > 1 && (
                  <button
                    className="flow-mini"
                    onClick={() => save(steps.filter((_, n) => n !== i))}
                    aria-label="Remove from flow"
                    title="Remove from flow"
                  >
                    <XIcon size={11} />
                  </button>
                )}
              </div>
              {screen.input.type !== "none"
                ? !isLast && (
                    <input
                      key={step.answer ?? ""}
                      aria-label="Entry typed on this screen"
                      defaultValue={step.answer ?? ""}
                      placeholder={"Types " + (screen.slideAnswer ?? sampleEntry(screen) ?? "an answer")}
                      onBlur={(e) => setEntry(i, e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                    />
                  )
                : routes.length > 0 && (!isLast || routes.some((r) => r.target)) && (
                    <select
                      aria-label="Option chosen on this screen"
                      value={isLast ? "" : (stepOption(project, step, steps[i + 1]?.screen) ?? "")}
                      onChange={(e) => choose(i, e.target.value)}
                    >
                      {isLast && <option value="">Ends here</option>}
                      {routes.map((r) => (
                        <option key={r.lineIndex} value={r.number}>
                          {r.number}. {r.label}
                        </option>
                      ))}
                    </select>
                  )}
            </li>
          );
        })}
      </ol>
      {used.size < project.screens.length && (
        <select
          className="flow-add"
          aria-label="Add the next screen"
          value=""
          onChange={(e) => save([...steps, { screen: e.target.value }])}
        >
          <option value="">+ Add the next screen…</option>
          {linked && !used.has(linked) && (
            <optgroup label="Linked from the last screen">
              <option value={linked}>{screenLabel(screenById(project, linked))}</option>
            </optgroup>
          )}
          <optgroup label="Any screen">
            {project.screens.map((s, i) =>
              used.has(s.id) ? null : (
                <option key={s.id} value={s.id}>
                  {i + 1}. {screenLabel(s)}
                </option>
              )
            )}
          </optgroup>
        </select>
      )}
      <div className="flow-actions">
        <button className="sim-btn primary" onClick={() => setView("sim")}>
          <PlayIcon size={13} />
          Run this flow
        </button>
        <button className="sim-btn danger" onClick={() => deleteFlow(flow.id)} title="The screens stay. Undo brings the flow back.">
          Delete flow
        </button>
      </div>
    </section>
  );
}
