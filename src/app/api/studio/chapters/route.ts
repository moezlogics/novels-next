import { col } from "@/lib/db";
import { addChapters, bulkChapters, chapterBody, chapterRows, deleteChapter, reorderChapters, saveChapter } from "@/lib/chapters";
import { fail, logWriter, ownPost, writerApi } from "@/lib/writerAuth";

export const dynamic = "force-dynamic";

const num = (v: unknown) => Math.max(0, parseInt(String(v ?? ""), 10) || 0);
const ids = (v: unknown) => (Array.isArray(v) ? v : []).map(num).filter(Boolean);

/** Writer Studio: episodes of the writer's OWN text novels. Ever-live episodes are never deleted. */
export async function POST(req: Request) {
  const ctx = await writerApi(req);
  if (ctx instanceof Response) return ctx;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const postId = num(b.postId);
  const post = await ownPost(ctx.w._id, postId);
  if (!post) return fail("This novel isn't yours.", 403);
  if (post.read_mode !== "text") return fail("This novel isn't an episode novel. Contact Kitab Nagri for changes.", 403);
  const who = { writerId: ctx.w._id, memberId: ctx.m._id };
  const log = (a: string, d = "") => logWriter(who, a, { post_id: postId, detail: d || post.title });

  switch (b.op) {
    case "list":
      return Response.json({ ok: true, rows: await chapterRows(postId) });
    case "get": {
      const id = num(b.id);
      const own = await (await col.chapters()).findOne({ _id: id, post_id: postId }, { projection: { _id: 1 } });
      return Response.json({ ok: true, chapter: own ? await chapterBody(id) : null });
    }
    case "save": {
      const r = await saveChapter({ id: num(b.id), postId, title: String(b.title ?? ""), body: String(b.body ?? ""), status: b.status, at: b.at });
      if (r.ok) await log(num(b.id) ? "Edited an episode" : "Added an episode", String(b.title ?? "").slice(0, 120));
      return Response.json(r);
    }
    case "add-many": {
      const r = await addChapters(postId, Array.isArray(b.items) ? b.items : []);
      if (r.ok) await log(`Added ${r.added} episodes`);
      return Response.json(r);
    }
    case "bulk": {
      const action = String(b.action ?? "");
      const r = await bulkChapters(postId, action, ids(b.ids), Array.isArray(b.times) ? b.times : [], true);
      if (r.ok) await log(`Episodes: ${action}`, `${ids(b.ids).length} episodes · ${post.title}`);
      return Response.json(r);
    }
    case "delete": {
      const rows = await deleteChapter(num(b.id), postId, true);
      await log("Deleted a draft episode");
      return Response.json({ ok: true, rows });
    }
    case "order":
      return Response.json({ ok: true, rows: await reorderChapters(postId, ids(b.ids)) });
  }
  return fail("Unknown action");
}
