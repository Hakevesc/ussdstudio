/**
 * core/character-counter.ts
 * Proper USSD message sizing: GSM-7 vs Unicode (UCS-2) detection, character
 * counting with the GSM-7 extended-alphabet rule (some chars cost two),
 * and SMS-style segment estimation. Don't just use string.length.
 */
import type { USSDEncoding, USScreen } from "../models/types";
import { renderedLineText } from "./character-count";

/** The complete GSM 03.38 default alphabet (one septet per character). */
const GSM7_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ" +
    " !\"#¤%&'()*+,-./0123456789:;<=>?" +
    "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§" +
    "¿abcdefghijklmnopqrstuvwxyzäöñüà"
);
/** The extension table — each of these costs two septets (ESC + char). */
const GSM7_EXTENDED = new Set("\f^{}\\[~]|€");

/**
 * Re-exported from the model so callers have one name for the encoding. The
 * label matches Phase 4.1 §4 ("UCS-2"), which is what gateways call it.
 */
export type MessageEncoding = USSDEncoding;

export interface CharStats {
  chars: number;
  encoding: MessageEncoding;
  segments: number;
}

// A single message fits more than one part of a concatenated message, because
// concatenation spends space on the UDH.
const GSM7_SINGLE = 160;
const GSM7_CONCATENATED = 153;
const UNICODE_SINGLE = 70;
const UNICODE_CONCATENATED = 67;

/** True when `text` needs UCS-2 because some character is outside GSM-7. */
export function requiresUnicode(text: string): boolean {
  return Array.from(text).some((ch) => !GSM7_BASIC.has(ch) && !GSM7_EXTENDED.has(ch));
}

/**
 * Size `text` for transport.
 *
 * `encoding` forces the billing model the project configured for a language
 * (Phase 4.1 §5). Left out, it is detected from the text — but note that a
 * language configured as UCS-2 is still counted as UCS-2 even when a given
 * screen happens to be pure ASCII, because the gateway bills the session's
 * encoding, not the luckiest screen in it.
 */
export function countChars(text: string, encoding?: MessageEncoding): CharStats {
  const unicode = encoding ? encoding === "UCS-2" : requiresUnicode(text);

  let chars = 0;
  for (const ch of text) {
    // UCS-2 is billed per UTF-16 unit, so astral characters count double.
    if (unicode) chars += ch.length;
    else chars += GSM7_EXTENDED.has(ch) ? 2 : 1;
  }

  const single = unicode ? UNICODE_SINGLE : GSM7_SINGLE;
  const concatenated = unicode ? UNICODE_CONCATENATED : GSM7_CONCATENATED;
  const segments = chars <= single ? 1 : Math.ceil(chars / concatenated);
  return { chars, encoding: unicode ? "UCS-2" : "GSM-7", segments };
}

/**
 * All visible text of a phone screen, as the gateway would send it: the title,
 * every line *with its option number*, and the input prompt. The numbering is
 * billed too, so "1. Send Money" is 13 characters, not 10.
 */
export function screenText(screen: USScreen): string {
  const parts: string[] = [];
  let n = screen.start;
  for (const l of screen.lines) {
    parts.push(renderedLineText(l, n));
    if (l.type === "item") n += 1;
  }
  if (screen.input && screen.input.type !== "none" && screen.input.prompt) {
    parts.push(screen.input.prompt);
  }
  return parts.join(" ");
}

export function screenCharStats(screen: USScreen, encoding?: MessageEncoding): CharStats {
  return countChars(screenText(screen), encoding);
}

export interface ScreenCharInfo extends CharStats {
  limit: number;
  over: boolean;
}

export function screenCharInfo(
  screen: USScreen,
  limit: number,
  encoding?: MessageEncoding
): ScreenCharInfo {
  const stats = screenCharStats(screen, encoding);
  return { ...stats, limit, over: stats.chars > limit };
}