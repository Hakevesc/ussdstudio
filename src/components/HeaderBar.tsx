/**
 * components/HeaderBar.tsx
 * Project management bar: New / Save / Export JSON / Import JSON, the saved
 * project list, and the autosave status indicator.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type React from "react";
import type { USSDProject } from "../models/types";
import { normalizeProject } from "../models/types";
import { EXPORT_MENU, exportCurrentProject, type ExportFormat } from "../export";
import { downloadBlob, slugify } from "../export/download";
import { listProjects, saveProject } from "../storage/project-storage";
import { shortShareLinkFor } from "../storage/share-link";
import { readPptxSlides } from "../import/pptx-reader";
import { journeyFromSlides } from "../import/pptx-journey";
import { TEMPLATES, projectFromTemplate } from "../templates";
import { ImportReview } from "./ImportReview";
import { VideoDialog } from "./VideoDialog";
import { type ViewMode, useProjectStore } from "../store/useProjectStore";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  DownloadIcon,
  FilePlusIcon,
  FileTextIcon,
  FolderOpenIcon,
  GitBranchIcon,
  LinkIcon,
  LayoutGridIcon,
  MoonIcon,
  PlayIcon,
  RedoIcon,
  SaveIcon,
  SunIcon,
  UndoIcon,
  UploadIcon,
  type IconProps,
} from "./icons";

const VIEWS: Array<{ id: ViewMode; label: string; Icon: (p: IconProps) => React.ReactElement }> = [
  { id: "screens", label: "Screens", Icon: LayoutGridIcon },
  { id: "flow", label: "Flow", Icon: GitBranchIcon },
  { id: "sim", label: "Run", Icon: PlayIcon },
];

export function HeaderBar() {
  const project = useProjectStore((s) => s.project);
  const saveState = useProjectStore((s) => s.saveState);
  const view = useProjectStore((s) => s.view);
  const newProject = useProjectStore((s) => s.newProject);
  const loadProject = useProjectStore((s) => s.loadProject);
  const settings = useProjectStore((s) => s.project.settings);
  const setSpecVersion = useProjectStore((s) => s.setSpecVersion);
  const setView = useProjectStore((s) => s.setView);
  const uiMode = useProjectStore((s) => s.uiMode);
  const theme = useProjectStore((s) => s.theme);
  const setTheme = useProjectStore((s) => s.setTheme);
  const setUiMode = useProjectStore((s) => s.setUiMode);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const undoStack = useProjectStore((s) => s.undoStack);
  const redoStack = useProjectStore((s) => s.redoStack);
  const advanced = uiMode === "advanced";

  const [titleDraft, setTitleDraft] = useState(project.title);
  const [projects, setProjects] = useState<USSDProject[]>([]);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [openSavedSubmenu, setOpenSavedSubmenu] = useState(false);
  const [dlOpen, setDlOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileMenuRef = useRef<HTMLDivElement>(null);
  const dlMenuRef = useRef<HTMLDivElement>(null);

  const groups = advanced ? EXPORT_MENU : EXPORT_MENU.filter((g) => g.group === "Presentation");

  const runExport = async (format: ExportFormat) => {
    setDlOpen(false);
    if (format === "video") {
      setVideoOpen(true);
      return;
    }
    setBusy(true);
    try {
      await exportCurrentProject(format);
    } catch (err) {
      console.error("Export failed:", err);
      alert("Export failed: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    setTitleDraft(project.title);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshList = async () => {
    setProjects(await listProjects());
  };

  useEffect(() => {
    void refreshList();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (fileMenuRef.current && !fileMenuRef.current.contains(e.target as Node)) {
        setFileMenuOpen(false);
        setOpenSavedSubmenu(false);
      }
      if (dlMenuRef.current && !dlMenuRef.current.contains(e.target as Node)) {
        setDlOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const statusText =
    saveState === "saving" ? "Saving…" : saveState === "dirty" ? "Unsaved changes" : "Saved";

  /** New projects start untitled; the user names them in the Slide title field. */
  const doNew = () => {
    newProject("");
    void refreshList();
  };

  const doSave = async () => {
    await saveProject(useProjectStore.getState().project);
    useProjectStore.getState().markSaved();
    void refreshList();
  };

  const doExportJson = () => {
    const p = useProjectStore.getState().project;
    downloadBlob(
      new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }),
      slugify(p.title, "project") + ".ussd.json"
    );
  };

  const [linkCopied, setLinkCopied] = useState(false);
  const doCopyShareLink = async () => {
    const url = await shortShareLinkFor(useProjectStore.getState().project);
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      // Clipboard access can be refused; let the user copy it by hand instead.
      prompt("Copy this link to share the project:", url);
    }
  };

  const pptRef = useRef<HTMLInputElement>(null);
  const [openTemplates, setOpenTemplates] = useState(false);
  const [review, setReview] = useState<{ project: USSDProject; source: string } | null>(null);

  /** Opens a project as the current one and saves it, so it is in the saved list at once. */
  const openAsNew = async (p: USSDProject) => {
    await saveProject(p);
    loadProject(p);
    void refreshList();
  };

  const onImportPptx = async (file: File) => {
    try {
      const project = journeyFromSlides(await readPptxSlides(file));
      if (!project.screens.length) {
        alert("No USSD screens were found in that deck. Screens need numbered options (1. …) or an answer line (____).");
        return;
      }
      setReview({ project, source: file.name });
    } catch (err) {
      console.error(err);
      alert("Could not read that file. Is it a PowerPoint (.pptx) deck?");
    }
  };

  const onImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const imported = normalizeProject(parsed);
      if (!imported) {
        alert("Not a valid USSD Studio project file (expected a supported ussd-project version).");
        return;
      }
      loadProject(imported);
      void refreshList();
    } catch {
      alert("Could not read that file. Is it valid JSON?");
    }
  };

  return (
    <div className="toolbar">
      {/* Top Left Tools: Undo | Redo | File | Download | Spec v | Saved */}
      <div className="tb-left-tools">
        <button className="tb-btn histBtn" title="Undo" disabled={!undoStack.length} onClick={undo}>
          <UndoIcon size={14} />
          Undo
        </button>
        <button className="tb-btn histBtn" title="Redo" disabled={!redoStack.length} onClick={redo}>
          <RedoIcon size={14} />
          Redo
        </button>

        <div className="file-menu-wrap" ref={fileMenuRef}>
          <button
            className={"tb-btn" + (fileMenuOpen ? " active" : "")}
            onClick={() => setFileMenuOpen((prev) => !prev)}
          >
            File
            <ChevronDownIcon size={12} />
          </button>

          {fileMenuOpen && (
            <div className="file-dropdown-menu">
              <button
                className="file-dropdown-item"
                onClick={() => {
                  setFileMenuOpen(false);
                  setOpenSavedSubmenu(false);
                  void doNew();
                }}
              >
                <FilePlusIcon size={14} />
                New
              </button>

              <div
                className="file-submenu-wrap"
                onMouseEnter={() => setOpenTemplates(true)}
                onMouseLeave={() => setOpenTemplates(false)}
              >
                <button className={"file-dropdown-item has-submenu" + (openTemplates ? " active" : "")}>
                  <LayoutGridIcon size={14} />
                  New from template
                  <span className="submenu-arrow">›</span>
                </button>
                {openTemplates && (
                  <div className="file-submenu-flyout">
                    {TEMPLATES.map((t) => (
                      <button
                        key={t.id}
                        className="file-dropdown-item template-item"
                        title={t.description}
                        onClick={() => {
                          setFileMenuOpen(false);
                          setOpenTemplates(false);
                          const p = projectFromTemplate(t.id);
                          if (p) void openAsNew(p);
                        }}
                      >
                        <span>{t.name}</span>
                        <small>{t.description}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div
                className="file-submenu-wrap"
                onMouseEnter={() => {
                  void refreshList();
                  setOpenSavedSubmenu(true);
                }}
                onMouseLeave={() => setOpenSavedSubmenu(false)}
              >
                <button
                  className={"file-dropdown-item has-submenu" + (openSavedSubmenu ? " active" : "")}
                >
                  <FolderOpenIcon size={14} />
                  Open saved project
                  <span className="submenu-arrow">›</span>
                </button>

                {openSavedSubmenu && (
                  <div className="file-submenu-flyout">
                    {projects.length === 0 ? (
                      <div className="file-dropdown-empty">No saved projects</div>
                    ) : (
                      projects.map((p) => (
                        <button
                          key={p.id}
                          className="file-dropdown-item"
                          onClick={() => {
                            setFileMenuOpen(false);
                            setOpenSavedSubmenu(false);
                            loadProject(p);
                          }}
                        >
                          {p.title}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              <button
                className="file-dropdown-item"
                onClick={() => {
                  setFileMenuOpen(false);
                  setOpenSavedSubmenu(false);
                  void doSave();
                }}
              >
                <SaveIcon size={14} />
                Save
              </button>
              <button
                className="file-dropdown-item"
                onClick={() => {
                  setFileMenuOpen(false);
                  setOpenSavedSubmenu(false);
                  doExportJson();
                }}
              >
                <DownloadIcon size={14} />
                Export
              </button>
              <button
                className="file-dropdown-item"
                onClick={() => {
                  setFileMenuOpen(false);
                  setOpenSavedSubmenu(false);
                  fileRef.current?.click();
                }}
              >
                <UploadIcon size={14} />
                Import
              </button>
              <button
                className="file-dropdown-item"
                title="Turn a PowerPoint USSD journey into a project"
                onClick={() => {
                  setFileMenuOpen(false);
                  setOpenSavedSubmenu(false);
                  pptRef.current?.click();
                }}
              >
                <FileTextIcon size={14} />
                Import PowerPoint journey
              </button>
              <button
                className="file-dropdown-item"
                title="Copy a link that opens a copy of this project"
                onClick={() => {
                  setFileMenuOpen(false);
                  setOpenSavedSubmenu(false);
                  void doCopyShareLink();
                }}
              >
                <LinkIcon size={14} />
                Copy share link
              </button>
            </div>
          )}
        </div>

        {/* Download Menu Dropdown */}
        <div className="file-menu-wrap" ref={dlMenuRef}>
          <button
            className="tb-btn accent-blue"
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              setDlOpen((v) => !v);
            }}
          >
            <DownloadIcon size={14} />
            Download
            <ChevronDownIcon size={12} />
          </button>
          {dlOpen && (
            <div className="dl-grid-menu" onClick={(e) => e.stopPropagation()}>
              {groups.map((section) => (
                <div key={section.group} className="dlgroup">
                  <p className="dlgroup-title">{section.group}</p>
                  {section.items.map((o) => (
                    <button key={o.format} className="dlopt" onClick={() => void runExport(o.format)}>
                      {o.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <input
          ref={pptRef}
          type="file"
          accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImportPptx(f);
            e.target.value = "";
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onImportFile(f);
            e.target.value = "";
          }}
        />

        <div className="spec-version-wrap" title="Spec version (stamped on generated documentation)">
          <span className="spec-version-lbl">Spec v:</span>
          <input
            type="number"
            step="0.1"
            min="0.1"
            className="spec-version-input"
            value={settings.specVersion ?? "1.0"}
            onChange={(e) => setSpecVersion(e.target.value)}
          />
        </div>

        <span className={"status " + saveState}>
          {saveState === "saved" && <CheckIcon size={13} />}
          {saveState === "saving" && <ClockIcon size={13} />}
          {linkCopied ? "Link copied" : statusText}
        </span>
      </div>

      {/* Middle: View Tabs (Screens | Flow | Run) + Theme + Lite/Advanced */}
      <div className="tb-mid-zone">
        {advanced && (
          <div className="view-tabs">
            {VIEWS.map(({ id, label, Icon }) => (
              <button
                key={id}
                className={view === id ? "active" : ""}
                onClick={() => setView(id)}
                title={label}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>
        )}
        <div className="mode-switch theme-switch" title="Switch between the dark and light interface">
          {(["dark", "light"] as const).map((t) => (
            <button
              key={t}
              className={(theme === t ? "active " : "") + t}
              onClick={() => setTheme(t)}
              aria-label={t === "dark" ? "Dark interface" : "Light interface"}
            >
              {t === "dark" ? (
                <MoonIcon size={14} filled={theme === "dark"} />
              ) : (
                <SunIcon size={14} filled={theme === "light"} />
              )}
            </button>
          ))}
        </div>
        <div className="mode-switch" title="Lite hides the flow, simulator, QA and developer exports">
          {(["lite", "advanced"] as const).map((m) => (
            <button key={m} className={uiMode === m ? "active" : ""} onClick={() => setUiMode(m)}>
              {m === "lite" ? "Lite" : "Advanced"}
            </button>
          ))}
        </div>
      </div>
      {videoOpen &&
        createPortal(<VideoDialog project={project} onClose={() => setVideoOpen(false)} />, document.body)}
      {review &&
        createPortal(
          <ImportReview
            project={review.project}
            source={review.source}
            onCancel={() => setReview(null)}
            onConfirm={(p) => {
              setReview(null);
              void openAsNew(p);
            }}
          />,
          document.body
        )}
    </div>
  );
}