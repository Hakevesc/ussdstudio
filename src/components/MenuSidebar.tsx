/**
 * components/MenuSidebar.tsx
 * Left panel: project title, screen title box, paste list, footer codes,
 * settings, screen navigator, and flow health.
 */
import { useState } from "react";
import { useProjectStore } from "../store/useProjectStore";
import { FooterCodes } from "./FooterCodes";
import { ChevronLeftIcon, SmartphoneIcon } from "./icons";
import { PasteBox } from "./PasteBox";
import { ScreenNavigator } from "./ScreenNavigator";
import { SettingsPanel } from "./SettingsPanel";
import { TitleBox } from "./TitleBox";
import { ValidationPanel } from "./ValidationPanel";

export function MenuSidebar() {
  const advanced = useProjectStore((s) => s.uiMode === "advanced");
  const projectTitle = useProjectStore((s) => s.project.title);
  const setProjectTitle = useProjectStore((s) => s.setProjectTitle);
  const menuOpen = useProjectStore((s) => s.menuOpen);
  const toggleMenu = useProjectStore((s) => s.toggleMenu);

  const [titleDraft, setTitleDraft] = useState(projectTitle);

  // Keep draft in sync when project changes externally (load / new)
  if (titleDraft !== projectTitle && document.activeElement?.classList.contains("project-title") === false) {
    setTitleDraft(projectTitle);
  }

  return (
    <div id="menu">
      {/* App brand + collapse toggle pinned to the top of the left rail */}
      <div className="menu-head">
        <SmartphoneIcon size={18} style={{ color: "var(--brand)", flexShrink: 0 }} />
        <span className="brand">USSD Studio</span>
        <button
          className="rail-toggle red"
          style={{ marginLeft: "auto" }}
          onClick={toggleMenu}
          title={menuOpen ? "Hide the left panel" : "Show the left panel"}
          aria-pressed={menuOpen}
        >
          <ChevronLeftIcon size={16} />
        </button>
      </div>

      {/* Scrollable region — all panels */}
      <div className="menu-scroll">
        <div className="editor-group">
          <div className="titleWrap">
            <p>Slide title</p>
            <input
              id="slideTitle"
              className="project-title"
              value={titleDraft}
              placeholder="Project title"
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => setProjectTitle(titleDraft)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
            />
          </div>
          <TitleBox />
          <PasteBox />
          <FooterCodes />
        </div>
        <SettingsPanel />
        {advanced && <ScreenNavigator />}
        <ValidationPanel />
      </div>
    </div>
  );
}