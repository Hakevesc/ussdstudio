/**
 * components/PhoneClassic.tsx
 * The feature-phone handset for the classic simulator view: the USSD dialogue
 * renders inside the device screen, and the reply is typed on the phone's own
 * keypad — on-screen, or from the desktop keyboard.
 *
 * Text replies use multi-tap (press 2 twice for "b"); numeric replies type
 * digits directly. Entry rules live in core/keypad via use-reply-keys.
 */
import { useEffect, useRef, useState } from "react";
import type { USScreen } from "../models/types";
import { displayLines } from "../core/ussd-engine";
import { useReplyKeys } from "./use-reply-keys";
import { BatteryIcon, PhoneIcon, PhoneOffIcon, SignalIcon } from "./icons";

interface PhoneClassicProps {
  screen: USScreen;
  ussdCode: string;
  carrier: string;
  error?: string;
  draft: string;
  onDraftChange: (v: string) => void;
  onSend: () => void;
  onCancel: () => void;
  onExit?: () => void;
}

/** Keypad rows as they sit on the handset. */
const ROWS: Array<Array<{ key: string; sub: string }>> = [
  [
    { key: "1", sub: "" },
    { key: "2", sub: "ABC" },
    { key: "3", sub: "DEF" },
  ],
  [
    { key: "4", sub: "GHI" },
    { key: "5", sub: "JKL" },
    { key: "6", sub: "MNO" },
  ],
  [
    { key: "7", sub: "PQRS" },
    { key: "8", sub: "TUV" },
    { key: "9", sub: "WXYZ" },
  ],
  [
    { key: "*", sub: "+" },
    { key: "0", sub: "␣" },
    { key: "#", sub: "" },
  ],
];

export function PhoneClassic({
  screen,
  ussdCode: _ussdCode,
  carrier = "SAFARICOM",
  error,
  draft,
  onDraftChange,
  onSend,
  onCancel,
  onExit,
}: PhoneClassicProps) {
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
    multiTap: true,
  });

  return (
    <div
      className="fp"
      ref={bodyRef}
      tabIndex={0}
      onKeyDown={keys.onKeyDown}
      role="application"
      aria-label="USSD feature phone"
    >
      <div className="fp-earpiece" />

      <div className="fp-screen">
        <div className="fp-statusbar">
          <SignalIcon size={11} />
          <span className="fp-carrier">{carrier || "SAFARICOM"}</span>
          <span className="fp-spacer" />
          <span>{time}</span>
          <BatteryIcon size={13} />
        </div>

        <div className="fp-dialog">
          <div className="fp-dialog-lines">
            {displayLines(screen).map((l, i) => (
              <p key={i} className={"fp-line" + (l.type === "title" ? " title" : "")}>
                {l.text}
              </p>
            ))}
          </div>

          <div className="fp-reply">
            <span className="fp-reply-label">Reply:</span>
            <span className="fp-reply-text">
              {keys.shown}
              <i className="fp-caret" />
            </span>
          </div>
          {error && <p className="fp-error">{error}</p>}
        </div>

        <div className="fp-softbar">
          <span>Select</span>
          <span />
          <span>Back</span>
        </div>
      </div>

      <div className="fp-keys">
        <div className="fp-nav-grid">
          <div className="fp-nav-col">
            <button className="fp-soft" onClick={onCancel} title="Left soft key — Select">
              <span className="fp-soft-line" />
            </button>
            <button className="fp-call" onClick={keys.send} title="Call key — send reply">
              <PhoneIcon size={15} />
            </button>
          </div>

          <button className="fp-ok-tall" onClick={keys.send} title="Center D-pad key">
            <span className="fp-dpad-inner" />
          </button>

          <div className="fp-nav-col">
            <button className="fp-soft" onClick={keys.clear} title="Right soft key — Back">
              <span className="fp-soft-line" />
            </button>
            <button
              className="fp-end"
              onClick={() => (onExit ? onExit() : onCancel())}
              title="End key — end the USSD session"
            >
              <PhoneOffIcon size={15} />
            </button>
          </div>
        </div>

        {ROWS.map((row, ri) => (
          <div className="fp-keyrow" key={ri}>
            {row.map(({ key, sub }) => (
              <button
                key={key}
                className={"fp-key" + (keys.flash === key ? " lit" : "")}
                onClick={() => keys.press(key)}
                title={sub ? key + " (" + sub + ")" : key}
              >
                <b>{key}</b>
                <i>{sub}</i>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
