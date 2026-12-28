/**
 * export/video-frame.ts
 * Draws the walk-through video: the step list on the left, the phone on the
 * right. Every frame is a pure function of the time, so the file comes out
 * the same however fast the computer encodes it.
 */
import type { USScreen } from "../models/types";
import { displayLines } from "../core/ussd-engine";
import type { WalkStep } from "../core/walkthrough";

export const VIDEO = { width: 1920, height: 1080, fps: 30 };

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans Ethiopic", Nyala, sans-serif';
const RED = "#e5262f";
const INK = "#15171c";
const DIM = "#6b7280";
const GREEN = "#12a150";

/* ------------------------------ timing (ms) ------------------------------ */

export interface TimedStep {
  step: WalkStep;
  start: number;
  /** Offsets from `start`. */
  chooseAt: number;
  typeMs: number;
  sendAt: number;
  end: number;
}

const FADE = 220;
const PRESS = 260;

export function timeline(steps: WalkStep[]): { steps: TimedStep[]; duration: number } {
  let at = 0;
  const timed = steps.map((step, i): TimedStep => {
    const chars = step.screen ? displayLines(step.screen).reduce((n, l) => n + l.text.length, 0) : 0;
    const read = step.screen ? Math.min(3200, 900 + chars * 16) : 700;
    const typeMs = step.reply ? Math.min(1300, Math.max(200, step.reply.length * 120)) : 0;
    const sendAt = step.reply ? read + 350 + typeMs + 550 : Infinity;
    let end = step.reply ? sendAt + PRESS + (step.error ? 2200 : 0) : Math.max(3000, read + 1200);
    if (i === steps.length - 1 && step.reply) end += 1200;
    const t = { step, start: at, chooseAt: read, typeMs, sendAt, end };
    at += end;
    return t;
  });
  return { steps: timed, duration: at };
}

/* ------------------------------ text helpers ------------------------------ */

type Ctx = CanvasRenderingContext2D;

function font(c: Ctx, size: number, weight = 400): void {
  c.font = `${weight} ${size}px ${FONT}`;
}

/** Wraps to the width, honouring line breaks and splitting over-long words. */
function wrap(c: Ctx, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (let word of para.split(" ")) {
      const joined = line ? line + " " + word : word;
      if (c.measureText(joined).width <= width) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      while (c.measureText(word).width > width && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && c.measureText(word.slice(0, n)).width > width) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

/** At most `max` lines, the last one ending in "…" when text was cut. */
function clamp(c: Ctx, text: string, width: number, max: number): string[] {
  const lines = wrap(c, text, width);
  if (lines.length <= max) return lines;
  let last = lines[max - 1];
  while (last && c.measureText(last + "…").width > width) last = last.slice(0, -1);
  return [...lines.slice(0, max - 1), last.trimEnd() + "…"];
}

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
}

const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
};

/* ------------------------------ the step list ------------------------------ */

const LIST = { x: 110, y: 270, w: 960, row: 116, visible: 6 };

function drawSteps(c: Ctx, title: string, timed: TimedStep[], index: number, local: number): void {
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  font(c, 58, 700);
  c.fillStyle = INK;
  c.fillText(clamp(c, title, LIST.w, 1)[0], LIST.x, 150);
  font(c, 28, 600);
  c.fillStyle = RED;
  c.fillText(`Step ${index + 1} of ${timed.length}`, LIST.x, 202);

  // Long lists scroll, keeping the current step third from the top.
  const most = Math.max(0, timed.length - LIST.visible);
  const topOf = (i: number) => Math.min(most, Math.max(0, i - 2));
  const from = topOf(Math.max(0, index - 1));
  const scroll = (from + (topOf(index) - from) * ease(local / 400)) * LIST.row;

  c.save();
  c.beginPath();
  c.rect(0, LIST.y - 16, LIST.x + LIST.w + 30, LIST.row * LIST.visible + 20);
  c.clip();
  timed.forEach(({ step }, i) => {
    const y = LIST.y + i * LIST.row - scroll;
    if (y < LIST.y - LIST.row * 2 || y > LIST.y + LIST.row * (LIST.visible + 1)) return;
    const now = i === index;
    const done = i < index;
    const cx = LIST.x + 30;
    const cy = y + 46;

    if (i < timed.length - 1) {
      c.fillStyle = done ? RED : "#d5d9e0";
      c.fillRect(cx - 2, cy + 34, 4, LIST.row - 68);
    }
    if (now) roundRect(c, LIST.x + 78, y - 6, LIST.w - 78, 104, 18, "#ffffff");

    c.beginPath();
    c.arc(cx, cy, 28, 0, Math.PI * 2);
    c.fillStyle = now || done ? RED : "#e4e7ec";
    c.fill();
    c.textAlign = "center";
    c.fillStyle = now || done ? "#fff" : DIM;
    font(c, 26, 700);
    c.fillText(!done ? String(i + 1) : step.error ? "✕" : "✓", cx, cy + 9);

    c.textAlign = "left";
    const x = LIST.x + 104;
    const width = LIST.w - 130;
    font(c, 32, now ? 700 : 600);
    c.fillStyle = now ? INK : done ? "#4b5563" : "#9aa1ad";
    const lines = clamp(c, step.action, width, step.detail ? 1 : 2);
    const single = lines.length === 1 && !step.detail;
    lines.forEach((l, k) => c.fillText(l, x, y + (single ? 57 : 39) + k * 38));
    if (step.detail) {
      font(c, 25, 400);
      c.fillStyle = now ? RED : "#9aa1ad";
      c.fillText(clamp(c, step.detail, width, 1)[0], x, y + 76);
    }
  });
  c.restore();
}

/* ------------------------------ the phone ------------------------------ */

const PHONE = { x: 1225, y: 60, w: 520, h: 960 };
const VIEW = { x: PHONE.x + 16, y: PHONE.y + 16, w: PHONE.w - 32, h: PHONE.h - 32 };

function drawHandset(c: Ctx): void {
  c.save();
  c.shadowColor = "rgba(16,20,32,.28)";
  c.shadowBlur = 60;
  c.shadowOffsetY = 24;
  roundRect(c, PHONE.x, PHONE.y, PHONE.w, PHONE.h, 66, "#14161b");
  c.restore();
  roundRect(c, VIEW.x, VIEW.y, VIEW.w, VIEW.h, 52, "#fbfbfd");
  roundRect(c, VIEW.x + VIEW.w / 2 - 60, VIEW.y + 16, 120, 26, 13, "#14161b");
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

function drawDialer(c: Ctx, typed: string, calling: boolean, pressed: string): void {
  c.textAlign = "center";
  c.fillStyle = INK;
  font(c, 58, 500);
  c.fillText(typed, VIEW.x + VIEW.w / 2, VIEW.y + 210);
  KEYS.forEach((k, i) => {
    const x = VIEW.x + VIEW.w / 2 + ((i % 3) - 1) * 138;
    const y = VIEW.y + 340 + Math.floor(i / 3) * 122;
    c.beginPath();
    c.arc(x, y, 50, 0, Math.PI * 2);
    c.fillStyle = k === pressed ? "#ffd3d5" : "#eceef2";
    c.fill();
    c.fillStyle = INK;
    font(c, 40, 500);
    c.fillText(k, x, y + 14);
  });
  c.beginPath();
  c.arc(VIEW.x + VIEW.w / 2, VIEW.y + 836, calling ? 48 : 54, 0, Math.PI * 2);
  c.fillStyle = calling ? "#0b7a3b" : GREEN;
  c.fill();
  c.fillStyle = "#fff";
  font(c, 28, 700);
  c.fillText("Call", VIEW.x + VIEW.w / 2, VIEW.y + 846);
}

interface Dialog {
  reply: string;
  caret: boolean;
  chosen: number | null;
  error?: string;
  sending: boolean;
  /** A last screen has nothing to answer, so it shows no reply box. */
  answers: boolean;
}

function drawDialog(c: Ctx, screen: USScreen, d: Dialog, appear: number): void {
  c.fillStyle = "rgba(20,22,28,.45)";
  c.beginPath();
  c.roundRect(VIEW.x, VIEW.y, VIEW.w, VIEW.h, 52);
  c.fill();

  const width = VIEW.w - 44;
  const pad = 30;
  const inner = width - pad * 2;
  const footer = (d.answers ? 76 : 0) + 84;

  // Shrink the text until the whole screen fits: nothing may be cut off.
  const lines = displayLines(screen);
  let size = 31;
  let rows: Array<{ line: number; text: string; title: boolean }> = [];
  let errors: string[] = [];
  let height = 0;
  for (; size >= 15; size--) {
    rows = lines.flatMap((l, i) => {
      font(c, size, l.type === "title" ? 700 : 500);
      return wrap(c, l.text, inner - 16).map((text) => ({ line: i, text, title: l.type === "title" }));
    });
    font(c, size * 0.85, 600);
    errors = d.error ? wrap(c, d.error, inner) : [];
    height = pad * 2 + rows.length * size * 1.42 + size * 0.5 + errors.length * size * 1.25 + footer;
    if (height <= VIEW.h - 120) break;
  }

  const x = VIEW.x + 22;
  const y = VIEW.y + (VIEW.h - height) / 2 + (1 - appear) * 26;
  c.save();
  c.globalAlpha = appear;
  roundRect(c, x, y, width, height, 34, "#ffffff");

  c.textAlign = "left";
  let ty = y + pad;
  rows.forEach((r, i) => {
    if (i > 0 && rows[i - 1].title && !r.title) ty += size * 0.5;
    const chosen = r.line === d.chosen;
    if (chosen) {
      c.fillStyle = "#ffe3e4";
      c.fillRect(x + pad - 12, ty, inner + 24, size * 1.42);
      c.fillStyle = RED;
      c.fillRect(x + pad - 12, ty, 5, size * 1.42);
    }
    font(c, size, r.title || chosen ? 700 : 500);
    c.fillStyle = chosen ? "#c4161f" : INK;
    c.fillText(r.text, x + pad + 2, ty + size * 1.04);
    ty += size * 1.42;
  });

  const bottom = y + height;
  if (errors.length) {
    font(c, size * 0.85, 600);
    c.fillStyle = "#c4161f";
    errors.forEach((e, i) =>
      c.fillText(e, x + pad, bottom - footer - (errors.length - i) * size * 1.25 + size * 0.7)
    );
  }
  if (d.answers) {
    const base = bottom - 92;
    font(c, 32, 700);
    c.fillStyle = "#c4161f";
    // A long entry keeps its end in view, as a phone does.
    let shown = d.reply;
    while (shown && c.measureText(shown).width > inner - 10) shown = shown.slice(1);
    c.fillText(shown, x + pad, base - 14);
    if (d.caret) {
      c.fillStyle = "#2f6bff";
      c.fillRect(x + pad + c.measureText(shown).width + 4, base - 44, 3, 36);
    }
    c.fillStyle = INK;
    c.fillRect(x + pad, base, inner, 3);
  }
  font(c, 29, 700);
  c.fillStyle = INK;
  c.fillText(screen.actions.cancel, x + pad, bottom - 34);
  c.textAlign = "right";
  if (d.sending) {
    const w = c.measureText(screen.actions.send).width;
    roundRect(c, x + width - pad - w - 14, bottom - 70, w + 28, 50, 14, "#ffd3d5");
  }
  c.fillStyle = d.sending ? "#c4161f" : INK;
  c.fillText(screen.actions.send, x + width - pad, bottom - 34);
  c.restore();
}

/* ------------------------------ one frame ------------------------------ */

export function drawFrame(c: Ctx, title: string, timed: TimedStep[], ms: number): void {
  let index = timed.findIndex((t) => ms < t.start + t.end);
  if (index < 0) index = timed.length - 1;
  const t = timed[index];
  const local = ms - t.start;
  const { step } = t;

  c.fillStyle = "#f2f4f7";
  c.fillRect(0, 0, VIDEO.width, VIDEO.height);
  drawSteps(c, title, timed, index, local);
  drawHandset(c);

  // The option lights up first; its number is typed a moment later.
  const typedFor = local - t.chooseAt - 350;
  const count = typedFor < 0 ? 0 : Math.min(step.reply.length, 1 + Math.floor((typedFor / (t.typeMs || 1)) * step.reply.length));
  const typed = step.reply.slice(0, count);
  const sending = local >= t.sendAt && local < t.sendAt + PRESS;

  if (!step.screen) {
    const pressing = count > 0 && typedFor < t.typeMs ? step.reply[count - 1] : "";
    drawDialer(c, typed, local >= t.sendAt, pressing);
  } else {
    drawDialog(
      c,
      step.screen,
      {
        reply: typed,
        caret: Math.floor(local / 500) % 2 === 0,
        chosen: local >= t.chooseAt ? step.line : null,
        error: local >= t.sendAt + PRESS ? step.error : undefined,
        sending,
        answers: step.reply !== "",
      },
      ease(local / FADE)
    );
  }

  // Progress along the bottom edge.
  const total = timed[timed.length - 1].start + timed[timed.length - 1].end;
  c.fillStyle = "#dfe3e9";
  c.fillRect(0, VIDEO.height - 8, VIDEO.width, 8);
  c.fillStyle = RED;
  c.fillRect(0, VIDEO.height - 8, VIDEO.width * Math.min(1, ms / total), 8);
}
