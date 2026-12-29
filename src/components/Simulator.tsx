/**
 * components/Simulator.tsx
 * Phase 3 simulator UI: toolbar (status, restart/back/home/exit, steps,
 * phone style), the phone stage (modern mockup or classic USSD dialogue),
 * and a session panel (path, captured inputs, transcript, test run).
 *
 * Simulator state lives here — running a session never touches the project.
 */
import { navOf } from "../core/nav-codes";
import { useEffect, useRef, useState, useMemo } from "react";
import type React from "react";
import type { TestCase, USScreen } from "../models/types";
import { optionRoutes, screenById, titleOfScreen } from "../core/flow-graph";
import {
  expireSession,
  startSimulation,
  stepSimulation,
  type SimAction,
  type USSDSession,
} from "../core/simulation";
import { runTestCase, runTestSuite, type TestSuiteResult } from "../core/test-engine";
import { renderedProject } from "../core/pagination";
import { useProjectStore } from "../store/useProjectStore";
import { displayLines } from "../core/ussd-engine";
import { presetById } from "../core/input-presets";
import { flowProject } from "../core/flows";
import { FlowPicker } from "./FlowPicker";
import { VideoDialog } from "./VideoDialog";
import { createPortal } from "react-dom";
import { useReplyKeys } from "./use-reply-keys";
import { PhoneClassic } from "./PhoneClassic";
import { PhoneSmart } from "./PhoneSmart";
import { PhoneScreen } from "./PhoneScreen";

/**
 * One-tap answers for an input screen: the screen's own test data, or its
 * question preset's examples when it has none. Valid ones walk the happy path,
 * invalid ones the sad path.
 */
function TestEntries({ screen, onPick }: { screen: USScreen; onPick: (value: string) => void }) {
  const samples = presetById(screen.input.preset)?.samples;
  const valid = screen.input.validValues ?? samples?.valid ?? [];
  const invalid = screen.input.invalidValues ?? samples?.invalid ?? [];
  if (!valid.length && !invalid.length) return null;
  const own = !!(screen.input.validValues || screen.input.invalidValues);
  return (
    <div className="sim-tests">
      <p className="sim-tests-title">
        Test with {own ? "" : <em>(examples — add your own under Test data)</em>}
      </p>
      <div className="sim-test-chips">
        {valid.map((v) => (
          <button key={"v" + v} className="sim-test ok" title="Should be accepted" onClick={() => onPick(v)}>
            <CheckCircleIcon size={13} />
            {v}
          </button>
        ))}
        {invalid.map((v) => (
          <button key={"i" + v} className="sim-test bad" title="Should be rejected" onClick={() => onPick(v)}>
            <XCircleIcon size={13} />
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}

interface PhoneMinimalProps {
  screen: USScreen;
  error?: string;
  draft: string;
  onDraftChange: (v: string) => void;
  onSend: () => void;
  onCancel: () => void;
}

function PhoneMinimal({
  screen,
  error,
  draft,
  onDraftChange,
  onSend,
  onCancel,
}: PhoneMinimalProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bodyRef.current?.focus();
  }, []);

  const keys = useReplyKeys({
    screen,
    draft,
    onDraftChange,
    onSend,
    onCancel,
    multiTap: false,
  });

  const lines = displayLines(screen);

  return (
    <div
      ref={bodyRef}
      tabIndex={0}
      onKeyDown={keys.onKeyDown}
      style={{ outline: "none", width: "100%", maxWidth: "340px", margin: "0" }}
      role="application"
      aria-label="Minimal USSD Screen"
    >
      <div className="ussd">
        <div className="card">
          <div className="lines">
            {lines.map((l, i) => (
              <div key={i} className={"linrow" + (l.type === "title" ? " lt" : "")}>
                <span className="line">{l.text}</span>
              </div>
            ))}
          </div>
          <div className="spacer" />
          <div className="inputline">
            <span className="resp">{keys.shown}</span>
            <div className="cursor" />
          </div>
          {error && <p className="sp-error" style={{ margin: "4px 0" }}>{error}</p>}
          <div className="actions">
            <span className="action-label" onClick={onCancel} style={{ cursor: "pointer" }}>
              Cancel
            </span>
            <span className="sep" />
            <span className="action-label" onClick={keys.send} style={{ cursor: "pointer" }}>
              Send
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
import {
  AlertTriangleIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleIcon,
  ClockIcon,
  DownloadIcon,
  FlaskIcon,
  HomeIcon,
  PlayIcon,
  PlusIcon,
  PowerOffIcon,
  RestartIcon,
  SquareIcon,
  XCircleIcon,
  XIcon,
  type IconProps,
} from "./icons";

const SESSION_TIMEOUT_MS = 120_000;

const CARRIER = "SAFARICOM";

const STATUS: Record<USSDSession["status"], { label: string; Icon: (p: IconProps) => React.ReactElement }> = {
  active: { label: "Running", Icon: PlayIcon },
  success: { label: "Success", Icon: CheckCircleIcon },
  cancelled: { label: "Cancelled", Icon: XCircleIcon },
  error: { label: "Error", Icon: AlertTriangleIcon },
  timeout: { label: "Timeout", Icon: ClockIcon },
};

/**
 * `mobile` is the phone-only tester: the screen, its answers and the session
 * buttons, without the transcript, device styles or test suites.
 */
export function Simulator({ mobile = false }: { mobile?: boolean } = {}) {
  // The simulator walks what a caller would actually see, so it runs against
  // the *rendered* flow: pagination pages are real destinations here, and
  // "99. Next" moves onto page 2 the way it would on a handset. Memoised on the
  // authored project, so this stays referentially stable between renders.
  const whole = useProjectStore((s) => s.project);
  const activeFlowId = useProjectStore((s) => s.activeFlowId);
  const setActiveFlow = useProjectStore((s) => s.setActiveFlow);
  const flow = whole.flows?.find((f) => f.id === activeFlowId);
  // Running a flow follows its links, so the same option can lead elsewhere.
  const authored = useMemo(() => (flow ? { ...flowProject(whole, flow), title: flow.name } : whole), [whole, flow]);
  const project = renderedProject(authored);
  const ussdCode = project.settings.ussdCode ?? "*805#";

  const [session, setSession] = useState<USSDSession>(() => startSimulation(project));
  const [draft, setDraft] = useState("");
  const [style, setStyle] = useState<"modern" | "classic">("modern");
  // Which handset the classic view mimics.
  const [device, setDevice] = useState<"feature" | "smart">("feature");
  const [testOpen, setTestOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [seqText, setSeqText] = useState("");
  const [expected, setExpected] = useState("");
  const [suiteResult, setSuiteResult] = useState<TestSuiteResult | null>(null);
  const [recording, setRecording] = useState(false);
  const [recorded, setRecorded] = useState<string[]>([]);
  // Everything done since the session started, so it can be saved as a video.
  const [trail, setTrail] = useState<SimAction[]>([]);
  const [videoOpen, setVideoOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const current = session.currentScreenId ? screenById(project, session.currentScreenId) : undefined;
  const routes = current ? optionRoutes(current) : [];
  const path = [...session.history, ...(session.currentScreenId ? [session.currentScreenId] : [])];
  const testCases: TestCase[] = project.testCases ?? [];
  const addTestCase = useProjectStore((s) => s.addTestCase);
  const deleteTestCase = useProjectStore((s) => s.deleteTestCase);

  useEffect(() => {
    setSession(startSimulation(project));
    setDraft("");
    setSuiteResult(null);
    setRecording(false);
    setRecorded([]);
    setTrail([]);
  }, [project.id, flow?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [session.log.length]);

  // Authentic USSD inactivity timeout.
  useEffect(() => {
    if (session.status !== "active") return;
    const id = window.setTimeout(() => setSession((s) => expireSession(s)), SESSION_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [session.status, session.log.length, session.history.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (action: SimAction) => {
    if (recording) {
      const token =
        action.kind === "input"
          ? action.value
          : action.kind === "back"
            ? navOf(project).back.code
            : action.kind === "home"
              ? navOf(project).home.code
              : "0";
      setRecorded((r) => [...r, token]);
    }
    setTrail((t) => [...t, action]);
    setSession((s) => stepSimulation(project, s, action));
  };

  const sendDraft = () => {
    const v = draft.trim();
    if (!v) return;
    act({ kind: "input", value: v });
    setDraft("");
  };

  const restart = () => {
    setSession(startSimulation(project));
    setDraft("");
    setSuiteResult(null);
    setRecording(false);
    setRecorded([]);
    setTrail([]);
  };

  const addManualTest = () => {
    const inputs = seqText.split(/[\s,]+/).filter(Boolean);
    if (!inputs.length) return;
    addTestCase({
      name: newName.trim() || "Untitled test",
      inputs,
      expectedScreen: expected.trim() || undefined,
    });
    setNewName("");
    setSeqText("");
    setExpected("");
  };

  const runAllTests = () => setSuiteResult(runTestSuite(project, testCases));

  const runSingle = (tc: TestCase) => {
    const r = runTestCase(project, tc);
    setSuiteResult({
      total: 1,
      passed: r.passed ? 1 : 0,
      failed: r.passed ? 0 : 1,
      results: [r],
    });
  };

  const saveRecording = () => {
    if (!recorded.length) return;
    addTestCase({
      name: newName.trim() || "Recorded test",
      inputs: [...recorded],
      expectedScreen: expected.trim() || undefined,
    });
    setRecorded([]);
    setNewName("");
    setExpected("");
    setRecording(false);
  };

  const active = session.status === "active";

  return (
    <div className={"simulator" + (mobile ? " sim-mobile" : "")}>
      {videoOpen &&
        createPortal(
          <VideoDialog project={authored} actions={trail} onClose={() => setVideoOpen(false)} />,
          document.body
        )}
      <div className="sim-top-bar">
        {!mobile && (
        <div className="sim-header-box sim-header-left">
          <span className={"sim-status sim-status-" + session.status}>
            {(() => {
              const { Icon, label } = STATUS[session.status];
              return (
                <>
                  <Icon size={12} />
                  {label}
                </>
              );
            })()}
          </span>
          <span className="sim-sep" />
          <span className="sim-steps">Step {path.length}</span>
          <span className="sim-sep" />
          <span
            className="sim-steps sim-screen-masked"
            title={current ? `${titleOfScreen(current)} (${current.id})` : undefined}
          >
            Screen: {current ? (current.id.length > 16 ? current.id.slice(0, 14) + "…" : current.id) : "—"}
          </span>
        </div>
        )}

        {!!whole.flows?.length && (
          <div className="sim-header-box sim-flow-box">
            <FlowPicker flows={whole.flows} value={flow?.id ?? null} onChange={setActiveFlow} wholeLabel="All screens" />
          </div>
        )}

        <div className="sim-header-box sim-header-right">
          <button className="sim-btn" onClick={restart}>
            <RestartIcon size={14} />
            Restart
          </button>
          <button
            className="sim-btn"
            disabled={!active || !session.history.length}
            onClick={() => act({ kind: "back" })}
          >
            <ArrowLeftIcon size={14} />
            Back
          </button>
          <button className="sim-btn" disabled={!active} onClick={() => act({ kind: "home" })}>
            <HomeIcon size={14} />
            Home
          </button>
          <button className="sim-btn danger" disabled={!active} onClick={() => act({ kind: "exit" })}>
            <PowerOffIcon size={14} />
            Exit
          </button>
          {!mobile && (
          <>
          <span className="sim-sep" />
          <div className="view-tabs">
            <button
              className={style === "modern" ? "active" : ""}
              onClick={() => setStyle("modern")}
            >
              Minimal
            </button>
            <button
              className={style === "classic" && device === "feature" ? "active" : ""}
              onClick={() => {
                setStyle("classic");
                setDevice("feature");
              }}
            >
              Feature phone
            </button>
            <button
              className={style === "classic" && device === "smart" ? "active" : ""}
              onClick={() => {
                setStyle("classic");
                setDevice("smart");
              }}
            >
              Smartphone
            </button>
          </div>
          <button className="sim-btn" onClick={() => setTestOpen((v) => !v)}>
            <FlaskIcon size={14} />
            Tests
          </button>
          </>
          )}
        </div>
      </div>

      <div className="sim-body">
        <div className="sim-stage">
          <div className="sim-phone">
            {current ? (
              style === "classic" ? (
                device === "smart" ? (
                  <PhoneSmart
                    screen={current}
                    ussdCode={ussdCode}
                    carrier={CARRIER}
                    error={session.lastError}
                    draft={draft}
                    onDraftChange={setDraft}
                    onSend={sendDraft}
                    onCancel={() => act({ kind: "back" })}
                  />
                ) : (
                  <PhoneClassic
                    screen={current}
                    ussdCode={ussdCode}
                    carrier={CARRIER}
                    error={session.lastError}
                    draft={draft}
                    onDraftChange={setDraft}
                    onSend={sendDraft}
                    onCancel={() => act({ kind: "back" })}
                    onExit={() => act({ kind: "exit" })}
                  />
                )
              ) : (
                <PhoneMinimal
                  screen={current}
                  error={session.lastError}
                  draft={draft}
                  onDraftChange={setDraft}
                  onSend={sendDraft}
                  onCancel={() => act({ kind: "back" })}
                />
              )
            ) : (
              <div className="sim-ended-card">
                <p>
                  {session.status === "timeout"
                    ? "Session expired — dial the USSD code again."
                    : session.status === "cancelled"
                      ? "Session cancelled."
                      : session.status === "success"
                        ? "Flow complete."
                        : "Session ended."}
                </p>
                <button className="sim-btn primary" onClick={restart}>
                  <RestartIcon size={14} />
                  Restart
                </button>
              </div>
            )}
          </div>

          {active && current && (
            <div className="sim-controls">
              {session.lastError && (
                <div className="sim-banner">
                  <AlertTriangleIcon size={14} />
                  {session.lastError}
                </div>
              )}
              {current.input.type !== "none" && (
                <TestEntries screen={current} onPick={(value) => act({ kind: "input", value })} />
              )}
              {style === "modern" && (
                <div className="sim-options">
                  {routes.length === 0 && current.input.type === "none" && (
                    <p className="sim-hint">
                      No options here — use Back, Home or Exit.
                    </p>
                  )}
                  {routes.map((r) => (
                    <button
                      key={r.lineIndex}
                      className="sim-chip"
                      onClick={() => act({ kind: "input", value: String(r.number) })}
                    >
                      <b>{r.number}</b>
                      <span>{r.label}</span>
                    </button>
                  ))}
                </div>
              )}
              {style === "modern" && current.input.type !== "none" && (
                <div className="sim-input-row">
                  <input
                    type={current.input.type === "pin" ? "password" : "text"}
                    placeholder={current.input.prompt || "Type response…"}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        sendDraft();
                      }
                    }}
                  />
                  <button className="sim-btn primary" onClick={sendDraft}>
                    Send
                  </button>
                </div>
              )}
            </div>
          )}
          {trail.length > 0 && (
            <button
              className="sim-save-video"
              title="Save the steps you just took as an MP4 video"
              onClick={() => setVideoOpen(true)}
            >
              <DownloadIcon size={14} />
              Save these steps as a video
            </button>
          )}
        </div>

        {!mobile && (
        <div className="sim-session">
          <p className="panel-title">Session</p>

          <p className="sim-path-title">Path</p>
          <div className="sim-path">
            {path.length === 0 && <p className="sim-empty">No screens visited yet.</p>}
            {path.map((id, i) => {
              const s = screenById(project, id);
              const isLast = i === path.length - 1;
              return (
                <div key={id + ":" + i}>
                  <div className={"sim-path-step" + (isLast ? " current" : "")}>
                    <span>{titleOfScreen(s)}</span>
                    {isLast && (
                      <em className="sim-you">
                        <ArrowLeftIcon size={11} />
                        you are here
                      </em>
                    )}
                  </div>
                  {!isLast && (
                    <div className="sim-path-arrow">
                      <ArrowDownIcon size={12} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {Object.keys(session.inputValues).length > 0 && (
            <>
              <p className="sim-path-title">Inputs</p>
              {Object.entries(session.inputValues).map(([id, val]) => (
                <div key={id} className="sim-entry sim-entry-type">
                  {titleOfScreen(screenById(project, id))}: {val}
                </div>
              ))}
            </>
          )}

          <p className="sim-path-title">Transcript</p>
          <div className="sim-log-list" ref={logRef}>
            {session.log.length === 0 && <p className="sim-empty">Tap an option or type to begin…</p>}
            {session.log.map((e, i) => (
              <div key={i} className={"sim-entry sim-entry-" + e.kind}>
                {e.text}
              </div>
            ))}
          </div>

          {testOpen && (
            <div className="sim-test">
              <p className="sim-path-title">
                Test cases ({testCases.length})
              </p>
              {testCases.length === 0 && <p className="sim-empty">No tests yet — record or add one below.</p>}
              {testCases.map((tc) => (
                <div key={tc.id} className="sim-test-row">
                  <div className="sim-test-row-head">
                    <button
                      className="sim-chip"
                      onClick={() => runSingle(tc)}
                      title="Run case"
                    >
                      <PlayIcon size={11} />
                    </button>
                    <span className="sim-test-name">{tc.name}</span>
                    <button className="sim-test-x" onClick={() => deleteTestCase(tc.id)} title="Delete test">
                      <XIcon size={13} />
                    </button>
                  </div>
                  <div className="sim-test-inputs">{tc.inputs.join(" · ") || "(no inputs)"}</div>
                  {tc.expectedScreen && (
                    <div className="sim-test-inputs">→ {tc.expectedScreen}</div>
                  )}
                </div>
              ))}

              <button className="sim-btn primary" onClick={runAllTests}>
                <PlayIcon size={13} />
                Run all tests
              </button>
              {suiteResult && (
                <p className="suite-summary">
                  {suiteResult.passed}/{suiteResult.total} passed · {suiteResult.failed} failed
                </p>
              )}
              {suiteResult &&
                suiteResult.results
                  .filter((r) => !r.passed)
                  .map((r) => (
                    <p key={r.testId} className="val-error">
                      <XCircleIcon size={12} /> {r.name}: {r.reason}
                    </p>
                  ))}
              {suiteResult &&
                suiteResult.results
                  .filter((r) => r.passed)
                  .map((r) => (
                    <p key={r.testId} className="val-ok">
                      <CheckIcon size={12} /> {r.name}: {r.reason}
                    </p>
                  ))}

              <p className="sim-path-title">New test</p>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name (e.g. Successful Send Money)" />
              <textarea
                value={seqText}
                onChange={(e) => setSeqText(e.target.value)}
                placeholder={"Input sequence (one per line):\n1\n0912345678\n500\n1"}
                rows={4}
              />
              <input
                value={expected}
                onChange={(e) => setExpected(e.target.value)}
                placeholder="Expected final screen (optional, for negative tests leave blank)"
              />
              <button className="sim-btn primary" onClick={addManualTest}>
                <PlusIcon size={13} />
                Add test case
              </button>

              <p className="sim-path-title">Recording</p>
              <div className="sim-rec-row">
                <button
                  className={"sim-btn" + (recording ? " danger" : "")}
                  onClick={() => {
                    if (recording) saveRecording();
                    else {
                      setRecorded([]);
                      setRecording(true);
                    }
                  }}
                >
                  {recording ? (
                    <>
                      <SquareIcon size={12} />
                      Save test
                    </>
                  ) : (
                    <>
                      <CircleIcon size={12} />
                      Record
                    </>
                  )}
                </button>
                {recording && (
                  <button
                    className="sim-btn"
                    onClick={() => {
                      setRecording(false);
                      setRecorded([]);
                    }}
                  >
                    <XIcon size={12} />
                    Cancel
                  </button>
                )}
              </div>
              {recording && (
                <p className="sim-rec-status">
                  Recording… {recorded.length ? recorded.join(" → ") : "use the phone"}
                </p>
              )}
              {!recording && recorded.length > 0 && (
                <p className="sim-empty">
                  Recorded {recorded.length} steps — press Record, then Save test.
                </p>
              )}
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}