import type { Filter } from "mongodb";
import { col } from "@/lib/db";
import type { Media } from "@/lib/types";
import { getAdmin } from "@/lib/auth";
import { applyImageMeta, bustImageMeta, imageAiReady } from "@/lib/imageSeo";
import { getSettings } from "@/lib/settings";
import { thumbUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const noStore = { "Cache-Control": "private, no-store" };
// the site's own pictures (covers, writers, categories, bookstore); not community uploads or SVG logos
const BASE = { path: { $regex: "^images/" }, mime: { $ne: "image/svg+xml" } } as Filter<Media>;
// "missing" = never written by AI and no caption yet (images from the PHP site already have one)
const MISSING = { ...BASE, ai_at: { $exists: false }, $or: [{ caption: { $in: ["", null] } }, { caption: { $exists: false } }] } as Filter<Media>;

async function stats() {
  const media = await col.media();
  const [total, missing, failed, pending] = await Promise.all([
    media.countDocuments(BASE),
    media.countDocuments(MISSING),
    media.countDocuments({ ...BASE, ai_error: { $gt: "" } }),
    media.countDocuments({ ...BASE, ai_pending: true }),
  ]);
  return { total, missing, done: total - missing, failed, pending };
}

export async function GET() {
  if (!(await getAdmin())) return Response.json({ error: "Not allowed" }, { status: 401 });
  const s = await getSettings();
  return Response.json({ ...(await stats()), ready: imageAiReady(), model: s.image_ai_model || "gpt-4o-mini" }, { headers: noStore });
}

/** One small batch. Body: { mode: "missing" | "all" | "failed", after: lastId, size } → results + next cursor. */
export async function POST(req: Request) {
  const a = await getAdmin();
  if (!a || a.role !== "main_admin") return Response.json({ error: "Not allowed" }, { status: 401 });
  if (!imageAiReady()) return Response.json({ error: "OPENAI_API_KEY is not set in .env" }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const mode = b.mode === "all" ? "all" : b.mode === "failed" ? "failed" : "missing";
  const after = Math.max(0, parseInt(b.after, 10) || 0);
  const size = Math.min(5, Math.max(1, parseInt(b.size, 10) || 3));
  const filter: Filter<Media> = mode === "all" ? BASE : mode === "failed" ? { ...BASE, ai_error: { $gt: "" } } : MISSING;
  const media = await col.media();
  const rows = await media.find({ ...filter, _id: { $gt: after } }, { projection: { _id: 1 } }).sort({ _id: 1 }).limit(size).toArray();
  const results = await Promise.all(rows.map((r) => applyImageMeta(r._id, { bust: false })));
  if (results.length) await bustImageMeta();
  const next = rows.length ? rows[rows.length - 1]._id : after;
  const remaining = rows.length ? await media.countDocuments({ ...filter, _id: { $gt: next } }) : 0;
  return Response.json(
    {
      results: results.filter(Boolean).map((m) => ({ id: m!._id, img: thumbUrl(m!.path, 200), alt: m!.alt_text, caption: m!.caption, error: m!.ai_error || "" })),
      next,
      remaining,
      stats: await stats(),
    },
    { headers: noStore },
  );
}
