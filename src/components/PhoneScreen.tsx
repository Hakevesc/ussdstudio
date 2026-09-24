/**
 * components/PhoneScreen.tsx
 * Renders one phone mockup: title/item/footer lines, a dotted input line,
 * and Cancel/Send actions. Option lines show their running number, a link
 * indicator, and can be clicked to open their properties.
 */
import type { ScreenActions, USScreen } from "../models/types";
import { NEXT_OPTION_NUMBER } from "../core/character-count";
import { EditableSpan } from "./EditableSpan";
import { LinkIcon } from "./icons";

interface PhoneScreenProps {
  screen: USScreen;
  active: boolean;
  editable: boolean;
  isEditing?: boolean;
  selectedLineIndex?: number | null;
  /** Show the link indicator on option lines (hidden in the simulator). */
  showLinks?: boolean;
  /** Fade a card that is not the one currently being edited. */
  dimmed?: boolean;
  /**
   * Whether one line may be edited. Rows the pagination engine generated (a
   * "Next" or "* Back" the author never typed) have nowhere to save an edit
   * to, so the grid marks them read-only.
   */
  isLineEditable?: (index: number) => boolean;
  onSelect?: () => void;
  onSelectLine?: (index: number) => void;
  onSetLineText?: (index: number, text: string) => void;
  onSetInput?: (prompt: string) => void;
  onSetActions?: (actions: ScreenActions) => void;
}

export function PhoneScreen({
  screen,
  active,
  editable,
  isEditing = false,
  selectedLineIndex = null,
  showLinks = true,
  dimmed = false,
  isLineEditable,
  onSelect,
  onSelectLine,
  onSetLineText,
  onSetInput,
  onSetActions,
}: PhoneScreenProps) {
  let n = screen.start;
  const lineEditable = editable && !!onSetLineText;
  const interactive = lineEditable && !!onSelectLine;
  // Shown as one badge on the phone's corner rather than an icon per row —
  // inside a shrunken grid card there is no room for a per-line indicator.
  const linkedCount = screen.lines.filter(
    (l) => (l.type === "item" || l.type === "next") && l.target
  ).length;

  return (
    <div
      className={"ussd" + (active ? " active" : "") + (isEditing ? " editing-mode" : "") + (dimmed ? " dimmed" : "")}
      onClick={(e) => {
        if (!onSelect) return;
        const t = e.target as HTMLElement;
        if (
          t === e.currentTarget ||
          t.classList.contains("card") ||
          t.classList.contains("spacer")
        ) {
          onSelect();
        }
      }}
    >
      {showLinks && linkedCount > 0 && (
        <span
          className="link-badge"
          title={
            linkedCount === 1
              ? "1 option routes to another screen"
              : linkedCount + " options route to other screens"
          }
        >
          <LinkIcon size={10} />
          {linkedCount}
        </span>
      )}
      <div className="card">
        <div className="lines">
          {screen.lines.map((l, i) => {
            let numLabel: string | null = null;
            if (l.type === "item") {
              numLabel = String(n);
              n += 1;
            } else if (l.type === "next") {
              numLabel = String(NEXT_OPTION_NUMBER);
            }
            const selectable = interactive && (l.type === "item" || l.type === "next");
            const selected = selectedLineIndex === i;
            return (
              <div
                key={screen.id + ":" + i}
                className={
                  "linrow" +
                  (l.type === "title" ? " lt" : "") +
                  (selected ? " selected" : "")
                }
                onClick={(e) => {
                  if (!selectable) return;
                  e.stopPropagation();
                  onSelectLine?.(i);
                }}
              >
                {numLabel && <span className="lnum">{numLabel}.</span>}
                <EditableSpan
                  className="line"
                  value={l.text}
                  editable={lineEditable && (isLineEditable ? isLineEditable(i) : true)}
                  onCommit={(v) => onSetLineText?.(i, v)}
                />
              </div>
            );
          })}
        </div>
        <div className="spacer" />
        <div className="inputline">
          <EditableSpan
            className="resp"
            value={screen.input.prompt}
            editable={!!onSetInput}
            onCommit={(v) => onSetInput?.(v)}
          />
          <div className="cursor" />
        </div>
        <div className="actions">
          <EditableSpan
            className="action-label"
            value={screen.actions.cancel}
            editable={!!onSetActions}
            onCommit={(v) => onSetActions?.({ cancel: v, send: screen.actions.send })}
          />
          <EditableSpan
            className="action-label"
            value={screen.actions.send}
            editable={!!onSetActions}
            onCommit={(v) => onSetActions?.({ cancel: screen.actions.cancel, send: v })}
          />
        </div>
      </div>
    </div>
  );
}