"use server";
import { col } from "@/lib/db";
import { back, bustSite, int, requireAdmin, str } from "@/lib/admin";
import { queueFacts } from "@/lib/entityFacts";
import { notifyWriter } from "@/lib/studio";

const PAGE = "/newlogin/writer-requests/";

/** Admin: answers to what writers sent from Writer Studio. */
export async function writerRequest(fd: FormData) {
  await requireAdmin();
  const op = str(fd, "op", 20);
  const id = int(fd, "id") || 0;
  const note = str(fd, "note", 300);
  const posts = await col.posts();

  if (op === "approve" || op === "reject") {
    const p = await posts.findOne({ _id: id, review: { $in: ["pending", "rejected"] } });
    if (!p) back(PAGE, "Already handled", "err");
    if (op === "approve") {
      const now = new Date();
      await posts.updateOne({ _id: id }, { $set: { status: "active", review: null, review_note: "", posted_date: now, first_live_at: now, updated_at: now } });
      queueFacts("novel", id);
      bustSite();
      await notifyWriter(p.writer_id, "approved", `${p.title} is approved and live now.`, `/studio/novels/${id}/`);
      back(PAGE, `"${p.title}" is live. You can still edit its SEO in the novel editor.`);
    }
    await posts.updateOne({ _id: id }, { $set: { review: "rejected", review_note: note } });
    await notifyWriter(p.writer_id, "rejected", `${p.title} wasn't approved${note ? `: ${note}` : "."}`, `/studio/novels/${id}/?tab=details`);
    back(PAGE, `"${p.title}" sent back to the writer.`);
  }

  if (op === "cover-ok" || op === "cover-no") {
    const reqs = await col.coverRequests();
    const r = await reqs.findOne({ _id: id, status: "pending" });
    if (!r) back(PAGE, "Already handled", "err");
    const p = await posts.findOne({ _id: r.post_id }, { projection: { title: 1, writer_id: 1 } });
    if (op === "cover-ok") {
      await posts.updateOne({ _id: r.post_id }, { $set: { image: r.image, updated_at: new Date() } });
      await reqs.updateOne({ _id: id }, { $set: { status: "approved", decided_at: new Date() } });
      bustSite();
      await notifyWriter(r.writer_id, "cover_ok", `Your new cover for ${p?.title || "your novel"} is live.`, `/studio/novels/${r.post_id}/?tab=details`);
      back(PAGE, "Cover changed on the site.");
    }
    await reqs.updateOne({ _id: id }, { $set: { status: "rejected", note, decided_at: new Date() } });
    await notifyWriter(r.writer_id, "cover_no", `The new cover for ${p?.title || "your novel"} wasn't approved${note ? `: ${note}` : "."}`, `/studio/novels/${r.post_id}/?tab=details`);
    back(PAGE, "Cover request declined.");
  }

  if (op === "keep" || op === "remove") {
    const comments = await col.comments();
    const c = await comments.findOne({ _id: id }, { projection: { post_id: 1 } });
    if (!c) back(PAGE, "Comment not found", "err");
    if (op === "keep") await comments.updateOne({ _id: id }, { $set: { reported: false } });
    else await comments.deleteMany({ $or: [{ _id: id }, { parent_id: id }] });
    const { revalidateTag } = await import("next/cache");
    revalidateTag(`comments-${c.post_id}`, { expire: 0 });
    back(PAGE, op === "keep" ? "Comment kept." : "Comment removed.");
  }
  back(PAGE, "Unknown action", "err");
}
