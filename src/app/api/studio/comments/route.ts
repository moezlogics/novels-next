import { revalidateTag } from "next/cache";
import { col, nextId } from "@/lib/db";
import { messageHash } from "@/lib/commentBrain";
import { clientInfo, fail, logWriter, writerApi } from "@/lib/writerAuth";

export const dynamic = "force-dynamic";

/**
 * Writer Studio comments, on the writer's OWN novels only:
 *  reply  → posted at once, labelled "Writer" on the novel page
 *  like   → "Liked by the writer" under the reader's comment
 *  report → flags it for the admin (the writer can't hide or delete comments)
 */
export async function POST(req: Request) {
  const ctx = await writerApi(req);
  if (ctx instanceof Response) return ctx;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { w, m } = ctx;
  const id = parseInt(String(b.id), 10) || 0;
  const comments = await col.comments();
  const c = await comments.findOne({ _id: id, status: "approved" });
  if (!c) return fail("This comment was removed.", 404);
  const post = await (await col.posts()).findOne({ _id: c.post_id, writer_id: w._id }, { projection: { title: 1, status: 1 } });
  if (!post) return fail("This comment isn't on your novel.", 403);
  const refresh = () => revalidateTag(`comments-${c.post_id}`, { expire: 0 });

  if (b.op === "like") {
    await comments.updateOne({ _id: id }, { $set: { writer_liked: !!b.on } });
    refresh();
    return Response.json({ ok: true });
  }
  if (b.op === "report") {
    await comments.updateOne({ _id: id }, { $set: { reported: true } });
    await logWriter({ writerId: w._id, memberId: m._id }, "Reported a comment", { post_id: c.post_id, detail: `${c.name}: ${c.message.slice(0, 80)}` });
    return Response.json({ ok: true });
  }
  if (b.op === "reply") {
    if (post.status !== "active") return fail("The novel isn't live yet.");
    const message = String(b.message ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 2000);
    if (message.length < 2) return fail("Write your reply first.");
    const rootId = c.parent_id || c._id;
    const doc = {
      _id: await nextId("comments"),
      post_id: c.post_id,
      member_id: m._id,
      parent_id: rootId,
      reply_to: c._id !== rootId ? c.name : null,
      reply_to_id: c._id,
      name: w.name,
      email: m.email,
      ip_address: (await clientInfo()).ip,
      is_admin: false,
      message,
      status: "approved" as const,
      created_at: new Date(),
      msg_hash: messageHash(message),
      writer_id: w._id,
      by_writer: true,
    };
    await comments.insertOne(doc);
    refresh();
    return Response.json({ ok: true, reply: { id: doc._id, message, at: doc.created_at.toISOString() } });
  }
  return fail("Unknown action");
}
