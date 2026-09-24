/**
 * components/ValidationPanel.tsx
 * Phase 4 Issues & Flow Health panel: health score, category breakdown,
 * grouped issues with click-to-go straight to the offending screen/option.
 */
import { useMemo, useState } from "react";
import type React from "react";
import { healthFromIssues } from "../core/health";
import { validateProject, type ValidationResult } from "../core/validation";
import { languageHealth } from "../core/validation/character";
import { useProjectStore } from "../store/useProjectStore";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  HeartPulseIcon,
  InfoIcon,
  XCircleIcon,
  type IconProps,
} from "./icons";

const ICONS: Record<ValidationResult["severity"], (p: IconProps) => React.ReactElement> = {
  error: XCircleIcon,
  warning: AlertTriangleIcon,
  info: InfoIcon,
};

function IssueRow({ item, onGo }: { item: ValidationResult; onGo?: () => void }) {
  const Icon = ICONS[item.severity];
  return (
    <li className={"val-" + item.severity}>
      <div className="issue-line">
        <span className="issue-icon">
          <Icon size={13} />
        </span>
        <span className="issue-msg">{item.message}</span>
      </div>
      {onGo && (
        <button className="issue-go" onClick={onGo}>
          Go
          <ArrowRightIcon size={12} />
        </button>
      )}
    </li>
  );
}

export function ValidationPanel() {
  // Open by default so the Flow Health section is visible, not collapsed.
  const [open, setOpen] = useState(false);
  const project = useProjectStore((s) => s.project);
  const selectScreen = useProjectStore((s) => s.selectScreen);
  const setView = useProjectStore((s) => s.setView);
  const selectLine = useProjectStore((s) => s.selectLine);

  const issues = useMemo(() => validateProject(project), [project]);
  const health = useMemo(() => healthFromIssues(issues), [issues]);
  const langHealth = useMemo(() => languageHealth(project), [project]);

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warnCount = issues.filter((i) => i.severity === "warning").length;

  const goTo = (screenId: string, lineId?: string) => {
    selectScreen(screenId);
    setView("screens");
    if (lineId) {
      const idx = Number(lineId.split(":").pop());
      if (Number.isFinite(idx)) selectLine(screenId, idx);
    }
  };

  const renderGroup = (group: ValidationResult[], label: string) => {
    if (!group.length) return null;
    return (
      <>
        <p className="panel-title" style={{ marginTop: 10 }}>
          {label} ({group.length})
        </p>
        <ul className="val-list">
          {group.map((it) => (
            <IssueRow
              key={it.id}
              item={it}
              onGo={it.screenId ? () => goTo(it.screenId!, it.lineId) : undefined}
            />
          ))}
        </ul>
      </>
    );
  };

  return (
    <div className="validation accordion">
      <div className="accordion-head" onClick={() => setOpen((v) => !v)}>
        <p className="panel-title" style={{ margin: 0, display: "flex", alignItems: "center", gap: 6, fontWeight: 800 }}>
          <HeartPulseIcon size={14} />
          FLOW HEALTH
        </p>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
          <span
            className={"health-badge " + (errorCount > 0 ? "bad" : warnCount > 0 ? "warn" : "good")}
          >
            {errorCount > 0 ? `${errorCount} error${errorCount > 1 ? "s" : ""}` : warnCount > 0 ? `${warnCount} warning${warnCount > 1 ? "s" : ""}` : "Healthy"}
          </span>
          <span className="accordion-caret">{open ? "▴" : "▾"}</span>
        </div>
      </div>

      {open && (
        <div className="accordion-body" style={{ marginTop: 12 }}>
          <div className="health-score">
            <span
              className={"health-num health-" + (health.score >= 70 ? "good" : health.score >= 50 ? "ok" : "bad")}
            >
              {health.score}
            </span>
            <span className="health-label">{health.label}</span>
          </div>
          {/* One row per configured language: the same flow can be healthy in
              English and over the limit in Amharic (Phase 4.1 §17). */}
          <div className="health-langs">
            {langHealth.map((l) => (
              <div
                key={l.code}
                className={"health-lang" + (l.over > 0 ? " bad" : "")}
                title={`${l.label}: ${l.encoding}, limit ${l.limit} characters`}
              >
                <span className="health-lang-name">
                  {l.over > 0 ? <XCircleIcon size={11} /> : <CheckIcon size={11} />}
                  {l.label}
                </span>
                <span className="health-lang-meta">
                  {l.over > 0
                    ? `${l.over} page${l.over > 1 ? "s" : ""} over ${l.limit}`
                    : `${l.worst}/${l.limit}`}
                </span>
                <em>
                  {l.pages} {l.pages === 1 ? "page" : "pages"}
                  {l.screensSplit > 0 ? ` · ${l.screensSplit} split` : ""}
                </em>
              </div>
            ))}
          </div>
          <div className="health-cats">
            {health.categories.map((c) => (
              <div key={c.key} className={"health-cat health-cat-" + c.status}>
                <span className="health-cat-icon">
                  {c.status === "bad" ? (
                    <XCircleIcon size={12} />
                  ) : c.status === "warn" ? (
                    <AlertTriangleIcon size={12} />
                  ) : (
                    <CheckIcon size={12} />
                  )}
                </span>
                <span>{c.label}</span>
                <em>{c.note}</em>
              </div>
            ))}
          </div>

          {issues.length === 0 && (
            <p className="val-ok" style={{ marginTop: 10 }}>
              <CheckIcon size={13} />
              No issues found — Flow is healthy!
            </p>
          )}
          {renderGroup(issues.filter((i) => i.severity === "error"), "Errors")}
          {renderGroup(issues.filter((i) => i.severity === "warning"), "Warnings")}
          {renderGroup(issues.filter((i) => i.severity === "info"), "Notes")}
        </div>
      )}
    </div>
  );
}