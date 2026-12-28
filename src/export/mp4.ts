/**
 * export/mp4.ts
 * Writes H.264 frames from the browser's own encoder into an .mp4 file: one
 * video track, constant frame rate, index first so it plays while loading.
 */
export interface Mp4Track {
  width: number;
  height: number;
  fps: number;
  /** The encoder's avcC record (VideoDecoderConfig.description). */
  avcC: Uint8Array;
  samples: Array<{ data: Uint8Array; key: boolean }>;
}

type Part = Uint8Array | number[];

const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const str = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const zeros = (n: number) => new Array<number>(n).fill(0);

function concat(parts: Part[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function box(type: string, ...parts: Part[]): Uint8Array {
  const body = concat(parts);
  return concat([u32(body.length + 8), str(type), body]);
}

/** A box with a version (0) and flags. */
const full = (type: string, flags: number, ...parts: Part[]) => box(type, u32(flags), ...parts);

const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

function moov(t: Mp4Track, dataOffset: number): Uint8Array {
  const count = t.samples.length;
  const scale = t.fps * 1000;
  const duration = count * 1000;
  const keys = t.samples.flatMap((s, i) => (s.key ? [i + 1] : []));

  const avc1 = box(
    "avc1",
    zeros(6), u16(1), zeros(16),
    u16(t.width), u16(t.height),
    u32(0x480000), u32(0x480000), // 72 dpi
    u32(0), u16(1), zeros(32), u16(24), u16(0xffff),
    box("avcC", t.avcC)
  );
  const stbl = box(
    "stbl",
    full("stsd", 0, u32(1), avc1),
    full("stts", 0, u32(1), u32(count), u32(1000)),
    full("stss", 0, u32(keys.length), keys.flatMap(u32)),
    full("stsc", 0, u32(1), u32(1), u32(count), u32(1)),
    full("stsz", 0, u32(0), u32(count), t.samples.flatMap((s) => u32(s.data.length))),
    full("stco", 0, u32(1), u32(dataOffset))
  );
  const minf = box("minf", full("vmhd", 1, zeros(8)), box("dinf", full("dref", 0, u32(1), full("url ", 1))), stbl);
  const mdia = box(
    "mdia",
    full("mdhd", 0, u32(0), u32(0), u32(scale), u32(duration), u16(0x55c4), u16(0)),
    full("hdlr", 0, u32(0), str("vide"), zeros(12), str("Video"), [0]),
    minf
  );
  const tkhd = full(
    "tkhd", 3,
    u32(0), u32(0), u32(1), u32(0), u32(duration), zeros(8), u16(0), u16(0), u16(0), u16(0),
    MATRIX, u32(t.width << 16), u32(t.height << 16)
  );
  const mvhd = full(
    "mvhd", 0,
    u32(0), u32(0), u32(scale), u32(duration), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)
  );
  return box("moov", mvhd, box("trak", tkhd, mdia));
}

export function writeMp4(track: Mp4Track): Blob {
  const ftyp = box("ftyp", str("isom"), u32(0x200), str("isomiso2avc1mp41"));
  // The index comes before the frames, so its own size decides their offset;
  // the size does not depend on the offset's value.
  const offset = ftyp.length + moov(track, 0).length + 8;
  const bytes = track.samples.reduce((n, s) => n + s.data.length, 0);
  const head = concat([ftyp, moov(track, offset), u32(bytes + 8), str("mdat")]);
  return new Blob([head, ...track.samples.map((s) => s.data)] as BlobPart[], { type: "video/mp4" });
}
