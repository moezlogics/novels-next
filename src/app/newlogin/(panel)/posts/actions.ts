"use server";
import { redirect } from "next/navigation";
import { col, nextId } from "@/lib/db";
import { back, bool, bustSite, imageFrom, int, requireAdmin, str } from "@/lib/admin";
import { pdfSize } from "@/lib/pdfCache";
import { extractDriveId, slugify } from "@/lib/utils";
import { slugMoved } from "@/lib/redirects";
import { queueFacts } from "@/lib/entityFacts";
import { notifyWriter } from "@/lib/studio";
import type { Episode } from "@/lib/types";

async function uniquePostSlug(base: string, exclude?: number) {
  const posts = await col.posts();
  let slug = base || "novel";
  for (let n = 2; n < 300; n++) {
    const hit = await posts.findOne({ slug, ...(exclude ? { _id: { $ne: exclude } } : {}) }, { projection: { _id: 1 } });
    if (!hit) return slug;
    slug = `${base}-${n}`;
  }
  return `${base}-${Date.now()}`;
}

/** {title}-novel-by-{writer} — same slug format as the PHP admin. */
function buildSlug(title: string, writer: string) {
  const t = slugify(title) || "novel";
  if (/-novel-by-[a-z0-9-]+$/.test(t)) return t;
  const w = slugify(writer);
  return w ? `${t}-novel-by-${w}` : t;
}

async function ensureWriter(name: string): Promise<number | null> {
  name = name.trim();
  if (!name) return null;
  const writers = await col.writers();
  const slug = slugify(name);
  const hit = await writers.findOne({ $or: [{ slug }, { name }] });
  if (hit) return hit._id;
  const id = await nextId("writers");
  await writers.insertOne({ _id: id, name, slug: slug || `writer-${id}`, bio: "", short_bio: "", profile_pic: "", meta_title: "", meta_description: "" });
  return id;
}

async function ensureSeries(name: string): Promise<number | null> {
  name = name.trim();
  if (!name) return null;
  const series = await col.series();
  const slug = slugify(name) || "series";
  const hit = await series.findOne({ slug });
  if (hit) return hit._id;
  const id = await nextId("series");
  await series.insertOne({ _id: id, name, slug, created_at: new Date() });
  return id;
}

/** Episodes from the editor: titles, and http(s) links only (max 500 episodes × 10 links). */
function parseEpisodes(json: string): Episode[] {
  try {
    const raw = JSON.parse(json || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .slice(0, 500)
      .map((e: { title?: unknown; links?: unknown }, i: number) => ({
        title: String(e?.title || `Episode ${i + 1}`).replace(/<[^>]*>/g, "").trim().slice(0, 80) || `Episode ${i + 1}`,
        links: (Array.isArray(e?.links) ? e.links : [])
          .map((l: { url?: unknown; label?: unknown }) => ({ url: String(l?.url || "").trim().slice(0, 600), label: String(l?.label || "").replace(/<[^>]*>/g, "").trim().slice(0, 40) }))
          .filter((l: { url: string }) => /^https?:\/\/[^\s]+$/i.test(l.url))
          .slice(0, 10)
          .map((l: { url: string; label: string }) => (l.label ? l : { url: l.url })),
      }))
      .filter((e: Episode) => e.links.length);
  } catch {
    return [];
  }
}

export async function savePost(fd: FormData) {
  await requireAdmin();
  const id = int(fd, "id");
  const title = str(fd, "title", 255);
  if (!title) back(id ? `/newlogin/posts/edit/${id}/` : "/newlogin/posts/new/", "Title is required", "err");

  const writerId = str(fd, "new_writer") ? await ensureWriter(str(fd, "new_writer")) : int(fd, "writer_id");
  const writer = writerId ? await (await col.writers()).findOne({ _id: writerId }) : null;
  const seriesId = str(fd, "new_series") ? await ensureSeries(str(fd, "new_series")) : int(fd, "series_id");
  const season = seriesId ? Math.max(1, int(fd, "season_number") || 1) : null;

  const cats = str(fd, "categories")
    .split(",")
    .map((x) => parseInt(x, 10))
    .filter((x) => x > 0);
  let primary = int(fd, "primary_category");
  if (!primary || !cats.includes(primary)) primary = cats[0] ?? null;
  const additional = cats.filter((c) => c !== primary);

  const posts = await col.posts();
  const existing = id ? await posts.findOne({ _id: id }) : null;
  const wantSlug = slugify(str(fd, "slug"));
  const slug = await uniquePostSlug(wantSlug || (existing?.slug ?? buildSlug(title, writer?.name || "")), id || undefined);

  const readUrl = str(fd, "read_online_url", 512);
  const dlUrl = bool(fd, "same_download") ? readUrl : str(fd, "download_url", 512);
  const posted = str(fd, "posted_date");

  const doc = {
    title,
    slug,
    category_id: primary,
    additional_categories: additional,
    category_ids: primary ? [primary, ...additional] : additional,
    writer_id: writerId,
    series_id: seriesId,
    season_number: season,
    description: str(fd, "description"),
    image: await imageFrom(fd, "image", title),
    read_online_url: readUrl,
    read_mode: (str(fd, "read_mode") === "text" ? "text" : "file") as "text" | "file",
    btn_read: str(fd, "btn_read", 40),
    btn_download: str(fd, "btn_download", 40),
    ep_heading: str(fd, "ep_heading", 30),
    episodes: parseEpisodes(str(fd, "episodes", 200000)),
    related_ids: [...new Set(str(fd, "related_ids", 200).split(",").map((x) => parseInt(x, 10)).filter((x) => x > 0 && x !== id))].slice(0, 4),
    download_url: dlUrl,
    file_size: str(fd, "file_size", 100),
    file_type: str(fd, "file_type", 100) || "PDF",
    pages: int(fd, "pages"),
    status: (str(fd, "status") === "draft" ? "draft" : "active") as "draft" | "active",
    is_featured: bool(fd, "is_featured"),
    meta_title: str(fd, "meta_title", 255),
    meta_description: str(fd, "meta_description", 500),
    updated_at: new Date(),
    posted_date: posted ? new Date(posted) : existing?.posted_date || new Date(),
  };
  // first time the novel goes live (kept for ever after)
  const firstLive = existing?.first_live_at || (existing?.status === "active" ? existing.posted_date : null) || (doc.status === "active" ? new Date() : null);

  // Save the PDF size now so the reader opens with zero extra requests
  const drive = extractDriveId(readUrl);
  const pdf_size = drive ? (existing?.read_online_url === readUrl && existing?.pdf_size) || (await pdfSize(drive)) : 0;

  let newId = id;
  if (existing) {
    await posts.updateOne({ _id: existing._id }, { $set: { ...doc, pdf_size, ...(firstLive ? { first_live_at: firstLive } : {}) } });
    // a writer's novel from Writer Studio, published here = approved
    if (existing.review && doc.status === "active") {
      await posts.updateOne({ _id: existing._id }, { $set: { review: null, review_note: "" } });
      await notifyWriter(existing.writer_id, "approved", `${title} is approved and live now.`, `/studio/novels/${existing._id}/`);
    }
    if (existing.slug !== slug) {
      // A link change only needs a redirect when the old link was public for a while
      // (Google and readers may have it). Drafts and novels live for under a day: none.
      const liveSince = existing.status === "active" ? existing.first_live_at || existing.posted_date : null;
      const wasPublic = !!liveSince && Date.now() - new Date(liveSince).getTime() > 24 * 3600 * 1000;
      await slugMoved(existing.slug, `/${slug}/`, { keepOld: wasPublic });
    }
  }
  else {
    newId = await nextId("posts");
    await posts.insertOne({ _id: newId, ...doc, pdf_size, views: 0, reads: 0, downloads: 0, ...(firstLive ? { first_live_at: firstLive } : {}) });
  }
  if (newId) queueFacts("novel", newId); // characters, setting… for the novel's schema.org data (background)
  bustSite();
  const warn = drive && !pdf_size ? " — but the Drive file is not reachable. Check that it is shared as 'Anyone with the link'." : "";
  back(`/newlogin/posts/edit/${newId}/`, (existing ? "Novel updated ✓" : "Novel published ✓") + warn, warn ? "err" : "ok");
}

export async function deletePost(fd: FormData) {
  await requireAdmin();
  const id = int(fd, "id");
  if (id) {
    // a deleted novel's address goes to its category (or home), never a 404
    const gone = await (await col.posts()).findOne({ _id: id }, { projection: { slug: 1, category_id: 1, status: 1, first_live_at: 1, posted_date: 1 } });
    const cat = gone?.category_id ? await (await col.categories()).findOne({ _id: gone.category_id }, { projection: { slug: 1 } }) : null;
    const since = gone?.status === "active" ? gone.first_live_at || gone.posted_date : null;
    const wasPublic = !!since && Date.now() - new Date(since).getTime() > 24 * 3600 * 1000;
    if (gone?.slug) await slugMoved(gone.slug, cat?.slug ? `/${cat.slug}/` : "/", { keepOld: wasPublic });
    await (await col.posts()).deleteOne({ _id: id });
    await (await col.comments()).deleteMany({ post_id: id });
    bustSite();
  }
  back("/newlogin/posts/", "Novel deleted");
}

export async function bulkPosts(fd: FormData) {
  await requireAdmin();
  const ids = fd
    .getAll("ids")
    .map((x) => parseInt(String(x), 10))
    .filter((x) => x > 0);
  const action = str(fd, "bulk");
  if (!ids.length) back("/newlogin/posts/", "Select at least one novel", "err");
  const posts = await col.posts();
  if (action === "delete") {
    await posts.deleteMany({ _id: { $in: ids } });
    await (await col.comments()).deleteMany({ post_id: { $in: ids } });
  } else if (action === "publish" || action === "draft") {
    const waiting = action === "publish" ? await posts.find({ _id: { $in: ids }, review: { $in: ["pending", "rejected"] } }, { projection: { title: 1, writer_id: 1 } }).toArray() : [];
    await posts.updateMany({ _id: { $in: ids } }, { $set: { status: action === "publish" ? "active" : "draft", updated_at: new Date() } });
    for (const p of waiting) {
      await posts.updateOne({ _id: p._id }, { $set: { review: null, review_note: "", first_live_at: new Date() } });
      await notifyWriter(p.writer_id, "approved", `${p.title} is approved and live now.`, `/studio/novels/${p._id}/`);
    }
  } else if (action === "check") {
    const rows = await posts.find({ _id: { $in: ids } }, { projection: { read_online_url: 1 } }).toArray();
    for (const r of rows) {
      const d = extractDriveId(r.read_online_url);
      if (d) await posts.updateOne({ _id: r._id }, { $set: { pdf_size: await pdfSize(d) } });
    }
  }
  bustSite();
  redirect(`/newlogin/posts/?ok=${encodeURIComponent(`${ids.length} novel(s) updated`)}`);
}
