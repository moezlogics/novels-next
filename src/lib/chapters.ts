import { col, nextId } from "./db";
import { bustSite } from "./admin";
import { countWords } from "./textBlocks";
import type { Chapter } from "./types";

/*
 * Text episodes (admin side). Called from /api/admin/chapters (admin only) — not a
 * server action, so saving an episode never refreshes the novel form being edited.
 *
 * Scheduling: a "scheduled" episode has publish_at. The site already treats it as live
 * once that time has passed (lib/data + the reader), and publishDue() — run every
 * minute by instrumentation.ts → /api/cron/episodes — flips it to "published" and
 * refreshes the cached pages, so everyone sees it on time.
 */

export type ChapterStatus = Chapter["status"];

export interface ChapterRow {
  id: number;
  title: string;
  words: number;
  status: ChapterStatus;
  /** has been live at least once (writers can't delete these, only move them to draft) */
  live: boolean;
  /** scheduled → release time; published → when it went live */
  at: string | null;
  updated: string;
}

const MAX_BODY = 400_000; // characters (a very long episode is ~60,000)
const MAX_BULK = 200;

const iso = (d?: Date | null) => (d ? new Date(d).toISOString() : null);

export async function chapterRows(postId: number): Promise<ChapterRow[]> {
  const rows = await (await col.chapters()).find({ post_id: postId }, { projection: { body: 0 } }).sort({ order: 1, _id: 1 }).toArray();
  return rows.map((c) => ({
    id: c._id,
    title: c.title,
    words: c.words || 0,
    status: c.status,
    live: c.status === "published" || !!c.published_at,
    at: c.status === "scheduled" ? iso(c.publish_at) : c.status === "published" ? iso(c.published_at || c.created_at) : null,
    updated: new Date(c.updated_at).toISOString(),
  }));
}

export async function chapterBody(id: number): Promise<{ title: string; body: string; status: ChapterStatus; at: string | null } | null> {
  const c = await (await col.chapters()).findOne({ _id: id });
  return c ? { title: c.title, body: c.body, status: c.status, at: c.status === "scheduled" ? iso(c.publish_at) : null } : null;
}

const cleanTitle = (t: unknown) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
const cleanBody = (b: unknown) =>
  String(b ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .trim()
    .slice(0, MAX_BODY);

/** A valid future time → schedule; a past/empty time on "scheduled" → live now. */
function resolveStatus(status: unknown, at: unknown): { status: ChapterStatus; publish_at: Date | null } {
  if (status === "draft") return { status: "draft", publish_at: null };
  if (status === "scheduled") {
    const d = new Date(String(at ?? ""));
    if (!isNaN(+d) && +d > Date.now() + 30_000) return { status: "scheduled", publish_at: d };
  }
  return { status: "published", publish_at: null };
}

async function touchPost(postId: number, when: Date) {
  await (await col.posts()).updateOne({ _id: postId, $or: [{ updated_at: { $lt: when } }, { updated_at: { $exists: false } }] }, { $set: { updated_at: when } });
}

async function postExists(postId: number) {
  return !!(await (await col.posts()).findOne({ _id: postId }, { projection: { _id: 1 } }));
}

async function lastOrder(postId: number) {
  const last = await (await col.chapters()).find({ post_id: postId }, { projection: { order: 1 } }).sort({ order: -1 }).limit(1).next();
  return last?.order ?? 0;
}

/** New episode (id 0) or edit. A newly published episode marks the novel as updated (sitemap, "Updated" date). */
export async function saveChapter(input: {
  id: number;
  postId: number;
  title: string;
  body: string;
  status: unknown;
  at?: unknown;
}): Promise<{ ok: true; rows: ChapterRow[]; id: number } | { ok: false; error: string }> {
  const title = cleanTitle(input.title);
  const body = cleanBody(input.body);
  const { status, publish_at } = resolveStatus(input.status, input.at);
  if (!body) return { ok: false, error: "The episode text is empty." };
  if (!(await postExists(input.postId))) return { ok: false, error: "Save the novel first." };

  const chapters = await col.chapters();
  const now = new Date();
  let id = input.id;
  let newlyPublished = false;
  if (id) {
    const old = await chapters.findOne({ _id: id, post_id: input.postId }, { projection: { status: 1 } });
    if (!old) return { ok: false, error: "This episode was deleted." };
    newlyPublished = status === "published" && old.status !== "published";
    await chapters.updateOne(
      { _id: id },
      { $set: { title, body, words: countWords(body), status, publish_at, updated_at: now, ...(newlyPublished ? { published_at: now } : {}) } },
    );
  } else {
    id = await nextId("chapters");
    newlyPublished = status === "published";
    await chapters.insertOne({
      _id: id,
      post_id: input.postId,
      order: (await lastOrder(input.postId)) + 1,
      title,
      body,
      words: countWords(body),
      status,
      publish_at,
      created_at: now,
      updated_at: now,
      published_at: newlyPublished ? now : null,
    });
  }
  if (newlyPublished) await touchPost(input.postId, now);
  bustSite();
  return { ok: true, rows: await chapterRows(input.postId), id };
}

/** Many episodes at once (pasted text split into episodes, or .txt files), in order. */
export async function addChapters(
  postId: number,
  items: { title: unknown; body: unknown; status: unknown; at?: unknown }[],
): Promise<{ ok: true; rows: ChapterRow[]; added: number } | { ok: false; error: string }> {
  if (!(await postExists(postId))) return { ok: false, error: "Save the novel first." };
  const list = items.slice(0, MAX_BULK).map((it) => ({ title: cleanTitle(it.title), body: cleanBody(it.body), ...resolveStatus(it.status, it.at) })).filter((it) => it.body);
  if (!list.length) return { ok: false, error: "No episode text found." };
  const chapters = await col.chapters();
  const now = new Date();
  let order = await lastOrder(postId);
  const docs: Chapter[] = [];
  for (const it of list) {
    docs.push({
      _id: await nextId("chapters"),
      post_id: postId,
      order: ++order,
      title: it.title,
      body: it.body,
      words: countWords(it.body),
      status: it.status,
      publish_at: it.publish_at,
      created_at: now,
      updated_at: now,
      published_at: it.status === "published" ? now : null,
    });
  }
  await chapters.insertMany(docs);
  if (docs.some((d) => d.status === "published")) await touchPost(postId, now);
  bustSite();
  return { ok: true, rows: await chapterRows(postId), added: docs.length };
}

/**
 * Bulk actions on picked episodes. For "schedule", times[i] is the release time of ids[i]
 * (worked out in the admin's browser, so it is in their own time zone).
 */
export async function bulkChapters(
  postId: number,
  action: unknown,
  ids: number[],
  times: unknown[] = [],
  keepLive = false,
): Promise<{ ok: true; rows: ChapterRow[] } | { ok: false; error: string }> {
  ids = ids.slice(0, 2000);
  if (!ids.length) return { ok: false, error: "Pick some episodes first." };
  const chapters = await col.chapters();
  const now = new Date();
  const mine = { post_id: postId, _id: { $in: ids } };
  if (action === "delete") {
    // keepLive (Writer Studio): episodes that were ever live are never deleted
    await chapters.deleteMany(keepLive ? { ...mine, status: { $ne: "published" }, published_at: null } : mine);
  } else if (action === "draft") {
    await chapters.updateMany(mine, { $set: { status: "draft", publish_at: null, updated_at: now } });
  } else if (action === "publish") {
    await chapters.updateMany({ ...mine, status: { $ne: "published" } }, { $set: { status: "published", publish_at: null, published_at: now, updated_at: now } });
    await touchPost(postId, now);
  } else if (action === "schedule") {
    let live = false;
    await Promise.all(
      ids.map((id, i) => {
        const r = resolveStatus("scheduled", times[i]);
        if (r.status === "published") live = true;
        return chapters.updateOne(
          { _id: id, post_id: postId },
          r.status === "scheduled"
            ? { $set: { status: "scheduled", publish_at: r.publish_at, updated_at: now } }
            : { $set: { status: "published", publish_at: null, published_at: now, updated_at: now } },
        );
      }),
    );
    if (live) await touchPost(postId, now);
  } else {
    return { ok: false, error: "Unknown action" };
  }
  bustSite();
  return { ok: true, rows: await chapterRows(postId) };
}

export async function deleteChapter(id: number, postId: number, keepLive = false): Promise<ChapterRow[]> {
  await (await col.chapters()).deleteOne({ _id: id, post_id: postId, ...(keepLive ? { status: { $ne: "published" as const }, published_at: null } : {}) });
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

/**
 * Scheduled episodes whose time has come → "published" (published_at = their release
 * time), the novel's "Updated" date moves, and the page cache is refreshed.
 * Must run inside a request (revalidateTag needs one). Returns how many went live.
 */
export async function publishDue(): Promise<number> {
  const chapters = await col.chapters();
  const now = new Date();
  const due = await chapters.find({ status: "scheduled", publish_at: { $lte: now } }, { projection: { post_id: 1, publish_at: 1 } }).limit(500).toArray();
  if (!due.length) return 0;
  await Promise.all(
    due.map((c) => chapters.updateOne({ _id: c._id, status: "scheduled" }, { $set: { status: "published", published_at: c.publish_at || now, publish_at: null, updated_at: now } })),
  );
  const latest = new Map<number, Date>();
  for (const c of due) {
    const t = c.publish_at || now;
    if (!latest.has(c.post_id) || latest.get(c.post_id)! < t) latest.set(c.post_id, t);
  }
  await Promise.all([...latest].map(([pid, t]) => touchPost(pid, t)));
  bustSite();
  return due.length;
}
