/**
 * export/video-frame.ts
 * Lays out the walk-through video: the step guide and the phone, on a red or
 * white background with the M-PESA pattern in the bottom right. Landscape
 * puts the whole step list left of the phone; portrait has no room for that,
 * so it shows the current step above it.
 *
 * Every frame is a pure function of the time, so the file comes out the same
 * however fast the computer encodes it.
 */
import { displayLines } from "../core/ussd-engine";
import type { WalkStep } from "../core/walkthrough";
import type { VideoAssets } from "./video-assets";
import { PHONE_H, PHONE_W, drawPhone, type PhoneView } from "./video-phone";
import { clamp, font, roundRect, type Ctx } from "./video-text";

export type VideoSize = "16:9" | "9:16";
export type VideoTheme = "red" | "white";
export interface VideoLook {
  size: VideoSize;
  theme: VideoTheme;
}

export const FPS = 30;
export const SIZES: Record<VideoSize, { width: number; height: number }> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
};

interface Palette {
  /** The M-PESA icon: the phone and note, and the note's tail. */
  icon: string;
  iconTail: string;
  title: string;
  accent: string;
  text: string;
  done: string;
  later: string;
  card: string;
  /** Step number: filled for the current and finished steps, plain for later ones. */
  badge: string;
  badgeInk: string;
  plain: string;
  plainInk: string;
  line: string;
}

const PALETTES: Record<VideoTheme, Palette> = {
  red: {
    icon: "#ffffff",
    iconTail: "#ffc2c7",
    title: "#ffffff",
    accent: "#ffc2c7",
    text: "#ffffff",
    done: "rgba(255,255,255,.92)",
    later: "rgba(255,255,255,.8)",
    card: "rgba(255,255,255,.16)",
    badge: "#ffffff",
    badgeInk: "#cf001f",
    plain: "rgba(255,255,255,.18)",
    plainInk: "rgba(255,255,255,.85)",
    line: "rgba(255,255,255,.28)",
  },
  white: {
    icon: "#cf393a",
    iconTail: "#834d44",
    title: "#17181c",
    accent: "#cf001f",
    text: "#17181c",
    done: "#44474f",
    later: "#686d78",
    card: "#fdeaec",
    badge: "#cf001f",
    badgeInk: "#ffffff",
    plain: "#eceef1",
    plainInk: "#6d727d",
    line: "#dcdfe4",
  },
};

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

const FADE = 240;
const PRESS = 260;
/** "USSD code running…" before each screen; the first one takes longer. */
const RUNNING = 550;
const CONNECTING = 900;

export function timeline(steps: WalkStep[]): { steps: TimedStep[]; duration: number } {
  let at = 0;
  const timed = steps.map((step, i): TimedStep => {
    const chars = step.screen ? displayLines(step.screen).reduce((n, l) => n + l.text.length, 0) : 0;
    const read = step.screen ? RUNNING + Math.min(3200, 900 + chars * 16) : 500;
    const typeMs = step.reply ? Math.min(1300, Math.max(200, step.reply.length * 120)) : 0;
    const sendAt = step.reply ? read + 350 + typeMs + 550 : Infinity;
    const after = step.screen ? (step.error ? 2200 : 0) : CONNECTING;
    let end = step.reply ? sendAt + PRESS + after : Math.max(3400, read + 1200);
    if (i === steps.length - 1 && step.reply) end += 1200;
    const t = { step, start: at, chooseAt: read, typeMs, sendAt, end };
    at += end;
    return t;
  });
  return { steps: timed, duration: at };
}

const ease = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return 1 - (1 - x) ** 3;
};

/* ------------------------------ background ------------------------------ */

function drawBackground(c: Ctx, look: VideoLook, assets: VideoAssets, ms: number): void {
  const { width: W, height: H } = SIZES[look.size];
  if (look.theme === "red") {
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, "#cf001f");
    g.addColorStop(0.5, "#bd001d");
    g.addColorStop(1, "#e60028");
    c.fillStyle = g;
  } else {
    c.fillStyle = "#ffffff";
  }
  c.fillRect(0, 0, W, H);

  // The pattern drifts in once, then rests: moving all the time, it would
  // make the file several times larger.
  const enter = ease(ms / 2200);
  const wide = look.size === "16:9";
  // Centred on the right edge near the bottom, so half of it is cropped.
  const size = wide ? 2000 : 2350;
  c.save();
  c.globalAlpha = (look.theme === "red" ? 0.26 : 0.13) * enter;
  c.translate(W + (1 - enter) * 60, H - size * 0.12 + (1 - enter) * 60);
  c.rotate(-6 * (1 - enter) * (Math.PI / 180));
  c.drawImage(look.theme === "red" ? assets.onRed : assets.onWhite, -size / 2, -size / 2, size, size);
  c.restore();
}

/* ------------------------------ the title ------------------------------ */

/** The M-PESA phone icon, traced from the brand's own SVG. */
const ICON_BODY =
  "M119.3,9H34.3c-12.7,0-22.9,10.3-22.9,22.9v199.7c0,12.7,10.3,22.9,22.9,22.9h85c12.7,0,22.9-10.3,22.9-22.9V31.9c-.2-12.6-10.5-22.9-22.9-22.9M131.3,222H22.1V33.4h109.1v188.6h0Z";
const ICON_TAIL =
  "M17.3,124.8c22,5.5,40.6-22.9,40.6-22.9,18.4,28.7,32.7,5.5,32.7,5.5,0,0-13.6,22.9-56.8,22l-16.5-4.6Z";
const ICON_NOTE = "M102.4,77.5s-31.3,64.7-85.3,47.8c0,0,98.4,30.3,134.7-23.6l-49.4-24.2Z";

/** The icon and the project's name, sharing a middle line. */
function drawTitle(c: Ctx, p: Palette, title: string, x: number, baseline: number, width: number, size: number): void {
  const scale = (size * 1.6) / 245.5;
  c.save();
  c.translate(x - 11.4 * scale, baseline - size * 0.36 - 131.7 * scale);
  c.scale(scale, scale);
  c.fillStyle = p.icon;
  c.fill(new Path2D(ICON_BODY), "evenodd");
  c.fillStyle = p.iconTail;
  c.fill(new Path2D(ICON_TAIL));
  c.fillStyle = p.icon;
  c.fill(new Path2D(ICON_NOTE));
  c.restore();

  const left = 140.8 * scale + size * 0.38;
  c.textAlign = "left";
  c.fillStyle = p.title;
  font(c, size, 700);
  c.fillText(clamp(c, title, width - left, 1)[0], x + left, baseline);
}

/* ------------------------------ the step guide ------------------------------ */

function drawBadge(c: Ctx, p: Palette, x: number, y: number, r: number, n: number, state: "done" | "now" | "later", failed: boolean): void {
  const on = state !== "later";
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = on ? p.badge : p.plain;
  c.fill();
  if (state !== "done") {
    c.textAlign = "center";
    c.fillStyle = on ? p.badgeInk : p.plainInk;
    font(c, r * 0.96, 700);
    c.fillText(String(n), x, y + r * 0.34);
    return;
  }
  c.strokeStyle = p.badgeInk;
  c.lineWidth = r * 0.17;
  c.lineCap = c.lineJoin = "round";
  c.beginPath();
  if (failed) {
    const d = r * 0.3;
    c.moveTo(x - d, y - d);
    c.lineTo(x + d, y + d);
    c.moveTo(x + d, y - d);
    c.lineTo(x - d, y + d);
  } else {
    c.moveTo(x - r * 0.4, y + r * 0.02);
    c.lineTo(x - r * 0.1, y + r * 0.32);
    c.lineTo(x + r * 0.42, y - r * 0.3);
  }
  c.stroke();
}

const LIST = { x: 110, y: 280, w: 960, row: 118, visible: 6 };

function drawList(c: Ctx, p: Palette, title: string, timed: TimedStep[], index: number, local: number): void {
  drawTitle(c, p, title, LIST.x, 134, LIST.w, 68);
  font(c, 31, 600);
  c.fillStyle = p.accent;
  c.fillText(`Step ${index + 1} of ${timed.length}`, LIST.x, 226);

  // Long lists scroll, keeping the current step third from the top.
  const most = Math.max(0, timed.length - LIST.visible);
  const topOf = (i: number) => Math.min(most, Math.max(0, i - 2));
  const from = topOf(Math.max(0, index - 1));
  const scroll = (from + (topOf(index) - from) * ease(local / 400)) * LIST.row;

  c.save();
  c.beginPath();
  c.rect(0, LIST.y - 14, LIST.x + LIST.w + 30, LIST.row * LIST.visible + 14);
  c.clip();
  timed.forEach(({ step }, i) => {
    const y = LIST.y + i * LIST.row - scroll;
    if (y < LIST.y - LIST.row * 2 || y > LIST.y + LIST.row * (LIST.visible + 1)) return;
    const state = i === index ? "now" : i < index ? "done" : "later";
    const cx = LIST.x + 32;
    const cy = y + 48;
    if (i < timed.length - 1) roundRect(c, cx - 1.5, cy + 38, 3, LIST.row - 76, 1.5, state === "done" ? p.badge : p.line);
    if (state === "now") roundRect(c, LIST.x + 82, y - 6, LIST.w - 82, 108, 22, p.card);
    drawBadge(c, p, cx, cy, 31, i + 1, state, !!step.error);

    c.textAlign = "left";
    const x = LIST.x + 110;
    const width = LIST.w - 138;
    font(c, 36, state === "now" ? 700 : 600);
    c.fillStyle = state === "now" ? p.text : state === "done" ? p.done : p.later;
    const lines = clamp(c, step.action, width, step.detail ? 1 : 2);
    const single = lines.length === 1 && !step.detail;
    lines.forEach((l, k) => c.fillText(l, x, y + (single ? 60 : 42) + k * 41));
    if (step.detail) {
      font(c, 28, 500);
      c.fillStyle = state === "now" ? p.accent : p.later;
      c.fillText(clamp(c, step.detail, width, 1)[0], x, y + 81);
    }
  });
  c.restore();
}

/** Portrait: the title, a bar with one part per step, and the current step. */
function drawCurrent(c: Ctx, p: Palette, title: string, timed: TimedStep[], index: number, local: number): void {
  const x = 80;
  const width = SIZES["9:16"].width - x * 2;
  drawTitle(c, p, title, x, 122, width, 66);

  const gap = Math.min(12, 200 / timed.length);
  const part = (width - gap * (timed.length - 1)) / timed.length;
  timed.forEach((t, i) => {
    const px = x + i * (part + gap);
    roundRect(c, px, 180, part, 10, 5, p.plain);
    const filled = i < index ? 1 : i === index ? Math.min(1, local / t.end) : 0;
    if (filled > 0) roundRect(c, px, 180, Math.max(10, part * filled), 10, 5, p.badge);
  });

  const { step } = timed[index];
  const appear = ease(local / 350);
  c.save();
  c.globalAlpha = appear;
  c.translate((1 - appear) * 40, 0);
  roundRect(c, x, 226, width, 196, 34, p.card);
  drawBadge(c, p, x + 82, 324, 46, index + 1, "now", false);
  c.textAlign = "left";
  const tx = x + 158;
  const tw = width - 194;
  font(c, 45, 700);
  c.fillStyle = p.text;
  const lines = clamp(c, step.action, tw, 2);
  const height = lines.length * 52 + (step.detail ? 48 : 0);
  let ty = 324 - height / 2 + 41;
  for (const l of lines) {
    c.fillText(l, tx, ty);
    ty += 52;
  }
  if (step.detail) {
    font(c, 34, 500);
    c.fillStyle = p.accent;
    c.fillText(clamp(c, step.detail, tw, 1)[0], tx, ty - 2);
  }
  c.restore();
}

/* ------------------------------ one frame ------------------------------ */

function phoneAt(t: TimedStep, local: number): PhoneView {
  const { step } = t;
  // The option lights up first; its number is typed a moment later.
  const typedFor = local - t.chooseAt - 350;
  const n = step.reply.length;
  const count = typedFor < 0 ? 0 : Math.min(n, 1 + Math.floor((typedFor / (t.typeMs || 1)) * n));
  const typed = step.reply.slice(0, count);
  const sending = local >= t.sendAt && local < t.sendAt + PRESS;

  if (!step.screen) {
    if (local >= t.sendAt + PRESS) return { kind: "running", ms: local - t.end };
    return { kind: "dial", typed, pressed: count > 0 && typedFor < t.typeMs ? typed[count - 1] : "", calling: sending };
  }
  if (local < RUNNING) return { kind: "running", ms: local };
  return {
    kind: "screen",
    screen: step.screen,
    appear: ease((local - RUNNING) / FADE),
    dialog: {
      reply: typed,
      caret: Math.floor(local / 500) % 2 === 0,
      chosen: local >= t.chooseAt ? step.line : null,
      error: local >= t.sendAt + PRESS ? step.error : undefined,
      sending,
      answers: step.reply !== "",
    },
  };
}

export function drawFrame(c: Ctx, look: VideoLook, assets: VideoAssets, title: string, timed: TimedStep[], ms: number): void {
  let index = timed.findIndex((t) => ms < t.start + t.end);
  if (index < 0) index = timed.length - 1;
  const t = timed[index];
  const local = ms - t.start;
  const p = PALETTES[look.theme];
  c.textBaseline = "alphabetic";

  drawBackground(c, look, assets, ms);
  const wide = look.size === "16:9";
  if (wide) drawList(c, p, title, timed, index, local);
  else drawCurrent(c, p, title, timed, index, local);

  const height = wide ? 980 : 1390;
  const scale = height / PHONE_H;
  c.save();
  c.translate((wide ? 1485 : 540) - (PHONE_W * scale) / 2, wide ? 50 : 470);
  c.scale(scale, scale);
  drawPhone(c, timed[0].step.reply, phoneAt(t, local));
  c.restore();
}
