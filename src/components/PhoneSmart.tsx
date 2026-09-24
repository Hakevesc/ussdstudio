/**
 * components/PhoneSmart.tsx
 * The smartphone handset for the classic simulator view: the flow renders as
 * the system USSD dialog over a phone home screen, and the reply is typed on
 * the on-screen keyboard — numeric pad for numbers, QWERTY for text — or from
 * the desktop keyboard.
 *
 * Entry rules are shared with the feature phone via use-reply-keys; a touch
 * keyboard types the character it shows, so multi-tap is off here.
 */
import { useEffect, useRef, useState } from "react";
import type { USScreen } from "../models/types";
import { displayLines } from "../core/ussd-engine";
import { useReplyKeys } from "./use-reply-keys";
import { BatteryIcon, DeleteIcon, SignalIcon, WifiIcon } from "./icons";

interface PhoneSmartProps {
  screen: USScreen;
  ussdCode: string;
  carrier: string;
  error?: string;
  draft: string;
  onDraftChange: (v: string) => void;
  onSend: () => void;
  onCancel: () => void;
}

/** Dialer-style pad for numeric replies (menu picks, PINs, amounts). */
const PAD = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

/** QWERTY rows for text replies. */
const QWERTY = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

export function PhoneSmart({
  screen,
  ussdCode,
  carrier: _carrier,
  error,
  draft,
  onDraftChange,
  onSend,
  onCancel,
}: PhoneSmartProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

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
      className="sp"
      ref={bodyRef}
      tabIndex={0}
      onKeyDown={keys.onKeyDown}
      role="application"
      aria-label="USSD smartphone"
    >
      <div className="sp-screen">
        {/* Status Bar */}
        <div className="sp-statusbar">
          <span>{time || "11:11"}</span>
          <div className="sp-status-right">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
              <path d="M2 22h20V2z" />
            </svg>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
              <path d="M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3c-1.65-1.66-4.34-1.66-6 0zm-4-4l2 2c2.76-2.76 7.24-2.76 10 0l2-2C15.14 9.14 8.87 9.14 5 13z" />
            </svg>
            <div className="sp-batt-wrap">
              <span>23%</span>
              <div className="sp-batt-box">
                <div className="sp-batt-level" />
              </div>
            </div>
          </div>
        </div>

        {/* Screen Content Area */}
        <div className="sp-content">
          <div className="sp-card" role="dialog" aria-label={"USSD " + ussdCode}>
            <div className="sp-list">
              {lines.map((l, i) => (
                <p key={i} className={l.type === "title" ? "title" : ""}>
                  {l.text}
                </p>
              ))}
            </div>

            <div className="sp-input">
              <span className="sp-input-text">{keys.shown}</span>
              <div className="sp-cursor" />
            </div>
            {error && <p className="sp-error">{error}</p>}

            <div className="sp-actions">
              <button onClick={onCancel}>Cancel</button>
              <div className="sp-divider" />
              <button onClick={keys.send}>Send</button>
            </div>
          </div>
        </div>

        {/* All-Black Ethiopian Style Keyboard */}
        <div className="sp-keyboard">
          <div className="sp-kb-row">
            {["#", "(", ")", "-", "_"].map((k) => (
              <button key={k} className="sp-key" onClick={() => keys.typeChar(k)}>
                {k}
              </button>
            ))}
            {["1", "2", "3"].map((k) => (
              <button key={k} className="sp-key number" onClick={() => keys.press(k)}>
                {k}
              </button>
            ))}
            <button className="sp-key" onClick={() => keys.typeChar("?")}>
              ?
            </button>
          </div>

          <div className="sp-kb-row">
            {["@", "&", "$", "=", "+"].map((k) => (
              <button key={k} className="sp-key" onClick={() => keys.typeChar(k)}>
                {k}
              </button>
            ))}
            {["4", "5", "6"].map((k) => (
              <button key={k} className="sp-key number" onClick={() => keys.press(k)}>
                {k}
              </button>
            ))}
            <button className="sp-key" onClick={() => keys.typeChar("!")}>
              !
            </button>
          </div>

          <div className="sp-kb-row">
            <button className="sp-key wide" onClick={() => keys.typeChar("<")}>
              %&lt;&gt;
            </button>
            {["'", ";", ":", "/"].map((k) => (
              <button key={k} className="sp-key" onClick={() => keys.typeChar(k)}>
                {k}
              </button>
            ))}
            {["7", "8", "9"].map((k) => (
              <button key={k} className="sp-key number" onClick={() => keys.press(k)}>
                {k}
              </button>
            ))}
            <button className="sp-key action delete" onClick={keys.clear} title="Delete">
              ⌫
            </button>
          </div>

          <div className="sp-kb-row">
            <button className="sp-key lang-switch">E/λ</button>
            <button className="sp-key" onClick={() => keys.typeChar('"')}>
              "
            </button>
            <button className="sp-key space" onClick={() => keys.typeChar(" ")}>
              __
            </button>
            <button className="sp-key" onClick={() => keys.press("*")}>
              *
            </button>
            <button className="sp-key" onClick={() => keys.typeChar(",")}>
              ,
            </button>
            <button className="sp-key number" onClick={() => keys.press("0")}>
              0
            </button>
            <button className="sp-key" onClick={() => keys.typeChar(".")}>
              .
            </button>
            <button className="sp-key action" onClick={keys.send} title="Send">
              ↵
            </button>
          </div>
          {/* Home Indicator */}
          <div className="sp-home-indicator" />
        </div>
      </div>
    </div>
  );
}
