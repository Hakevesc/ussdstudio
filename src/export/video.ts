/**
 * export/video.ts
 * Download → Video: a flow played step by step, as an .mp4. The frames are
 * drawn on a canvas and compressed by the browser's own H.264 encoder, so
 * nothing is uploaded and it need not play in real time to be made.
 */
import type { USSDProject } from "../models/types";
import type { SimAction } from "../core/simulation";
import { walkActions, walkSlides, type WalkStep } from "../core/walkthrough";
import { downloadBlob, slugify } from "./download";
import { writeMp4 } from "./mp4";
import { VIDEO, drawFrame, timeline } from "./video-frame";

/** High, then Main and Baseline profile, all at level 4.0 (1080p at 30 fps). */
const CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42e028"];
/** Frames waiting in the encoder before drawing pauses for it. */
const QUEUE = 12;

async function encoderConfig(): Promise<VideoEncoderConfig> {
  if (typeof VideoEncoder !== "undefined") {
    for (const codec of CODECS) {
      const config: VideoEncoderConfig = {
        codec,
        width: VIDEO.width,
        height: VIDEO.height,
        framerate: VIDEO.fps,
        bitrate: 4_000_000,
        avc: { format: "avc" },
      };
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    }
  }
  throw new Error("This browser cannot make MP4 videos. Please use an up-to-date Chrome, Edge or Safari.");
}

export async function buildVideo(
  title: string,
  steps: WalkStep[],
  onProgress?: (done: number) => void
): Promise<Blob> {
  const config = await encoderConfig();
  const { steps: timed, duration } = timeline(steps);
  const frames = Math.ceil((duration / 1000) * VIDEO.fps);

  const canvas = document.createElement("canvas");
  canvas.width = VIDEO.width;
  canvas.height = VIDEO.height;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("The video could not be drawn.");

  const samples: Array<{ data: Uint8Array; key: boolean }> = [];
  let avcC: Uint8Array | null = null;
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === "key" });
      const d = meta?.decoderConfig?.description;
      if (d && !avcC) {
        avcC = ArrayBuffer.isView(d)
          ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice()
          : new Uint8Array(d as ArrayBuffer).slice();
      }
    },
    error: (e) => {
      failure = e;
    },
  });

  try {
    encoder.configure(config);
    for (let i = 0; i < frames; i++) {
      if (failure) throw failure;
      drawFrame(ctx, title, timed, (i * 1000) / VIDEO.fps);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / VIDEO.fps),
        duration: Math.round(1e6 / VIDEO.fps),
      });
      encoder.encode(frame, { keyFrame: i % (VIDEO.fps * 2) === 0 });
      frame.close();
      // Let the encoder catch up and the page repaint its progress.
      while (encoder.encodeQueueSize > QUEUE && !failure) await new Promise((r) => setTimeout(r, 4));
      if (i % 15 === 0) {
        onProgress?.(i / frames);
        await new Promise((r) => setTimeout(r));
      }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  if (!avcC || samples.length !== frames) throw new Error("The video could not be encoded.");
  onProgress?.(1);
  return writeMp4({ width: VIDEO.width, height: VIDEO.height, fps: VIDEO.fps, avcC, samples });
}

/** Saves the video: the slides' path, or the actions of a session just run. */
export async function exportVideo(
  project: USSDProject,
  onProgress?: (done: number) => void,
  actions?: SimAction[]
): Promise<void> {
  const steps = actions ? walkActions(project, actions) : walkSlides(project);
  const blob = await buildVideo(project.title.trim() || "USSD flow", steps, onProgress);
  downloadBlob(blob, slugify(project.title) + ".mp4");
}
