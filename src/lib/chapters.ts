import { col, nextId } from "./db";
import { bustSite } from "./admin";
import { countWords } from "./textBlocks";

/*
 * Text episodes (admin side). Called from /api/admin/chapters (admin only) — not a
 * server action, so saving an episode never refreshes the novel form being edited.
 */

export interface ChapterRow {
  id: number;
  title: string;
  words: number;
  status: "published" | "draft";
  updated: string;
}

const MAX_BODY = 400_000; // characters (a very long episode is ~60,000)

export async function chapterRows(postId: number): Promise<ChapterRow[]> {
  const rows = await (await col.chapters()).find({ post_id: postId }, { projection: { body: 0 } }).sort({ order: 1, _id: 1 }).toArray();
  return rows.map((c) => ({ id: c._id, title: c.title, words: c.words || 0, status: c.status, updated: new Date(c.updated_at).toISOString() }));
}

export async function chapterBody(id: number): Promise<{ title: string; body: string; status: "published" | "draft" } | null> {
  const c = await (await col.chapters()).findOne({ _id: id });
  return c ? { title: c.title, body: c.body, status: c.status } : null;
}

/** New episode (id 0) or edit. A newly published episode marks the novel as updated (sitemap, "Updated" date). */
export async function saveChapter(input: { id: number; postId: number; title: string; body: string; status: "published" | "draft" }): Promise<{ ok: true; rows: ChapterRow[]; id: number } | { ok: false; error: string }> {
  const title = String(input.title || "").replace(/\s+/g, " ").trim().slice(0, 140);
  const body = String(input.body || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim()
    .slice(0, MAX_BODY);
  const status = input.status === "draft" ? "draft" : "published";
  if (!body) return { ok: false, error: "The episode text is empty." };
  const post = await (await col.posts()).findOne({ _id: input.postId }, { projection: { _id: 1 } });
  if (!post) return { ok: false, error: "Save the novel first." };

  const chapters = await col.chapters();
  const now = new Date();
  let id = input.id;
  let newlyPublished = false;
  if (id) {
    const old = await chapters.findOne({ _id: id, post_id: input.postId });
    if (!old) return { ok: false, error: "This episode was deleted." };
    newlyPublished = status === "published" && old.status !== "published";
    await chapters.updateOne(
      { _id: id },
      { $set: { title, body, words: countWords(body), status, updated_at: now, ...(newlyPublished ? { published_at: now } : {}) } },
    );
  } else {
    const last = await chapters.find({ post_id: input.postId }, { projection: { order: 1 } }).sort({ order: -1 }).limit(1).next();
    id = await nextId("chapters");
    newlyPublished = status === "published";
    await chapters.insertOne({
      _id: id,
      post_id: input.postId,
      order: (last?.order ?? 0) + 1,
      title,
      body,
      words: countWords(body),
      status,
      created_at: now,
      updated_at: now,
      published_at: newlyPublished ? now : null,
    });
  }
  if (newlyPublished) await (await col.posts()).updateOne({ _id: input.postId }, { $set: { updated_at: now } });
  bustSite();
  return { ok: true, rows: await chapterRows(input.postId), id };
}

export async function deleteChapter(id: number, postId: number): Promise<ChapterRow[]> {
  await (await col.chapters()).deleteOne({ _id: id, post_id: postId });
  bustSite();
  return chapterRows(postId);
}

/** Saves a new order (ids top to bottom). */
export async function reorderChapters(postId: number, ids: number[]): Promise<ChapterRow[]> {
  const chapters = await col.chapters();
  await Promise.all(ids.slice(0, 2000).map((id, i) => chapters.updateOne({ _id: id, post_id: postId }, { $set: { order: i + 1 } })));
  bustSite();
  return chapterRows(postId);
}
