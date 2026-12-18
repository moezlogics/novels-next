import "server-only";
import { searchNovels, searchWriters, type WriterHit } from "./search";
import { unstable_cache } from "next/cache";
import { col } from "./db";
import { extractDriveId } from "./utils";
import type { Post, PostCard } from "./types";
import { novelWords, type NovelWords } from "./novelWords";

const TAGS = { tags: ["content"], revalidate: 3600 };

export interface ImageText {
  alt: string;
  title: string;
  caption: string;
  description: string;
}

/** Alt text, title, caption and description of stored images (written by AI or the admin). */
export const getImageText = unstable_cache(
  async (paths: string[]): Promise<Record<string, ImageText>> => {
    const list = [...new Set(paths.filter(Boolean).map((p) => p.replace(/^\/+/, "")))];
    if (!list.length) return {};
    const rows = await (await col.media()).find({ path: { $in: list } }, { projection: { path: 1, alt_text: 1, title: 1, caption: 1, description: 1 } }).toArray();
    return Object.fromEntries(rows.map((m) => [m.path, { alt: m.alt_text || "", title: m.title || "", caption: m.caption || "", description: m.description || "" }]));
  },
  ["image-text"],
  { tags: ["media", "content"], revalidate: 3600 },
);

/** Give <img> tags in stored HTML their alt/title from the media library when they have none. */
export function withImageText(html: string, text: Record<string, ImageText>): string {
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = tag.match(/\ssrc=["']([^"']+)["']/i)?.[1] || "";
    const key = src.replace(/^https?:\/\/[^/]+/i, "").replace(/^\/+/, "").replace(/-[wx]\d{3,4}\.webp$/i, ".webp");
    const t = text[key];
    if (!t) return tag;
    let out = tag;
    const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    if (t.alt && !/\salt=["'][^"']+["']/i.test(out)) out = out.replace(/\salt=["']\s*["']/i, "").replace(/<img\b/i, `<img alt="${esc(t.alt)}"`);
    if (t.title && !/\stitle=/i.test(out)) out = out.replace(/<img\b/i, `<img title="${esc(t.title)}"`);
    return out;
  });
}

/** Image paths used inside stored HTML. */
export function htmlImagePaths(html: string): string[] {
  return [...String(html || "").matchAll(/<img\b[^>]*\ssrc=["']([^"']+)["']/gi)].map((m) => m[1].replace(/^https?:\/\/[^/]+/i, "").replace(/^\/+/, "").replace(/-[wx]\d{3,4}\.webp$/i, ".webp"));
}

function escRx(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function writerNames(ids: (number | null)[]): Promise<Map<number, { name: string; slug: string }>> {
  const uniq = [...new Set(ids.filter((x): x is number => typeof x === "number"))];
  const map = new Map<number, { name: string; slug: string }>();
  if (!uniq.length) return map;
  const rows = await (await col.writers()).find({ _id: { $in: uniq } }, { projection: { name: 1, slug: 1 } }).toArray();
  rows.forEach((w) => map.set(w._id, { name: w.name, slug: w.slug }));
  return map;
}

async function toCards(posts: Pick<Post, "_id" | "title" | "slug" | "image" | "writer_id">[]): Promise<PostCard[]> {
  const wm = await writerNames(posts.map((p) => p.writer_id));
  return posts.map((p) => ({
    id: p._id,
    title: p.title,
    slug: p.slug,
    image: p.image || "",
    writer_name: (p.writer_id && wm.get(p.writer_id)?.name) || "Unknown Author",
  }));
}

const CARD_PROJ = { title: 1, slug: 1, image: 1, writer_id: 1 } as const;

// ── Navigation ───────────────────────────────────────────────
export interface NavLink {
  label: string;
  url: string;
  children: NavLink[];
}

async function buildTree(kind: "menu" | "footerMenu"): Promise<{ id: number; label: string; url: string; parent_id: number; children: { id: number; label: string; url: string }[] }[]> {
  const rows = await (await col[kind]()).find({}).sort({ sort_order: 1, _id: 1 }).toArray();
  const byId = new Map(rows.map((r) => [r._id, { id: r._id, label: r.label, url: r.url, parent_id: r.parent_id || 0, children: [] as { id: number; label: string; url: string }[] }]));
  const roots: ReturnType<typeof byId.get>[] = [];
  for (const item of byId.values()) {
    if (item.parent_id && byId.has(item.parent_id)) byId.get(item.parent_id)!.children.push({ id: item.id, label: item.label, url: item.url });
    else roots.push(item);
  }
  return roots as NonNullable<ReturnType<typeof byId.get>>[];
}

export const getNavMenu = unstable_cache(async () => buildTree("menu"), ["nav-menu"], TAGS);
export const getFooterMenu = unstable_cache(async () => buildTree("footerMenu"), ["footer-menu"], TAGS);

// ── Home ─────────────────────────────────────────────────────
export const getCarouselCategories = unstable_cache(
  async () => {
    const rows = await (await col.categories()).find({}, { projection: { name: 1, slug: 1, image: 1 } }).sort({ name: 1 }).toArray();
    return rows.map((c) => ({ id: c._id, name: c.name, slug: c.slug, image: c.image || "" }));
  },
  ["carousel-cats"],
  TAGS,
);

export const getCarouselWriters = unstable_cache(
  async () => {
    const ids = await (await col.posts()).distinct("writer_id", { status: "active" });
    const rows = await (await col.writers())
      .find({ _id: { $in: ids.filter((x): x is number => typeof x === "number") } }, { projection: { name: 1, slug: 1, profile_pic: 1 } })
      .toArray();
    rows.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
    return rows.map((w) => ({ id: w._id, name: w.name, slug: w.slug, image: w.profile_pic && !/default/i.test(w.profile_pic) ? w.profile_pic : "" }));
  },
  ["carousel-writers"],
  TAGS,
);

export const getRecentPosts = unstable_cache(
    async (limit: number = 24) => {
      const rows = await (await col.posts()).find({ status: "active" }, { projection: CARD_PROJ }).sort({ _id: -1 }).limit(limit).toArray();
      return toCards(rows);
    },
      ["recent-posts"],
      TAGS,
);

export const getPostsByIdsOrdered = unstable_cache(
  async (ids: number[]) => {
    if (!ids.length) return [];
    const rows = await (await col.posts()).find({ _id: { $in: ids }, status: "active" }, { projection: CARD_PROJ }).toArray();
    const cards = await toCards(rows);
    const byId = new Map(cards.map((c) => [c.id, c]));
    return ids.map((id) => byId.get(id)).filter(Boolean) as PostCard[];
  },
  ["posts-by-ids"],
  TAGS,
);

export const getTrendingPosts = unstable_cache(
  async (limit: number = 8) => {
    const rows = await (await col.posts())
      .find({ status: "active", $or: [{ reads: { $gt: 0 } }, { views: { $gt: 0 } }] }, { projection: CARD_PROJ })
      .sort({ reads: -1, views: -1 })
      .limit(limit)
      .toArray();
    return toCards(rows);
  },
  ["trending-posts"],
  { tags: ["content"], revalidate: 900 },
);

// ── Slug resolution (category → writer → post → page, same order as router.php) ──
export type SlugKind = { kind: "category"; id: number } | { kind: "writer"; id: number } | { kind: "post"; id: number } | { kind: "page"; id: number } | { kind: "none" };

export const resolveSlug = unstable_cache(
  async (slug: string): Promise<SlugKind> => {
    const s = decodeURIComponent(slug).toLowerCase();
    const cat = await (await col.categories()).findOne({ slug: s }, { projection: { _id: 1 } });
    if (cat) return { kind: "category", id: cat._id };
    const w = await (await col.writers()).findOne({ slug: s }, { projection: { _id: 1 } });
    if (w) return { kind: "writer", id: w._id };
    const p = await (await col.posts()).findOne({ slug: s, status: "active" }, { projection: { _id: 1 } });
    if (p) return { kind: "post", id: p._id };
    const pg = await (await col.pages()).findOne({ slug: s, status: "publish" }, { projection: { _id: 1 } });
    if (pg) return { kind: "page", id: pg._id };
    return { kind: "none" };
  },
  ["resolve-slug"],
  TAGS,
);

// ── Text episode (reader API) ───────────────────────────────
/** One text episode of a live "text" novel — null for drafts, deleted or PDF-mode novels. */
const readableChapter = unstable_cache(
  async (id: number): Promise<{ id: number; pid: number; title: string; body: string; release: number } | null> => {
    const c = await (await col.chapters()).findOne({ _id: id, status: { $in: ["published", "scheduled"] } });
    if (!c) return null;
    const p = await (await col.posts()).findOne({ _id: c.post_id, status: "active" }, { projection: { read_mode: 1 } });
    if (!p || p.read_mode !== "text") return null;
    return { id: c._id, pid: c.post_id, title: c.title, body: c.body, release: c.status === "scheduled" && c.publish_at ? +new Date(c.publish_at) : 0 };
  },
  ["readable-chapter-v2"],
  TAGS,
);

/** Live now? A scheduled episode counts once its time has come (the timer flips it soon after). */
export async function getReadableChapter(id: number) {
  const c = await readableChapter(id);
  if (!c) return null;
  return c.release && c.release > Date.now() ? { ...c, early: true as const } : c;
}

// ── Single novel ─────────────────────────────────────────────
export interface NovelDetail {
  id: number;
  title: string;
  slug: string;
  description: string;
  image: string;
  read_online_url: string;
  episodes: { title: string; links: { url: string; label: string; driveId: string }[] }[];
  /** "text" = episodes are read in the site's own text reader (no PDF / download). */
  read_mode: "file" | "text";
  /** read / download button texts and the episode list heading (admin can change them per novel) */
  words: NovelWords;
  /** Live and scheduled episodes in order. `soon` = scheduled: `at` is its release time and it
   *  counts as live once that time has passed (checked at render and in the browser). */
  chapters: { id: number; title: string; words: number; at: string; soon?: true }[];
  pdf_size: number;
  download_url: string;
  file_size: string;
  file_type: string;
  pages: number | null;
  posted_date: string;
  updated_at: string;
  meta_title: string;
  meta_description: string;
  writer: { id: number; name: string; slug: string; short_bio: string; profile_pic: string } | null;
  category: { id: number; name: string; slug: string } | null;
  categories: { name: string; slug: string }[];
  series: { name: string; slug: string } | null;
  season_number: number | null;
  seasons: { id: number; title: string; slug: string; season_number: number | null }[];
  stats: { views: number; reads: number; downloads: number };
  facts: Record<string, unknown>;
  related: PostCard[];
  relatedWriter: PostCard[];
  relatedCategory: PostCard[];
  product: { slug: string; price: number; sale_price: number | null; stock: number } | null;
}

export const getNovel = unstable_cache(
  async (id: number): Promise<NovelDetail | null> => {
    const p = await (await col.posts()).findOne({ _id: id });
    if (!p) return null;
    const textMode = p.read_mode === "text";
    const words = novelWords(p);
    const [writer, cats, series, product, chapterDocs] = await Promise.all([
      p.writer_id ? (await col.writers()).findOne({ _id: p.writer_id }) : null,
      (await col.categories()).find({ _id: { $in: p.category_ids || [] } }, { projection: { name: 1, slug: 1 } }).toArray(),
      p.series_id ? (await col.series()).findOne({ _id: p.series_id }) : null,
      (await col.products()).findOne({ post_id: p._id, status: "active" }, { projection: { slug: 1, price: 1, sale_price: 1, stock: 1 } }),
      textMode
        ? (await col.chapters())
            .find({ post_id: p._id, status: { $in: ["published", "scheduled"] } }, { projection: { title: 1, words: 1, status: 1, publish_at: 1, published_at: 1, created_at: 1 } })
            .sort({ order: 1, _id: 1 })
            .toArray()
        : [],
    ]);
    const catById = new Map(cats.map((c) => [c._id, c]));
    const categories = (p.category_ids || []).map((cid) => catById.get(cid)).filter(Boolean).map((c) => ({ name: c!.name, slug: c!.slug }));
    const primary = p.category_id ? catById.get(p.category_id) : null;

    const posts = await col.posts();
    const seasonsRaw = p.series_id
      ? await posts.find({ series_id: p.series_id, status: "active" }, { projection: { title: 1, slug: 1, season_number: 1 } }).sort({ season_number: 1, _id: 1 }).toArray()
      : [];
    type Card = { _id: number; title: string; slug: string; image: string; writer_id: number | null };
    const seasonIds = seasonsRaw.map((s) => s._id);
    const picked = (p.related_ids || []).filter((x) => x !== p._id).slice(0, 4);
    const pickedRows = picked.length ? await posts.find({ _id: { $in: picked }, status: "active" }, { projection: CARD_PROJ }).toArray() : [];
    const manual = picked.map((id) => pickedRows.find((r) => r._id === id)).filter((r): r is (typeof pickedRows)[number] => !!r);

    // "Related Novels" under the info table (always 4):
    // 1) picked by hand in the editor  2) same writer  3) same main category  4) newest
    const related: Card[] = [...manual];
    const taken = () => [p._id, ...seasonIds, ...related.map((r) => r._id)]; // seasons already have their own bar
    const fill = async (q: Record<string, unknown>) => {
      if (related.length >= 4) return;
      related.push(...(await posts.find({ status: "active", _id: { $nin: taken() }, ...q }, { projection: CARD_PROJ }).sort({ _id: -1 }).limit(4 - related.length).toArray()));
    };
    if (p.writer_id) await fill({ writer_id: p.writer_id });
    if (p.category_id) await fill({ category_ids: p.category_id });
    await fill({});

    // lists lower on the page never repeat a novel shown above
    const relW: Card[] = p.writer_id ? await posts.find({ status: "active", writer_id: p.writer_id, _id: { $nin: taken() } }, { projection: CARD_PROJ }).sort({ _id: -1 }).limit(4).toArray() : [];
    const relC: Card[] = p.category_id
      ? await posts.find({ status: "active", category_ids: p.category_id, _id: { $nin: [...taken(), ...relW.map((r) => r._id)] } }, { projection: CARD_PROJ }).sort({ _id: -1 }).limit(4).toArray()
      : [];

    return {
      id: p._id,
      title: p.title,
      slug: p.slug,
      description: p.description || "",
      image: p.image || "",
      read_online_url: p.read_online_url || "",
      episodes: (p.episodes || [])
        .map((e, i) => ({ title: e.title || `Episode ${i + 1}`, links: (e.links || []).filter((l) => l?.url).map((l) => ({ url: l.url, label: l.label || "", driveId: extractDriveId(l.url) || "" })) }))
        .filter((e) => e.links.length),
      read_mode: textMode ? "text" : "file",
      words,
      chapters: chapterDocs.map((c, i) =>
        c.status === "scheduled" && c.publish_at
          ? { id: c._id, title: c.title || `Episode ${i + 1}`, words: c.words || 0, at: new Date(c.publish_at).toISOString(), soon: true as const }
          : { id: c._id, title: c.title || `Episode ${i + 1}`, words: c.words || 0, at: new Date(c.published_at || c.created_at).toISOString() },
      ),
      pdf_size: p.pdf_size || 0,
      download_url: p.download_url || "",
      file_size: p.file_size || "",
      file_type: p.file_type || "",
      pages: p.pages ?? null,
      posted_date: new Date(p.posted_date).toISOString(),
      updated_at: new Date(p.updated_at || p.posted_date).toISOString(),
      meta_title: p.meta_title || "",
      meta_description: p.meta_description || "",
      stats: { views: p.views || 0, reads: p.reads || 0, downloads: p.downloads || 0 },
      facts: (p.facts?.data || {}) as Record<string, unknown>,
      writer: writer ? { id: writer._id, name: writer.name, slug: writer.slug, short_bio: writer.short_bio || "", profile_pic: writer.profile_pic || "" } : null,
      category: primary ? { id: primary._id, name: primary.name, slug: primary.slug } : null,
      categories,
      series: series ? { name: series.name, slug: series.slug } : null,
      season_number: p.season_number ?? null,
      seasons: seasonsRaw.map((s) => ({ id: s._id, title: s.title, slug: s.slug, season_number: s.season_number ?? null })),
      related: await toCards(related),
      relatedWriter: await toCards(relW),
      relatedCategory: await toCards(relC),
      product: product ? { slug: product.slug, price: product.price, sale_price: product.sale_price ?? null, stock: product.stock } : null,
    };
  },
  ["novel-v1-s2"],
  TAGS,
);

export interface CommentView {
  id: number;
  parent_id: number | null;
  reply_to: string;
  name: string;
  is_admin: boolean;
  message: string;
  created_at: string;
  avatar: string;
  /** The novel's own writer (from their Writer Studio account). */
  writer?: boolean;
  /** The novel's writer liked this comment. */
  liked?: boolean;
  /** Only on the reader's own just-posted comment while it waits for review. */
  pending?: boolean;
}

export function toCommentView(
  r: { _id: number; parent_id: number | null; reply_to?: string | null; name: string; is_admin: boolean; message: string; created_at: Date; by_writer?: boolean; writer_liked?: boolean },
  avatar = "",
): CommentView {
  return {
    ...(r.by_writer ? { writer: true } : {}),
    ...(r.writer_liked ? { liked: true } : {}),
    id: r._id,
    parent_id: r.parent_id ?? null,
    reply_to: r.reply_to || "",
    name: r.name,
    is_admin: !!r.is_admin,
    message: r.message,
    created_at: new Date(r.created_at).toISOString(),
    avatar: avatar && !/default_avatar/i.test(avatar) ? avatar : "",
  };
}

async function loadComments(postId: number): Promise<CommentView[]> {
  const rows = await (await col.comments())
    .find({ post_id: postId, status: "approved" }, { projection: { email: 0, ip_address: 0, msg_hash: 0, flag_reason: 0 } })
    .sort({ _id: 1 })
    .limit(1000)
    .toArray();
  const mids = [...new Set(rows.map((r) => r.member_id).filter((x): x is number => !!x))];
  const wids = [...new Set(rows.map((r) => r.writer_id).filter((x): x is number => !!x))];
  const [members, writers] = await Promise.all([
    mids.length ? (await col.members()).find({ _id: { $in: mids } }, { projection: { profile_pic: 1 } }).toArray() : [],
    wids.length ? (await col.writers()).find({ _id: { $in: wids } }, { projection: { profile_pic: 1 } }).toArray() : [],
  ]);
  const pics = new Map(members.map((m) => [m._id, m.profile_pic || ""]));
  // writer accounts: always the writer profile photo (the same one shown everywhere)
  const wpics = new Map(writers.map((w) => [w._id, w.profile_pic || ""]));
  return rows.map((r) => toCommentView(r, (r.writer_id && wpics.get(r.writer_id)) || (r.member_id ? pics.get(r.member_id) || "" : "")));
}

/** Cached per novel: a new comment only refreshes that novel's page, not the whole site. */
export function getComments(postId: number): Promise<CommentView[]> {
  return unstable_cache(() => loadComments(postId), ["comments-v2", String(postId)], {
    tags: ["content", "comments", `comments-${postId}`],
    revalidate: 3600,
  })();
}

// ── Archives ─────────────────────────────────────────────────
export const getCategory = unstable_cache(
  async (id: number) => {
    const c = await (await col.categories()).findOne({ _id: id });
    return c ? { id: c._id, name: c.name, h1: c.h1 || "", slug: c.slug, description: c.description || "", image: c.image || "", meta_title: c.meta_title || "", meta_description: c.meta_description || "" } : null;
  },
  ["category-v2"],
  TAGS,
);

/** Categories a writer's novels are in (most used first) and the dates of the first/last novel. */
export const getWriterGenres = unstable_cache(
  async (writerId: number) => {
    const posts = await (await col.posts()).find({ status: "active", writer_id: writerId }, { projection: { category_ids: 1, posted_date: 1, updated_at: 1 } }).toArray();
    const count = new Map<number, number>();
    for (const p of posts) for (const c of p.category_ids || []) count.set(c, (count.get(c) || 0) + 1);
    const ids = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 10);
    const cats = ids.length ? await (await col.categories()).find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray() : [];
    const byId = new Map(cats.map((c) => [c._id, c.name]));
    const dates = posts.map((p) => new Date(p.posted_date).getTime()).filter((t) => !Number.isNaN(t));
    const mod = posts.map((p) => new Date(p.updated_at || p.posted_date).getTime()).filter((t) => !Number.isNaN(t));
    return {
      names: ids.map((id) => byId.get(id)).filter(Boolean) as string[],
      first: dates.length ? new Date(Math.min(...dates)).toISOString() : undefined,
      last: mod.length ? new Date(Math.max(...mod)).toISOString() : undefined,
    };
  },
  ["writer-genres-v1"],
  TAGS,
);

export const getWriter = unstable_cache(
  async (id: number) => {
    const w = await (await col.writers()).findOne({ _id: id });
    return w
      ? { id: w._id, name: w.name, slug: w.slug, bio: w.bio || "", short_bio: w.short_bio || "", profile_pic: w.profile_pic || "", meta_title: w.meta_title || "", meta_description: w.meta_description || "", socials: w.socials || {}, facts: (w.facts?.data || {}) as Record<string, unknown> }
      : null;
  },
  ["writer-v3"],
  TAGS,
);

export interface ArchiveFilter {
  categoryId?: number;
  writerId?: number;
  search?: string;
}

function archiveQuery(f: ArchiveFilter) {
  const q: Record<string, unknown> = { status: "active" };
  if (f.categoryId) q.category_ids = f.categoryId;
  if (f.writerId) q.writer_id = f.writerId;
  return q;
}

export const getArchive = unstable_cache(
  async (f: ArchiveFilter, page: number = 1, limit: number = 12) => {
    const posts = await col.posts();
    const q = archiveQuery(f);
    if (f.search) {
      // smart search: best match first (name, then writer, then description), spelling mistakes allowed
      const ranked = await searchNovels(f.search);
      const ids = ranked.slice((page - 1) * limit, page * limit).map((r) => r.id);
      const rows = ids.length ? await posts.find({ _id: { $in: ids }, status: "active" }, { projection: CARD_PROJ }).toArray() : [];
      const byId = new Map(rows.map((r) => [r._id, r]));
      const ordered = ids.map((id) => byId.get(id)).filter((r): r is (typeof rows)[number] => !!r);
      return { total: ranked.length, totalPages: Math.ceil(ranked.length / limit), items: await toCards(ordered) };
    }
    const [total, rows] = await Promise.all([
      posts.countDocuments(q),
      posts.find(q, { projection: CARD_PROJ }).sort({ _id: -1 }).skip((page - 1) * limit).limit(limit).toArray(),
    ]);
    return { total, totalPages: Math.ceil(total / limit), items: await toCards(rows) };
  },
  ["archive-v2"],
  TAGS,
);

/** Live search (header): best-matching novels and writers. */
export async function liveSearch(q: string, limit = 12): Promise<{ novels: PostCard[]; writers: WriterHit[] }> {
  if (q.trim().length < 2) return { novels: [], writers: [] };
  const [ranked, writers] = await Promise.all([searchNovels(q), searchWriters(q, 6)]);
  const ids = ranked.slice(0, limit).map((r) => r.id);
  const rows = ids.length ? await (await col.posts()).find({ _id: { $in: ids }, status: "active" }, { projection: CARD_PROJ }).toArray() : [];
  const byId = new Map(rows.map((r) => [r._id, r]));
  return { novels: await toCards(ids.map((id) => byId.get(id)).filter((r): r is (typeof rows)[number] => !!r)), writers };
}

export const getCategoriesWithCounts = unstable_cache(
  async () => {
    const cats = await (await col.categories()).find({ slug: { $gt: "" } }).sort({ name: 1 }).toArray();
    const counts = await (await col.posts())
      .aggregate<{ _id: number; n: number }>([{ $match: { status: "active" } }, { $unwind: "$category_ids" }, { $group: { _id: "$category_ids", n: { $sum: 1 } } }])
      .toArray();
    const cm = new Map(counts.map((c) => [c._id, c.n]));
    return cats.map((c) => ({ id: c._id, name: c.name, slug: c.slug, description: c.description || "", image: c.image || "", count: cm.get(c._id) || 0 }));
  },
  ["cats-with-counts"],
  TAGS,
);

export const getPage = unstable_cache(
  async (id: number) => {
    const p = await (await col.pages()).findOne({ _id: id });
    return p
      ? { id: p._id, title: p.title, slug: p.slug, content: p.content || "", meta_title: p.meta_title || "", meta_description: p.meta_description || "", created_at: new Date(p.created_at).toISOString(), updated_at: new Date(p.updated_at).toISOString() }
      : null;
  },
  ["page-v1"],
  TAGS,
);

export async function getCardsByIds(ids: number[]) {
  if (!ids.length) return [];
  const rows = await (await col.posts()).find({ _id: { $in: ids }, status: "active" }, { projection: { ...CARD_PROJ, pages: 1 } }).toArray();
  const cards = await toCards(rows);
  const pages = new Map(rows.map((r) => [r._id, (r as Post).pages || 0]));
  return cards.map((c) => ({ ...c, pages: pages.get(c.id) || 0 }));
}
