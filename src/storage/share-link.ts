/**
 * storage/share-link.ts
 * Share a project as a link: the whole project is compressed into the URL's
 * #fragment, so no server is involved and the fragment never reaches one.
 * Opening the link imports a copy; nothing syncs back to the sender.
 */
import type { USSDProject } from "../models/types";
import { cloneProject, newId, normalizeProject } from "../models/types";

const PREFIX = "#share=";

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function shareLinkFor(project: USSDProject): Promise<string> {
  // Undo history and timestamps are local; the design itself is what travels.
  const { updatedAt: _updatedAt, ...design } = project;
  const json = new TextEncoder().encode(JSON.stringify(design));
  const packed = await pipe(json, new CompressionStream("deflate-raw"));
  const base = location.origin + location.pathname;
  return base + PREFIX + toBase64Url(packed);
}

/**
 * The project carried by a share link's fragment, as a fresh copy with its
 * own id (so it never overwrites a saved project), or null when the fragment
 * is not a share link. Throws when the link is damaged.
 */
export async function projectFromHash(hash: string): Promise<USSDProject | null> {
  if (!hash.startsWith(PREFIX)) return null;
  const packed = fromBase64Url(hash.slice(PREFIX.length));
  const json = await pipe(packed, new DecompressionStream("deflate-raw"));
  const parsed = normalizeProject(JSON.parse(new TextDecoder().decode(json)));
  if (!parsed) throw new Error("The share link does not contain a USSD Studio project.");
  return { ...cloneProject(parsed), id: newId(), updatedAt: new Date().toISOString() };
}
