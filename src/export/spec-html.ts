/**
 * export/spec-html.ts
 * Renders a ProjectDocument as standalone HTML. This is the shared surface for
 * the HTML specification, the Word (.doc) specification and the documents
 * inside the developer package — same content, one renderer.
 */
import type { ProjectDocument } from "../documentation/document-engine";
import type { ScreenDoc } from "../documentation/screen-document";

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STYLE = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; padding: 32px; font-family: "Segoe UI", Arial, sans-serif; color: #1c1c21; background: #ffffff; line-height: 1.55; }
.wrap { max-width: 960px; margin: 0 auto; }
h1 { font-size: 30px; margin: 0 0 4px; }
h2 { font-size: 20px; margin: 40px 0 12px; padding-bottom: 6px; border-bottom: 2px solid #fe353d; }
h3 { font-size: 16px; margin: 28px 0 8px; }
.sub { color: #6b6b7b; margin: 0 0 24px; }
table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; font-size: 14px; }
th, td { border: 1px solid #d8d8e0; padding: 7px 10px; text-align: left; vertical-align: top; }
th { background: #f4f4f8; font-weight: 600; }
.kv { display: grid; grid-template-columns: 190px 1fr; gap: 6px 16px; font-size: 14px; margin: 12px 0 20px; }
.kv dt { color: #6b6b7b; }
.kv dd { margin: 0; font-weight: 600; }
pre { background: #f4f4f8; border: 1px solid #d8d8e0; border-radius: 6px; padding: 12px 14px; overflow-x: auto; font-size: 12.5px; line-height: 1.45; }
.badge { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.badge.ok { background: #e7f7ec; color: #1d7a3d; }
.badge.warn { background: #fdf3e2; color: #96631a; }
.badge.bad { background: #fdeaea; color: #b3261e; }
.screen { border: 1px solid #d8d8e0; border-radius: 10px; padding: 18px 20px; margin: 18px 0; page-break-inside: avoid; }
.screen h3 { margin-top: 0; }
.mock { background: #1c1c21; color: #f2f2f5; border-radius: 8px; padding: 14px 16px; font-family: Consolas, monospace; font-size: 13px; white-space: pre-wrap; margin: 12px 0; }
.flow { overflow-x: auto; border: 1px solid #d8d8e0; border-radius: 10px; padding: 14px; }
.muted { color: #6b6b7b; }
footer { margin-top: 48px; padding-top: 14px; border-top: 1px solid #d8d8e0; color: #6b6b7b; font-size: 12.5px; }
`;

function statusBadge(status: string): string {
  const cls = status === "Ready for Development" ? "ok" : status === "Blocked" ? "bad" : "warn";
  return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
}

function table(headers: string[], rows: string[][]): string {
  return (
    "<table><thead><tr>" +
    headers.map((h) => "<th>" + escapeHtml(h) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows
      .map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>")
      .join("") +
    "</tbody></table>"
  );
}

/** The phone mock-up shown alongside each screen spec (#4). */
function mockup(doc: ScreenDoc): string {
  const lines = [doc.message, "", ...doc.lines];
  if (doc.input) lines.push("", doc.input.label || "Reply:", "[            ]");
  return '<div class="mock">' + escapeHtml(lines.join("\n")) + "</div>";
}

function screenSection(doc: ScreenDoc): string {
  const parts: string[] = [];
  parts.push('<div class="screen">');
  parts.push(`<h3>${escapeHtml(doc.docId)} — ${escapeHtml(doc.name)}${doc.isContinuation ? ' <span class="muted">(pagination page)</span>' : ""}</h3>`);

  parts.push("<dl class=\"kv\">");
  parts.push(`<dt>Type</dt><dd>${doc.kind}</dd>`);
  parts.push(`<dt>Previous</dt><dd>${doc.previous.length ? escapeHtml(doc.previous.join(", ")) : "—"}</dd>`);
  parts.push(`<dt>Next</dt><dd>${doc.next.length ? escapeHtml(doc.next.join(", ")) : "—"}</dd>`);
  parts.push(
    `<dt>Characters</dt><dd>${doc.characters.chars} / ${doc.characters.limit} (${doc.characters.encoding}, ${doc.characters.segments} segment${doc.characters.segments > 1 ? "s" : ""})${doc.characters.over ? ' <span class="badge bad">over limit</span>' : ""}</dd>`
  );
  parts.push(`<dt>Internal id</dt><dd class="muted">${escapeHtml(doc.uuid)}</dd>`);
  parts.push("</dl>");

  parts.push(mockup(doc));

  if (doc.input) {
    parts.push("<h4>Field</h4>");
    parts.push(
      table(
        ["Name", "Type", "Required", "Format", "Validation", "Error"],
        [
          [
            "<code>" + escapeHtml(doc.input.name) + "</code>",
            escapeHtml(doc.input.type) + (doc.input.masked ? " (masked)" : ""),
            doc.input.required ? "Yes" : "No",
            escapeHtml(doc.input.format),
            escapeHtml(doc.input.validation.join("; ")),
            escapeHtml(doc.input.errorMessage),
          ],
        ]
      )
    );
  }

  parts.push("<h4>Transitions</h4>");
  parts.push(
    table(
      ["Input", "Condition", "Destination"],
      doc.transitions.map((t) => [
        "<code>" + escapeHtml(t.input) + "</code>",
        escapeHtml(t.condition),
        escapeHtml(t.destination),
      ])
    )
  );
  parts.push("</div>");
  return parts.join("\n");
}

export function overviewHtml(doc: ProjectDocument): string {
  const o = doc.overview;
  return [
    "<h2>Service overview</h2>",
    '<dl class="kv">',
    `<dt>Service</dt><dd>${escapeHtml(o.service)}</dd>`,
    `<dt>USSD code</dt><dd>${escapeHtml(o.ussdCode)}</dd>`,
    `<dt>Specification version</dt><dd>${escapeHtml(o.version)}</dd>`,
    `<dt>Status</dt><dd>${statusBadge(o.status)}</dd>`,
    `<dt>Screens</dt><dd>${o.screenCount} (${o.pageCount} phone pages)</dd>`,
    `<dt>Flow depth</dt><dd>${o.flowDepth}</dd>`,
    `<dt>Test cases</dt><dd>${o.testCount} — ${doc.tests.passed} passed, ${doc.tests.failed} failed</dd>`,
    `<dt>Screen coverage</dt><dd>${doc.tests.coveragePercent}% of screens touched by a test</dd>`,
    `<dt>Validation</dt><dd>${o.errors} errors · ${o.warnings} warnings · ${o.infos} notes</dd>`,
    `<dt>Flow health</dt><dd>${o.healthScore} — ${escapeHtml(o.healthLabel)}</dd>`,
    `<dt>Longest response</dt><dd>${o.longestScreenChars} / ${o.charLimit} characters</dd>`,
    `<dt>Generated</dt><dd>${escapeHtml(o.generated)}</dd>`,
    "</dl>",
  ].join("\n");
}

export function flowHtml(doc: ProjectDocument): string {
  return [
    "<h2>Flow diagram</h2>",
    '<div class="flow">' + doc.flow.svg + "</div>",
    "<h3>Flow tree</h3>",
    "<pre>" + escapeHtml(doc.flow.tree) + "</pre>",
  ].join("\n");
}

export function screensHtml(doc: ProjectDocument): string {
  return ["<h2>Screen specifications</h2>", ...doc.screens.map(screenSection)].join("\n");
}

export function testsHtml(doc: ProjectDocument): string {
  const rows = doc.tests.tests.map((t) => [
    escapeHtml(t.docId),
    escapeHtml(t.name),
    "<code>" + escapeHtml(t.inputs.join(" → ") || "—") + "</code>",
    escapeHtml(t.expected),
    t.result === "passed"
      ? '<span class="badge ok">✓ Passed</span>'
      : '<span class="badge bad">✕ Failed</span>',
    escapeHtml(t.reason),
  ]);
  return [
    "<h2>Test cases</h2>",
    doc.tests.total
      ? table(["ID", "Name", "Input sequence", "Expected", "Status", "Result"], rows)
      : '<p class="muted">No test cases recorded yet.</p>',
  ].join("\n");
}

export function requirementsHtml(doc: ProjectDocument): string {
  const badge = (s: string) =>
    s === "covered"
      ? '<span class="badge ok">✓ covered</span>'
      : s === "untested"
        ? '<span class="badge warn">⚠ untested</span>'
        : '<span class="badge bad">✕ not built</span>';
  const rows = doc.tests.requirements.map((r) => [
    escapeHtml(r.requirement),
    escapeHtml(r.screen),
    escapeHtml(r.test),
    badge(r.status),
  ]);
  return [
    "<h2>Requirements matrix</h2>",
    rows.length
      ? table(["Requirement", "Screen", "Test", "Status"], rows)
      : '<p class="muted">The entry screen has no options yet, so there is nothing to trace.</p>',
  ].join("\n");
}

export function validationHtml(doc: ProjectDocument): string {
  if (!doc.validation.length) {
    return ["<h2>Validation</h2>", '<p class="badge ok">✓ No issues found</p>'].join("\n");
  }
  const rows = doc.validation.map((v) => [
    escapeHtml(v.id),
    v.severity === "error"
      ? '<span class="badge bad">error</span>'
      : v.severity === "warning"
        ? '<span class="badge warn">warning</span>'
        : '<span class="badge">note</span>',
    escapeHtml(v.rule),
    escapeHtml(v.screenId ? doc.ids.byUuid.get(v.screenId) ?? "—" : "—"),
    escapeHtml(v.message),
  ]);
  return ["<h2>Validation</h2>", table(["ID", "Severity", "Rule", "Screen", "Message"], rows)].join("\n");
}

function page(title: string, body: string, doc: ProjectDocument): string {
  const o = doc.overview;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title><style>${STYLE}</style></head>
<body><div class="wrap">
<h1>${escapeHtml(title)}</h1>
<p class="sub">${escapeHtml(o.service)} · ${escapeHtml(o.ussdCode)} · version ${escapeHtml(o.version)} · generated ${escapeHtml(o.generated)}</p>
${body}
<footer>Generated by USSD Studio from the project source of truth. Screen ids are documentation labels; the internal uuid of each screen is listed in its section.</footer>
</div></body></html>`;
}

/** The full specification: everything in one document. */
export function fullSpecHtml(doc: ProjectDocument): string {
  return page(
    "USSD Service Specification",
    [
      overviewHtml(doc),
      flowHtml(doc),
      screensHtml(doc),
      requirementsHtml(doc),
      testsHtml(doc),
      validationHtml(doc),
      "<h2>Developer specification</h2>",
      "<pre>" + escapeHtml(JSON.stringify(doc.spec, null, 2)) + "</pre>",
    ].join("\n"),
    doc
  );
}

/** Individual documents used inside the export package. */
export function sectionHtml(doc: ProjectDocument, title: string, body: string): string {
  return page(title, body, doc);
}
