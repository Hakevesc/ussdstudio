/**
 * components/PasteBox.tsx
 * "Paste list choices" — one per line, at most 25 items, each no longer than
 * the project's Choice length setting. In normal mode pasted items are appended to the current
 * screen; in content mode they replace the current screen's items.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { USSDLine } from "../models/types";
import { titleOf } from "../core/character-count";
import { selectCurrentScreen, useProjectStore } from "../store/useProjectStore";
import { PlusIcon, XIcon } from "./icons";

const MAXITEMS = 25;

function parseChoices(src: string): string[] {
  return src
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function PasteBox() {
  const mode = useProjectStore((s) => s.mode);
  const addLines = useProjectStore((s) => s.addLines);
  const replaceItems = useProjectStore((s) => s.replaceItems);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const current = useProjectStore(selectCurrentScreen);
  const maxLen = useProjectStore((s) => s.project.settings.maxChoiceLength);

  const [text, setText] = useState("");
  const taRef = useRef<HTMLTextAreaElement>(null);

  // Edit Content works on the selected screen, so load that screen's list —
  // the user edits what is actually there instead of retyping it.
  useEffect(() => {
    if (mode !== "content") return;
    const items = (current?.lines ?? []).filter((l) => l.type === "item").map((l) => l.text);
    setText(items.join("\n"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, currentScreenId]);

  const choices = useMemo(() => parseChoices(text), [text]);
  const has = choices.length > 0;

  let err = "";
  if (has) {
    if (choices.length > MAXITEMS) err = "Too many choices (max " + MAXITEMS + ").";
    else if (choices.some((l) => l.length > maxLen))
      err = "Each choice max " + maxLen + " characters (change Choice length in Settings).";
  }

  const verb = mode === "content" ? "Update" : "Add";
  const msg = err
    ? err
    : has
      ? "Will " + verb + " " + choices.length + " numbered choice" + (choices.length > 1 ? "s" : "") + "."
      : "";

  const autoGrow = () => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = Math.min(ta.scrollHeight, 280) + "px";
  };

  useEffect(() => {
    autoGrow();
  }, [text]);

  const add = () => {
    if (err || !has) return;
    const items: USSDLine[] = choices.map((x) => ({
      type: "item",
      text: x.replace(/^\d+\.\s*/, ""),
    }));
    if (mode === "content") {
      replaceItems(items);
    } else {
      addLines(items);
      setText("");
    }
  };

  return (
    <div className="pasteWrap">
      <p>
        {mode === "content"
          ? "Editing “" + (titleOf(current ?? { lines: [] }) || "current screen") + "”"
          : "Paste list choices (one per line)"}
      </p>
      <textarea
        id="pasteText"
        ref={taRef}
        placeholder={"Besh\nTele Mins\nInternet"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div id="pasteMsg">{msg}</div>
      <button id="btnPasteAdd" disabled={err !== "" || !has} hidden={!has} onClick={add}>
        <PlusIcon size={14} />
        {verb} Numbered List
      </button>
      <button id="btnPasteClear" className="dark" hidden={!has} onClick={() => setText("")}>
        <XIcon size={14} />
        Clear
      </button>
    </div>
  );
}