import { col } from "@/lib/db";
import { getAdmin } from "@/lib/auth";
import { refreshNovelFacts, refreshWriterFacts } from "@/lib/entityFacts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const noStore = { "Cache-Control": "private, no-store" };

async function stats() {
  const writers = await col.writers();
  const posts = await col.posts();
  const [wt, wd, nt, nd] = await Promise.all([
    writers.countDocuments({}),
    writers.countDocuments({ "facts.at": { $exists: true } }),
    posts.countDocuments({ status: "active" }),
    posts.countDocuments({ status: "active", "facts.at": { $exists: true } }),
  ]);
  return { writers: { total: wt, done: wd }, novels: { total: nt, done: nd }, ready: !!process.env.OPENAI_API_KEY };
}

export async function GET() {
  if (!(await getAdmin())) return Response.json({ error: "Not allowed" }, { status: 401 });
  return Response.json(await stats(), { headers: noStore });
}

/** One batch. Body: { kind: "writers" | "novels", mode: "missing" | "all", after, size }. */
export async function POST(req: Request) {
  const a = await getAdmin();
  if (!a || a.role !== "main_admin") return Response.json({ error: "Not allowed" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const kind = b.kind === "novels" ? "novels" : "writers";
  const all = b.mode === "all";
  const after = Math.max(0, parseInt(b.after, 10) || 0);
  const size = Math.min(5, Math.max(1, parseInt(b.size, 10) || 4));
  const missing = all ? {} : { "facts.at": { $exists: false } };
  const rows =
    kind === "writers"
      ? await (await col.writers()).find({ ...missing, _id: { $gt: after } }, { projection: { _id: 1, name: 1 } }).sort({ _id: 1 }).limit(size).toArray()
      : await (await col.posts()).find({ status: "active", ...missing, _id: { $gt: after } }, { projection: { _id: 1, title: 1 } }).sort({ _id: 1 }).limit(size).toArray();
  const results = await Promise.all(
    rows.map(async (r) => {
      const f = kind === "writers" ? await refreshWriterFacts(r._id, all) : await refreshNovelFacts(r._id, all);
      const d = (f?.data || {}) as Record<string, unknown>;
      const found = Object.entries(d).filter(([, v]) => (Array.isArray(v) ? v.length : !!v)).map(([k]) => k);
      return { id: r._id, name: "name" in r ? r.name : (r as { title: string }).title, found, error: f?.error || "" };
    }),
  );
  if (results.length) {
    const { revalidateTag } = await import("next/cache");
    try {
      revalidateTag("content", { expire: 0 });
    } catch {}
  }
  const next = rows.length ? rows[rows.length - 1]._id : after;
  return Response.json({ results, next, done: rows.length < size, stats: await stats() }, { headers: noStore });
}
