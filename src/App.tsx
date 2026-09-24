/**
 * App.tsx
 * Application shell: toolbar, sidebar, center content (Screens grid or Flow
 * canvas), optional Properties rail, and fixed bottom navigation.
 */
import { useEffect } from "react";
import { BottomNav } from "./components/BottomNav";
import { EditableSpan } from "./components/EditableSpan";
import { FlowCanvas } from "./components/FlowCanvas";
import { HeaderBar } from "./components/HeaderBar";
import { MenuSidebar } from "./components/MenuSidebar";
import { PropertiesPanel } from "./components/PropertiesPanel";
import { ScreenGrid } from "./components/ScreenGrid";
import { Simulator } from "./components/Simulator";
import { ratioClass } from "./core/geometry";
import { useProjectStore } from "./store/useProjectStore";
import { ChevronLeftIcon, ChevronRightIcon } from "./components/icons";

/** Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redo (outside inputs). */
function useKeyboardShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName || "";
      if (/^(INPUT|TEXTAREA|SELECT)$/i.test(tag) || target?.isContentEditable) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        if (e.shiftKey) useProjectStore.getState().redo();
        else useProjectStore.getState().undo();
      } else if ((e.ctrlKey || e.metaKey) && k === "y") {
        e.preventDefault();
        useProjectStore.getState().redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export default function App() {
  useKeyboardShortcuts();

  const ratio = useProjectStore((s) => s.project.settings.ratio);
  const title = useProjectStore((s) => s.project.title);
  const setProjectTitle = useProjectStore((s) => s.setProjectTitle);
  const view = useProjectStore((s) => s.view);
  const menuOpen = useProjectStore((s) => s.menuOpen);
  const toggleMenu = useProjectStore((s) => s.toggleMenu);
  const propsOpen = useProjectStore((s) => s.propsOpen);
  const toggleProps = useProjectStore((s) => s.toggleProps);
  const theme = useProjectStore((s) => s.theme);

  // The palette hangs off the root element so every layer — including portals
  // and the export capture — sees the same tokens.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // The Properties rail only exists on the Screens view, so the grid must only
  // reserve a right column in that case. The shell is a CSS grid (see styles.css
  // .app / .g-left / .g-right) so the side rails span the full viewport height
  // while the toolbar and bottom nav occupy only the middle column. The rail
  // renders in Lite mode too so the Theme + Lite/Advanced switches stay usable.
  // Collapsed rails shrink to a thin strip (.g-left-collapsed / .g-right-collapsed)
  // so the panel is always one click away from coming back.
  const showProps = view === "screens" && propsOpen;

  return (
    <div
      className={
        "app " +
        ratioClass(ratio) +
        (view === "flow" ? " in-flow" : "") +
        (menuOpen ? " g-left" : " g-left-collapsed") +
        (view === "screens" ? (showProps ? " g-right" : " g-right-collapsed") : "")
      }
    >
      {menuOpen ? (
        <MenuSidebar />
      ) : (
        <button
          className="rail-collapsed rc-left"
          onClick={toggleMenu}
          title="Show the left panel"
          aria-pressed={false}
        >
          <ChevronRightIcon size={18} />
        </button>
      )}
      <HeaderBar />
      <div id="center" className={view === "screens" ? "" : "center-flow"}>
        {view === "screens" ? (
          <div id="frame">
            <div id="pageTitle">
              <EditableSpan
                className="pageTitleText"
                value={title}
                editable
                onCommit={setProjectTitle}
              />
            </div>
            <ScreenGrid />
          </div>
        ) : view === "flow" ? (
          <FlowCanvas />
        ) : (
          <Simulator />
        )}
      </div>
      {view === "screens" ? (
        showProps ? (
          <PropertiesPanel />
        ) : (
          <button
            className="rail-collapsed rc-right"
            onClick={toggleProps}
            title="Show the properties panel"
            aria-pressed={false}
          >
            <ChevronLeftIcon size={18} />
          </button>
        )
      ) : null}
      <BottomNav />
    </div>
  );
}