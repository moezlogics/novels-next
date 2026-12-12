import { randomBytes } from "node:crypto";
import { getReadableChapter } from "@/lib/data";
import { publishDue } from "@/lib/chapters";

export const dynamic = "force-dynamic";

// Simple per-IP limit against copy bots. Generous: many Pakistani mobile users share one IP.
const hits = new Map<string, { n: number; t: number }>();
const WINDOW = 5 * 60 * 1000;
const LIMIT = 300;

function limited(ip: string) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > WINDOW) {
    hits.set(ip, { n: 1, t: now });
    if (hits.size > 20000) for (const [k, v] of hits) if (now - v.t > WINDOW) hits.delete(k);
    return false;
  }
  return ++h.n > LIMIT;
}

/**
 * The text of one episode for the site's reader. The text is never in the page HTML,
 * and it travels scrambled with a fresh key on every request, so a simple copy bot or
 * "view source" gets nothing readable. Only our reader asks for it.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = req.headers;
  const site = h.get("sec-fetch-site");
  if (h.get("x-kn-r") !== "1" || (site && site !== "same-origin")) return new Response("Not found", { status: 404 });
  const ip = h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (limited(ip)) return Response.json({ error: "slow" }, { status: 429, headers: { "Retry-After": "60" } });

  const id = parseInt((await params).id, 10);
  const c = id > 0 ? await getReadableChapter(id) : null;
  if (!c || "early" in c) return Response.json({ error: c ? "soon" : "gone" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  // its release time has passed but the minute timer has not flipped it yet → do it now
  if (c.release) await publishDue().catch(() => 0);

  const key = randomBytes(24);
  const data = Buffer.from(c.body, "utf8");
  for (let i = 0; i < data.length; i++) data[i] ^= key[i % key.length];
  return Response.json(
    { k: key.toString("base64"), d: data.toString("base64") },
    { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" } },
  );
}
