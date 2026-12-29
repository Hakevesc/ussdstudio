/**
 * export/video-phone.ts
 * The handset in the walk-through video: the dialer, and the USSD boxes that
 * pop up over it. A USSD code opens no call screen, so none is shown.
 * Drawn in its own PHONE_W × PHONE_H space; the caller
 * scales it into place.
 */
import type { USScreen } from "../models/types";
import { displayLines } from "../core/ussd-engine";
import { clamp, font, roundRect, wrap, type Ctx } from "./video-text";

export const PHONE_W = 540;
export const PHONE_H = 1120;

const EDGE = 15;
const VW = PHONE_W - EDGE * 2;
const VH = PHONE_H - EDGE * 2;
const MID = VW / 2;
const CALL_GREEN = "#34c759";
const LINK = "#0a7aff";
const RED = "#cf001f";

const ICON = {
  phone: "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z",
  erase: "M21 5H9l-7 7 7 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1zM17 9l-5 6M12 9l5 6",
};

/** Draws a 24-unit icon centred on x, y. */
function icon(c: Ctx, path: string, x: number, y: number, size: number, color: string, filled = false): void {
  c.save();
  c.translate(x, y);
  c.scale(size / 24, size / 24);
  c.translate(-12, -12);
  const p = new Path2D(path);
  if (filled) {
    c.fillStyle = color;
    c.fill(p);
  } else {
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.lineCap = c.lineJoin = "round";
    c.stroke(p);
  }
  c.restore();
}

function circle(c: Ctx, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

function statusBar(c: Ctx): void {
  const color = "#000";
  c.textAlign = "center";
  c.fillStyle = color;
  font(c, 25, 600);
  c.fillText("9:41", 82, 47);
  // Signal bars.
  for (let i = 0; i < 4; i++) roundRect(c, VW - 128 + i * 9, 45 - (7 + i * 4), 6, 7 + i * 4, 2, color);
  // Battery.
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.beginPath();
  c.roundRect(VW - 80, 27, 38, 19, 6);
  c.stroke();
  roundRect(c, VW - 77, 30, 27, 13, 3, color);
  roundRect(c, VW - 39, 33, 3, 7, 1.5, color);
  // Camera cut-out.
  roundRect(c, MID - 58, 18, 116, 34, 17, "#000");
}

const KEYS: Array<[string, string]> = [
  ["1", ""], ["2", "ABC"], ["3", "DEF"],
  ["4", "GHI"], ["5", "JKL"], ["6", "MNO"],
  ["7", "PQRS"], ["8", "TUV"], ["9", "WXYZ"],
  ["*", ""], ["0", "+"], ["#", ""],
];

function dialer(c: Ctx, typed: string, pressed: string, calling: boolean): void {
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, VW, VH);
  statusBar(c);
  c.textAlign = "center";
  c.fillStyle = "#000";
  font(c, 62, 500);
  c.fillText(clamp(c, typed, VW - 60, 1)[0], MID, 212);
  KEYS.forEach(([key, letters], i) => {
    const x = MID + ((i % 3) - 1) * 146;
    const y = 348 + Math.floor(i / 3) * 134;
    circle(c, x, y, 57, key === pressed ? "#c3c4ca" : "#e6e6ea");
    c.textAlign = "center";
    c.fillStyle = "#000";
    font(c, key === "*" ? 58 : 46, 500);
    c.fillText(key, x, y + (key === "*" ? 32 : letters ? 9 : 16));
    if (letters) {
      font(c, 14, 700);
      c.fillText(letters.split("").join("\u200a"), x, y + 33);
    }
  });
  const y = 348 + 4 * 134;
  circle(c, MID, y, calling ? 53 : 57, calling ? "#248a3d" : CALL_GREEN);
  icon(c, ICON.phone, MID, y, 52, "#fff", true);
  if (typed) icon(c, ICON.erase, MID + 146, y, 36, "#8e8e93");
}

/** The small "USSD code running…" box a phone shows between screens. */
function running(c: Ctx, ms: number): void {
  const y = VH / 2 - 50;
  roundRect(c, 40, y, VW - 80, 100, 28, "#ffffff");
  c.lineWidth = 5;
  c.lineCap = "round";
  c.strokeStyle = "#e3e3e8";
  c.beginPath();
  c.arc(96, y + 50, 19, 0, Math.PI * 2);
  c.stroke();
  c.strokeStyle = CALL_GREEN;
  c.beginPath();
  c.arc(96, y + 50, 19, ms / 110, ms / 110 + 1.7);
  c.stroke();
  c.textAlign = "left";
  c.fillStyle = "#1c1c1e";
  font(c, 28, 600);
  c.fillText("USSD code running…", 138, y + 60);
}

export interface Dialog {
  reply: string;
  caret: boolean;
  chosen: number | null;
  error?: string;
  sending: boolean;
  /** A last screen has nothing to answer, so it shows no reply box. */
  answers: boolean;
}

function dialog(c: Ctx, screen: USScreen, d: Dialog, appear: number): void {
  const x = 20;
  const width = VW - x * 2;
  const pad = 32;
  const inner = width - pad * 2;
  const footer = (d.answers ? 88 : 0) + 82;

  // Shrink the text until the whole screen fits: nothing may be cut off.
  const lines = displayLines(screen);
  let size = 33;
  let rows: Array<{ line: number; text: string; title: boolean }> = [];
  let errors: string[] = [];
  let height = 0;
  for (; size >= 15; size--) {
    rows = lines.flatMap((l, i) => {
      // Measured bold either way, so a line cannot re-wrap when it is chosen.
      font(c, size, 700);
      return wrap(c, l.text, inner).map((text) => ({ line: i, text, title: l.type === "title" }));
    });
    font(c, size * 0.82, 600);
    errors = d.error ? wrap(c, d.error, inner) : [];
    height = pad * 1.7 + rows.length * size * 1.4 + size * 0.5 + (errors.length ? errors.length * size * 1.15 + 12 : 0) + footer;
    if (height <= VH - 170) break;
  }

  const y = (VH - height) / 2 + 10;
  c.save();
  c.globalAlpha = appear;
  const zoom = 0.94 + 0.06 * appear;
  c.translate(MID, y + height / 2);
  c.scale(zoom, zoom);
  c.translate(-MID, -(y + height / 2));
  roundRect(c, x, y, width, height, 34, "#ffffff");

  c.textAlign = "left";
  let ty = y + pad;
  rows.forEach((r, i) => {
    if (i > 0 && rows[i - 1].title && !r.title) ty += size * 0.4;
    const chosen = r.line === d.chosen;
    if (chosen) {
      const first = rows[i - 1]?.line !== r.line;
      const last = rows[i + 1]?.line !== r.line;
      c.beginPath();
      c.roundRect(x + pad - 14, ty, inner + 28, size * 1.4, [first ? 10 : 0, first ? 10 : 0, last ? 10 : 0, last ? 10 : 0]);
      c.fillStyle = "#ffe1e4";
      c.fill();
    }
    font(c, size, r.title || chosen ? 700 : 500);
    c.fillStyle = chosen ? RED : "#1c1c1e";
    c.fillText(r.text, x + pad, ty + size * 1.02);
    ty += size * 1.4;
  });

  const bottom = y + height;
  if (errors.length) {
    font(c, size * 0.82, 600);
    c.fillStyle = RED;
    errors.forEach((e, i) =>
      c.fillText(e, x + pad, bottom - footer - 14 - (errors.length - 1 - i) * size * 1.15)
    );
  }
  if (d.answers) {
    const top = bottom - footer;
    c.beginPath();
    c.roundRect(x + pad, top, inner, 64, 14);
    c.fillStyle = "#f2f2f7";
    c.fill();
    c.strokeStyle = d.error ? RED : "#c7c7cc";
    c.lineWidth = 2;
    c.stroke();
    font(c, 33, 600);
    c.fillStyle = "#1c1c1e";
    // A long entry keeps its end in view, as a phone does.
    let shown = d.reply;
    while (shown && c.measureText(shown).width > inner - 44) shown = shown.slice(1);
    c.fillText(shown, x + pad + 18, top + 44);
    if (d.caret) roundRect(c, x + pad + 20 + c.measureText(shown).width, top + 14, 3, 36, 1.5, LINK);
  }
  // Two buttons, split like a phone's own dialog.
  c.fillStyle = "#e1e1e6";
  c.fillRect(x, bottom - 70, width, 1.5);
  c.fillRect(MID - 0.75, bottom - 70, 1.5, 70);
  if (d.sending) {
    c.beginPath();
    c.roundRect(MID + 1, bottom - 68, width / 2 - 1, 68, [0, 0, 34, 0]);
    c.fillStyle = "#e4e9f2";
    c.fill();
  }
  c.textAlign = "center";
  c.fillStyle = LINK;
  font(c, 30, 500);
  c.fillText(clamp(c, screen.actions.cancel, width / 2 - 30, 1)[0], x + width / 4, bottom - 24);
  font(c, 30, 700);
  c.fillText(clamp(c, screen.actions.send, width / 2 - 30, 1)[0], x + (width * 3) / 4, bottom - 24);
  c.restore();
}

/** What the phone shows at one moment. */
export type PhoneView =
  | { kind: "dial"; typed: string; pressed: string; calling: boolean }
  | { kind: "running"; ms: number }
  | { kind: "screen"; screen: USScreen; dialog: Dialog; appear: number };

export function drawPhone(c: Ctx, code: string, view: PhoneView): void {
  c.save();
  c.shadowColor = "rgba(20,0,4,.38)";
  // A canvas does not scale its shadows with the drawing.
  const scale = c.getTransform().a;
  c.shadowBlur = 66 * scale;
  c.shadowOffsetY = 24 * scale;
  roundRect(c, 0, 0, PHONE_W, PHONE_H, 82, "#0b0b0d");
  c.restore();
  c.beginPath();
  c.roundRect(1.5, 1.5, PHONE_W - 3, PHONE_H - 3, 80);
  c.strokeStyle = "#5c5e66";
  c.lineWidth = 3;
  c.stroke();

  c.save();
  c.translate(EDGE, EDGE);
  c.beginPath();
  c.roundRect(0, 0, VW, VH, 68);
  c.clip();
  if (view.kind === "dial") {
    dialer(c, view.typed, view.pressed, view.calling);
  } else {
    dialer(c, code, "", false);
    c.fillStyle = "rgba(0,0,0,.5)";
    c.fillRect(0, 0, VW, VH);
    if (view.kind === "running") running(c, view.ms);
    else dialog(c, view.screen, view.dialog, view.appear);
  }
  c.restore();
}
