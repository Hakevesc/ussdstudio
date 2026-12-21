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

/** The project packed for sharing: compressed JSON, base64url. */
async function sharePayload(project: USSDProject): Promise<string> {
  // Undo history and timestamps are local; the design itself is what travels.
  const { updatedAt: _updatedAt, ...design } = project;
  const json = new TextEncoder().encode(JSON.stringify(design));
  return toBase64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

/** A self-contained link: the whole project rides in the #fragment. */
export async function shareLinkFor(project: USSDProject): Promise<string> {
  return location.origin + "/" + PREFIX + (await sharePayload(project));
}

/** Short links look like /s/k3f9x2b (see api/share.ts). */
const SHORT_PATH = /^\/s\/([A-Za-z0-9]{6,12})\/?$/;

/**
 * A short link (…/s/k3f9x2b): the packed project is stored by api/share and
 * the link names it. Falls back to the long link when the service cannot be
 * reached (offline, or the local dev server, which has no /api).
 */
export async function shortShareLinkFor(project: USSDProject): Promise<string> {
  const payload = await sharePayload(project);
  try {
    const res = await fetch("/api/share", { method: "POST", body: payload });
    if (res.ok) {
      const { id } = (await res.json()) as { id?: string };
      if (id) return location.origin + "/s/" + id;
    }
  } catch {
    // fall through to the long link
  }
  return location.origin + "/" + PREFIX + payload;
}

/** The short-link id in a path, or null when the path is not a short link. */
export function shortIdFromPath(path: string): string | null {
  return SHORT_PATH.exec(path)?.[1] ?? null;
}

/** The project a short link names, as a fresh copy. Throws when it is unknown or damaged. */
export async function projectFromShortId(id: string): Promise<USSDProject> {
  const res = await fetch("/api/share?id=" + encodeURIComponent(id));
  if (!res.ok) throw new Error("This share link was not found.");
  const project = await projectFromHash(PREFIX + (await res.text()).trim());
  if (!project) throw new Error("This share link is damaged.");
  return project;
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
