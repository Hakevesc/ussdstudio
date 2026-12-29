/**
 * components/VideoDialog.tsx
 * Choose a video's shape and background, with the video itself playing as the
 * preview, then save it as an .mp4.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { USSDProject } from "../models/types";
import type { SimAction } from "../core/simulation";
import { walkActions, walkFlow, walkSlides } from "../core/walkthrough";
import { downloadBlob, slugify } from "../export/download";
import { buildVideo } from "../export/video";
import { videoAssets, type VideoAssets } from "../export/video-assets";
import { SIZES, drawFrame, timeline, type VideoLook, type VideoSize, type VideoTheme } from "../export/video-frame";
import { useProjectStore } from "../store/useProjectStore";
import { FlowPicker } from "./FlowPicker";
import { DownloadIcon, XIcon } from "./icons";

interface Props {
  project: USSDProject;
  /** A session taken in the Run view; without it the slides' path is used. */
  actions?: SimAction[];
  onClose: () => void;
}

const SIZE_OPTIONS: Array<{ id: VideoSize; label: string; hint: string }> = [
  { id: "16:9", label: "16:9", hint: "Landscape" },
  { id: "9:16", label: "9:16", hint: "Portrait" },
];
const THEME_OPTIONS: Array<{ id: VideoTheme; label: string }> = [
  { id: "red", label: "Red" },
  { id: "white", label: "White" },
];

const LOOK_KEY = "ussd-studio:video-look";

/**
 * The preview is drawn at about the size it is shown (twice over, for sharp
 * screens). Shrinking a full frame instead loses thin lines.
 */
const PREVIEW: Record<VideoSize, number> = { "16:9": 0.625, "9:16": 0.42 };

/** The look picked last time, so a series of videos matches. */
function savedLook(): VideoLook {
  const look: VideoLook = { size: "16:9", theme: "red" };
  try {
    const v = JSON.parse(localStorage.getItem(LOOK_KEY) ?? "{}") as Partial<VideoLook>;
    if (v.size === "9:16") look.size = v.size;
    if (v.theme === "white") look.theme = v.theme;
  } catch {
    // unreadable or blocked storage: start from the defaults
  }
  return look;
}

export function VideoDialog({ project, actions, onClose }: Props) {
  const [look, setLook] = useState(savedLook);
  const [assets, setAssets] = useState<VideoAssets | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // A session taken in Run is its own path; otherwise a flow is chosen here.
  const flows = actions ? undefined : project.flows;
  const activeFlowId = useProjectStore((s) => s.activeFlowId);
  const [flowId, setFlowId] = useState<string | null>(
    () => (flows?.find((f) => f.id === activeFlowId) ?? flows?.[0])?.id ?? null
  );
  const flow = flows?.find((f) => f.id === flowId);
  const title = flow?.name.trim() || project.title.trim() || "USSD flow";
  const steps = useMemo(
    () => (actions ? walkActions(project, actions) : flow ? walkFlow(project, flow) : walkSlides(project)),
    [project, actions, flow]
  );
  const line = useMemo(() => timeline(steps), [steps]);
  const making = progress !== null;
  const size = SIZES[look.size];

  useEffect(() => {
    videoAssets().then(setAssets, () => setError("The font and pattern could not be loaded. Check the connection and try again."));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(LOOK_KEY, JSON.stringify(look));
    } catch {
      // the choice just is not remembered
    }
  }, [look]);

  // Play the video as its own preview; rest while the real one is being made.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !assets || making) return;
    let raf = 0;
    const began = performance.now();
    const k = PREVIEW[look.size];
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const draw = (now: number) => {
      drawFrame(ctx, look, assets, title, line.steps, (now - began) % line.duration);
      raf = requestAnimationFrame(draw);
    };
    draw(began);
    return () => cancelAnimationFrame(raf);
  }, [assets, look, line, title, making]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !making) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [making, onClose]);

  const save = async () => {
    setError("");
    setProgress(0);
    try {
      const blob = await buildVideo(title, steps, look, setProgress);
      downloadBlob(blob, `${slugify(flow ? project.title + " " + flow.name : project.title)}-${look.size.replace(":", "x")}-${look.theme}.mp4`);
    } catch (err) {
      console.error("Video failed:", err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="import-overlay" role="dialog" aria-modal="true" aria-label="Download video">
      <div className="import-dialog video-dialog">
        <header className="import-head">
          <div>
            <h2>Download video</h2>
            <p>
              {steps.length} steps, about {Math.round(line.duration / 1000)} seconds
            </p>
          </div>
          <button className="import-x" onClick={onClose} disabled={making} aria-label="Close">
            <XIcon size={16} />
          </button>
        </header>

        <div className="video-body">
          <div className="video-preview">
            <canvas ref={canvasRef} key={look.size} width={Math.round(size.width * PREVIEW[look.size])} height={Math.round(size.height * PREVIEW[look.size])} />
          </div>
          <div className="video-options">
            <FlowPicker flows={flows} value={flowId} onChange={setFlowId} wholeLabel="Main path" disabled={making} />
            <fieldset disabled={making}>
              <legend>Size</legend>
              {SIZE_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={look.size === o.id ? "on" : ""}
                  aria-pressed={look.size === o.id}
                  onClick={() => setLook((l) => ({ ...l, size: o.id }))}
                >
                  <i className={"video-shape " + (o.id === "16:9" ? "wide" : "tall")} />
                  {o.label}
                  <small>{o.hint}</small>
                </button>
              ))}
            </fieldset>
            <fieldset disabled={making}>
              <legend>Background</legend>
              {THEME_OPTIONS.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={look.theme === o.id ? "on" : ""}
                  aria-pressed={look.theme === o.id}
                  onClick={() => setLook((l) => ({ ...l, theme: o.id }))}
                >
                  <i className={"video-swatch " + o.id} />
                  {o.label}
                </button>
              ))}
            </fieldset>
          </div>
        </div>

        <footer className="import-foot">
          <span className={error ? "video-error" : ""} role="status">
            {error || (making ? "Making the video. Keep this tab open." : "MP4, full HD")}
          </span>
          <button className="import-ok" disabled={making || !assets} onClick={() => void save()}>
            <DownloadIcon size={14} />
            {making ? `Making video ${Math.round(progress * 100)}%` : "Download MP4"}
          </button>
        </footer>
      </div>
    </div>
  );
}
