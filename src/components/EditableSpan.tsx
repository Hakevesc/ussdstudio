/**
 * components/EditableSpan.tsx
 * A contentEditable span that commits its text on blur and commits on
 * Enter. The DOM text is kept in sync imperatively so React never resets
 * the caret mid-edit.
 */
import { useLayoutEffect, useRef } from "react";

interface EditableSpanProps {
  className?: string;
  value: string;
  editable: boolean;
  /** Strip a leading "12." numbering prefix on commit (menu item lines). */
  stripNumberPrefix?: boolean;
  onCommit: (text: string) => void;
}

export function EditableSpan({
  className = "",
  value,
  editable,
  stripNumberPrefix = false,
  onCommit,
}: EditableSpanProps) {
  const ref = useRef<HTMLSpanElement>(null);

  // Layout, not passive: the span renders empty and gets its text here, and
  // the grid measures every card to scale it. A child's layout effect runs
  // before its parent's, so the text is in the DOM before that measurement —
  // with a passive effect the card was sized while still blank, then filled
  // with text that no longer fit.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.textContent !== value) el.textContent = value;
  }, [value]);

  if (!editable) {
    return <span className={className}>{value}</span>;
  }

  return (
    <span
      ref={ref}
      className={className}
      contentEditable
      suppressContentEditableWarning
      onBlur={(e) => {
        let v = e.currentTarget.textContent ?? "";
        if (stripNumberPrefix) v = v.replace(/^\d+\.\s*/, "");
        onCommit(v);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}