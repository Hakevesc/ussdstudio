/**
 * core/keypad.ts
 * Feature-phone keypad behaviour for the classic simulator view.
 *
 * Numeric replies (menu choices, PINs, amounts) append the digit straight
 * away. Text replies use ITU E.161 multi-tap: pressing 2 three times inside
 * the tap window walks a → b → c, while a pause or a different key commits
 * the character — the same way a real handset behaves.
 */

/** How long the same key keeps cycling before the character is committed. */
export const MULTITAP_MS = 900;

/** ITU E.161 letter groups; the digit itself is last in each cycle. */
export const KEYPAD_LETTERS: Record<string, string> = {
  "1": ".,?!1",
  "2": "abc2",
  "3": "def3",
  "4": "ghi4",
  "5": "jkl5",
  "6": "mno6",
  "7": "pqrs7",
  "8": "tuv8",
  "9": "wxyz9",
  "0": " 0",
};

/** Every key the handset exposes, in reading order. */
export const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"] as const;
export type KeypadKey = (typeof KEYPAD_KEYS)[number];

/** Text mode cycles letters; numeric mode types digits only. */
export type KeypadMode = "numeric" | "text";

export interface KeypadState {
  /** The reply as typed so far. */
  text: string;
  /** Key currently being multi-tapped, or null once committed. */
  pendingKey: string | null;
  /** How far through that key's letter cycle we are. */
  tapIndex: number;
}

export function emptyKeypad(text = ""): KeypadState {
  return { text, pendingKey: null, tapIndex: 0 };
}

/**
 * Applies one key press.
 *
 * `sameTapWindow` says whether this press landed inside MULTITAP_MS of the
 * previous one — the caller owns the clock so this stays pure and testable.
 */
export function pressKey(
  state: KeypadState,
  key: string,
  mode: KeypadMode,
  sameTapWindow = false
): KeypadState {
  const letters = KEYPAD_LETTERS[key];

  // Numeric replies — and *, # in any mode — are typed literally.
  if (mode === "numeric" || !letters) {
    return { text: state.text + key, pendingKey: null, tapIndex: 0 };
  }

  // Same key tapped again in time: replace the character being cycled.
  if (state.pendingKey === key && sameTapWindow && state.text.length > 0) {
    const next = (state.tapIndex + 1) % letters.length;
    return {
      text: state.text.slice(0, -1) + letters[next],
      pendingKey: key,
      tapIndex: next,
    };
  }

  return { text: state.text + letters[0], pendingKey: key, tapIndex: 0 };
}

/** The C / clear key: deletes one character and ends any pending cycle. */
export function pressClear(state: KeypadState): KeypadState {
  return { text: state.text.slice(0, -1), pendingKey: null, tapIndex: 0 };
}

/** Ends the multi-tap cycle without changing the text (pause, or send). */
export function commit(state: KeypadState): KeypadState {
  return { text: state.text, pendingKey: null, tapIndex: 0 };
}

/**
 * Maps a physical keyboard event key to a handset key, so the desktop
 * keyboard drives the same code path as the on-screen pad.
 */
export function keyFromKeyboard(eventKey: string): string | null {
  if (/^[0-9*#]$/.test(eventKey)) return eventKey;
  // Letters type themselves in text mode — mapped by the caller, not here.
  return null;
}
