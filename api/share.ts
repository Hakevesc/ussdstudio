/**
 * api/share.ts — short share links.
 *
 * POST stores a share payload (the compressed project the long link already
 * carries) and returns a short id; GET returns the payload for an id. The
 * server never parses the project: the browser packs and unpacks it exactly
 * as for a long link, and the recipient still gets their own copy.
 *
 * Payloads live in the private "ussd-studio-shares" Blob store, so they can
 * only be read through this function, by id.
 */
import { get, put } from "@vercel/blob";

const ID = /^[A-Za-z0-9]{6,12}$/;
const PAYLOAD = /^[A-Za-z0-9_-]+$/;
/** A large flow compresses to tens of kilobytes; this leaves ample room. */
const MAX_PAYLOAD = 512 * 1024;
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newId(length = 7): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

const pathOf = (id: string) => `shares/${id}.txt`;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

export async function POST(request: Request): Promise<Response> {
  const payload = (await request.text()).trim();
  if (!payload || payload.length > MAX_PAYLOAD || !PAYLOAD.test(payload)) {
    return json({ error: "Not a USSD Studio share payload." }, 400);
  }
  // A clash is vanishingly rare; on one, try a fresh id rather than overwrite.
  for (let attempt = 0; attempt < 4; attempt++) {
    const id = newId();
    try {
      await put(pathOf(id), payload, {
        access: "private",
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: "text/plain",
      });
      return json({ id });
    } catch (err) {
      if (attempt === 3) {
        console.error("share: could not store payload", err);
        return json({ error: "Could not store the link." }, 500);
      }
    }
  }
  return json({ error: "Could not store the link." }, 500);
}

export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return json({ error: "Unknown link." }, 404);
  const found = await get(pathOf(id), { access: "private" });
  if (!found || found.statusCode !== 200) return json({ error: "Unknown link." }, 404);
  const payload = await new Response(found.stream).text();
  return new Response(payload, {
    headers: {
      "content-type": "text/plain",
      // A share never changes once made.
      "cache-control": "public, max-age=31536000, immutable",
    },
  });
}
