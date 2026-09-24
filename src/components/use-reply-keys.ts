/**
 * components/use-reply-keys.ts
 * Shared reply-entry wiring for the simulator handsets.
 *
 * Both the feature phone and the smartphone type into the same pending reply
 * and accept the desktop keyboard; only the chrome around them differs. The
 * rules live in core/keypad — this hook just owns the clock and the flash.
 */
import { useRef, useState } from "react";
import type React from "react";
import type { USScreen } from "../models/types";
import {
  MULTITAP_MS,
  emptyKeypad,
  keyFromKeyboard,
  pressClear,
  pressKey,
  type KeypadMode,
  type KeypadState,
} from "../core/keypad";

interface ReplyKeysOptions {
  screen: USScreen;
  draft: string;
  onDraftChange: (v: string) => void;
  onSend: () => void;
  onCancel: () => void;
  /**
   * Feature phones cycle letters with multi-tap; a touchscreen keyboard types
   * the character it shows, so it opts out.
   */
  multiTap: boolean;
}

export interface ReplyKeys {
  /** Text-entry screens accept letters; everything else is numeric. */
  mode: KeypadMode;
  /** PIN screens print dots instead of the digits. */
  masked: boolean;
  /** What the display should show for the reply so far. */
  shown: string;
  /** Key currently lit, for press feedback. */
  flash: string | null;
  press: (key: string) => void;
  /** Types a character verbatim — touch keyboards and letter keys. */
  typeChar: (ch: string) => void;
  clear: () => void;
  send: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
}

export function useReplyKeys({
  screen,
  draft,
  onDraftChange,
  onSend,
  onCancel,
  multiTap,
}: ReplyKeysOptions): ReplyKeys {
  const tap = useRef<KeypadState>(emptyKeypad());
  const tapAt = useRef(0);
  const [flash, setFlash] = useState<string | null>(null);

  const masked = screen.input.type === "pin";
  // A menu choice is a number even when the screen declares no typed input.
  const mode: KeypadMode = screen.input.type === "text" ? "text" : "numeric";

  // Keep the tap buffer in step when the parent clears the draft after a send.
  if (tap.current.text !== draft) tap.current = { ...tap.current, text: draft };

  const lit = (key: string) => {
    setFlash(key);
    window.setTimeout(() => setFlash((f) => (f === key ? null : f)), 110);
  };

  const press = (key: string) => {
    const withinWindow = multiTap && Date.now() - tapAt.current < MULTITAP_MS;
    tapAt.current = Date.now();
    tap.current = pressKey(tap.current, key, multiTap ? mode : "numeric", withinWindow);
    onDraftChange(tap.current.text);
    lit(key);
  };

  const typeChar = (ch: string) => {
    tapAt.current = 0;
    tap.current = { text: tap.current.text + ch, pendingKey: null, tapIndex: 0 };
    onDraftChange(tap.current.text);
    lit(ch);
  };

  const clear = () => {
    tap.current = pressClear(tap.current);
    tapAt.current = 0;
    onDraftChange(tap.current.text);
  };

  const send = () => {
    tapAt.current = 0;
    onSend();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Enter") {
      e.preventDefault();
      send();
      return;
    }
    if (e.key === "Backspace") {
      e.preventDefault();
      clear();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
      return;
    }
    const digit = keyFromKeyboard(e.key);
    if (digit) {
      e.preventDefault();
      press(digit);
      return;
    }
    // Letters type themselves rather than going through multi-tap.
    if (mode === "text" && e.key.length === 1 && /[A-Za-z .,'-]/.test(e.key)) {
      e.preventDefault();
      typeChar(e.key);
    }
  };

  return {
    mode,
    masked,
    shown: masked ? "•".repeat(draft.length) : draft,
    flash,
    press,
    typeChar,
    clear,
    send,
    onKeyDown,
  };
}
