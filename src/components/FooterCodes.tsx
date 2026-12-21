/**
 * components/FooterCodes.tsx
 * One-click footer/nav line buttons + Flow Step Description toggle & field.
 */
import { useEffect, useState } from "react";
import type { USSDLine } from "../models/types";
import { useProjectStore } from "../store/useProjectStore";
import { navOf, nextRowText } from "../core/nav-codes";
import { navRowTexts } from "../core/pagination";
import { FileTextIcon, TrashIcon } from "./icons";

export function FooterCodes() {
  const addLines = useProjectStore((s) => s.addLines);
  const currentScreenId = useProjectStore((s) => s.currentScreenId);
  const screens = useProjectStore((s) => s.project.screens);
  const rowsPerSlide = useProjectStore((s) => s.project.settings.rowsPerSlide);
  const setScreenDescription = useProjectStore((s) => s.setScreenDescription);
  const nav = useProjectStore((s) => navOf(s.project));
  const text = navRowTexts(nav);

  const screen = screens.find((s) => s.id === currentScreenId);
  const hasDescription = Boolean(screen?.description && screen.description.trim() !== "");
  const [open, setOpen] = useState(hasDescription);
  const [descDraft, setDescDraft] = useState(screen?.description || "");

  useEffect(() => {
    setDescDraft(screen?.description || "");
    setOpen(Boolean(screen?.description && screen.description.trim() !== ""));
  }, [currentScreenId, screen?.description]);

  const add = (line: USSDLine) => () => addLines([line]);

  const handleAddClick = () => {
    setOpen(true);
    // If no description exists yet, initialize it so the box shows up on canvas
    if (!descDraft) {
      const initialText = "";
      setDescDraft(initialText);
      if (currentScreenId) {
        setScreenDescription(currentScreenId, initialText);
      }
    }
  };

  const handleRemoveClick = () => {
    setDescDraft("");
    setOpen(false);
    if (currentScreenId) {
      setScreenDescription(currentScreenId, "");
    }
  };

  return (
    <div className="footWrap">
      <p className="footLbl">Footer / Nav Codes</p>
      <div className="footRow">
        {/* Codes and names come from Settings → Navigation codes. */}
        <button className="dark" title="Add a Back row" onClick={add({ type: "star", text: text.back })}>
          {text.back}
        </button>
        <button className="dark" title="Add a Home row" onClick={add({ type: "star", text: text.home })}>
          {text.home}
        </button>
        <button className="dark" title="Add a Next page row" onClick={add({ type: "next", text: text.next })}>
          {nextRowText(text.next, nav)}
        </button>
      </div>

      {rowsPerSlide === 1 && (
        <div className="step-desc-toggle-wrap" style={{ marginTop: 10 }}>
          <div className="step-desc-btn-row">
            <button
              className="step-desc-btn"
              onClick={handleAddClick}
              title="Add or edit flow step description"
            >
              <FileTextIcon size={14} />
              + Flow Step Description
            </button>

            {(open || hasDescription) && (
              <button
                className="step-desc-remove-btn"
                onClick={handleRemoveClick}
                title="Remove flow description for this step"
              >
                <TrashIcon size={14} />
                Remove Flow Description
              </button>
            )}
          </div>

          {(open || hasDescription) && (
            <div className="step-desc-field" style={{ marginTop: 8 }}>
              <textarea
                id="stepDescText"
                className="step-desc-input"
                rows={3}
                placeholder="e.g. Step 1: User dials code, views main menu and enters choice..."
                value={descDraft}
                onChange={(e) => {
                  const text = e.target.value;
                  setDescDraft(text);
                  if (currentScreenId) {
                    setScreenDescription(currentScreenId, text);
                  }
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}