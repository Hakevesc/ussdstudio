/**
 * export/video.ts
 * Makes the walk-through .mp4. The frames are drawn on a canvas and
 * compressed by the browser's own H.264 encoder, so nothing is uploaded and
 * the video need not play in real time to be made.
 */
import type { WalkStep } from "../core/walkthrough";
import { writeMp4 } from "./mp4";
import { videoAssets } from "./video-assets";
import { FPS, SIZES, drawFrame, timeline, type VideoLook } from "./video-frame";

/** High, then Main and Baseline profile, all at level 4.0 (1080p at 30 fps). */
const CODECS = ["avc1.640028", "avc1.4d0028", "avc1.42e028"];
/** Frames waiting in the encoder before drawing pauses for it. */
const QUEUE = 12;

/**
 * Gives the browser a turn. Not setTimeout: browsers hold timers back to one a
 * second in a tab that is not in front, and a video would take minutes.
 */
function nextTurn(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

async function encoderConfig(size: { width: number; height: number }): Promise<VideoEncoderConfig> {
  if (typeof VideoEncoder !== "undefined") {
    for (const codec of CODECS) {
      const config: VideoEncoderConfig = {
        codec,
        ...size,
        framerate: FPS,
        bitrate: 5_000_000,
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
  look: VideoLook,
  onProgress?: (done: number) => void
): Promise<Blob> {
  const size = SIZES[look.size];
  const [config, assets] = await Promise.all([encoderConfig(size), videoAssets()]);
  const { steps: timed, duration } = timeline(steps);
  const frames = Math.ceil((duration / 1000) * FPS);

  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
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
      drawFrame(ctx, look, assets, title, timed, (i * 1000) / FPS);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((i * 1e6) / FPS),
        duration: Math.round(1e6 / FPS),
      });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      // Let the encoder catch up and the page repaint its progress.
      while (encoder.encodeQueueSize > QUEUE && !failure) await nextTurn();
      if (i % 15 === 0) {
        onProgress?.(i / frames);
        await nextTurn();
      }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  if (!avcC || samples.length !== frames) throw new Error("The video could not be encoded.");
  onProgress?.(1);
  return writeMp4({ ...size, fps: FPS, avcC, samples });
}
