import "server-only";
import { col } from "./db";
import type { PostDaily, WriterNote } from "./types";

/* Writer Studio data: the writer's novels, daily stats, notifications. */

const PK = 5 * 3600e3; // Pakistan time (UTC+5, no DST)
export const pkDay = (t = Date.now()) => new Date(t + PK).toISOString().slice(0, 10);
export const pkHour = (t = Date.now()) => new Date(t + PK).getUTCHours();

export type NovelState = "live" | "review" | "rejected" | "draft";
export interface StudioNovel {
  id: number;
  title: string;
  slug: string;
  image: string;
  text: boolean;
  state: NovelState;
  note: string;
  views: number;
  reads: number;
  live: number;
  scheduled: number;
  drafts: number;
  next: Date | null;
  updated: Date;
}

export const stateOf = (p: { status: string; review?: string | null }): NovelState =>
  p.status === "active" ? "live" : p.review === "pending" ? "review" : p.review === "rejected" ? "rejected" : "draft";

export async function writerNovels(writerId: number): Promise<StudioNovel[]> {
  const posts = await (await col.posts())
    .find({ writer_id: writerId }, { projection: { title: 1, slug: 1, image: 1, status: 1, read_mode: 1, views: 1, reads: 1, review: 1, review_note: 1, updated_at: 1 } })
    .sort({ updated_at: -1 })
    .toArray();
  if (!posts.length) return [];
  const counts = await (await col.chapters())
    .aggregate<{ _id: number; live: number; scheduled: number; drafts: number; next: Date | null }>([
      { $match: { post_id: { $in: posts.map((p) => p._id) } } },
      {
        $group: {
          _id: "$post_id",
          live: { $sum: { $cond: [{ $eq: ["$status", "published"] }, 1, 0] } },
          scheduled: { $sum: { $cond: [{ $eq: ["$status", "scheduled"] }, 1, 0] } },
          drafts: { $sum: { $cond: [{ $eq: ["$status", "draft"] }, 1, 0] } },
          next: { $min: { $cond: [{ $eq: ["$status", "scheduled"] }, "$publish_at", null] } },
        },
      },
    ])
    .toArray();
  const by = new Map(counts.map((c) => [c._id, c]));
  return posts.map((p) => {
    const c = by.get(p._id);
    return {
      id: p._id,
      title: p.title,
      slug: p.slug,
      image: p.image,
      text: p.read_mode === "text",
      state: stateOf(p),
      note: p.review_note || "",
      views: p.views || 0,
      reads: p.reads || 0,
      live: c?.live || 0,
      scheduled: c?.scheduled || 0,
      drafts: c?.drafts || 0,
      next: c?.next || null,
      updated: p.updated_at,
    };
  });
}

/** Last `days` days (oldest first), zero-filled. */
export async function dailySeries(postIds: number[], days = 30) {
  const list = Array.from({ length: days }, (_, i) => pkDay(Date.now() - (days - 1 - i) * 864e5));
  const rows = postIds.length ? await (await col.postDaily()).find({ post_id: { $in: postIds }, day: { $gte: list[0] } }).toArray() : [];
  const map = new Map<string, { views: number; reads: number }>();
  const src: Record<string, number> = {};
  const hours = Array(24).fill(0) as number[];
  for (const r of rows as PostDaily[]) {
    const d = map.get(r.day) || { views: 0, reads: 0 };
    d.views += r.views || 0;
    d.reads += r.reads || 0;
    map.set(r.day, d);
    for (const [k, v] of Object.entries(r.src || {})) src[k] = (src[k] || 0) + (v || 0);
    for (const [k, v] of Object.entries(r.h || {})) hours[+k] += v || 0;
  }
  const series = list.map((day) => ({ day, ...(map.get(day) || { views: 0, reads: 0 }) }));
  return { series, src, hours };
}

export const sum = (a: { views: number; reads: number }[], k: "views" | "reads") => a.reduce((s, x) => s + x[k], 0);

/** "9 PM" style label for the busiest reading hour (needs some data first). */
export function bestHour(hours: number[]): string | null {
  const total = hours.reduce((a, b) => a + b, 0);
  if (total < 20) return null;
  const h = hours.indexOf(Math.max(...hours));
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
}

export async function notifyWriter(writerId: number | null | undefined, kind: WriterNote["kind"], text: string, link: string, key?: string) {
  if (!writerId) return;
  await (await col.writerNotes()).insertOne({ writer_id: writerId, kind, text: text.slice(0, 240), link, read: false, at: new Date(), ...(key ? { key } : {}) }).catch(() => {});
}

const STEPS = [100, 500, 1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];

/** A note the first time a novel passes 1,000 / 5,000 / … reads (each only once). */
export async function checkMilestones(writerId: number, novels: StudioNovel[]) {
  for (const n of novels) {
    const step = [...STEPS].reverse().find((s) => n.reads >= s);
    if (step) await notifyWriter(writerId, "milestone", `${n.title} passed ${step.toLocaleString("en")} reads.`, `/studio/novels/${n.id}/?tab=stats`, `ms:${n.id}:${step}`);
  }
}

export async function unreadNotes(writerId: number) {
  return (await col.writerNotes()).countDocuments({ writer_id: writerId, read: false });
}

/** Approved reader comments on the writer's live novels that the writer hasn't answered. */
export async function unanswered(writerId: number, postIds?: number[]) {
  const ids = postIds || (await (await col.posts()).find({ writer_id: writerId }, { projection: { _id: 1 } }).toArray()).map((p) => p._id);
  if (!ids.length) return [];
  const comments = await col.comments();
  const roots = await comments
    .find({ post_id: { $in: ids }, status: "approved", writer_id: { $ne: writerId }, is_admin: { $ne: true } }, { projection: { _id: 1 } })
    .sort({ _id: -1 })
    .limit(400)
    .toArray();
  if (!roots.length) return [];
  const replied = new Set(
    (await comments.find({ post_id: { $in: ids }, writer_id: writerId, reply_to_id: { $in: roots.map((r) => r._id) } }, { projection: { reply_to_id: 1 } }).toArray()).map((r) => r.reply_to_id),
  );
  return roots.filter((r) => !replied.has(r._id)).map((r) => r._id);
}

export const fmt = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}k` : n.toLocaleString("en"));
