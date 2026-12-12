import { col, nextId } from "@/lib/db";
import { slugify } from "@/lib/utils";
import { fail, logWriter, ownPost, writerApi } from "@/lib/writerAuth";
import { stateOf } from "@/lib/studio";
import { noLinks, textToHtml } from "@/lib/writerText";
import type { Post } from "@/lib/types";

export const dynamic = "force-dynamic";

const PHOTO = /^image\/(jpeg|png|webp)$/;
const MAX_WAITING = 3;

async function saveCover(f: FormDataEntryValue | null, alt: string, slug: string): Promise<string | Response | null> {
  if (!(f instanceof File) || !f.size) return null;
  if (!PHOTO.test(f.type) || /\.svg$/i.test(f.name)) return fail("Please choose a JPG, PNG or WebP picture.");
  if (f.size > 8 * 1024 * 1024) return fail("That picture is too big (8 MB max).");
  const { saveImage } = await import("@/lib/storage");
  try {
    const file = new File([await f.arrayBuffer()], `${slug || "novel-cover"}.${f.type.split("/")[1]}`, { type: f.type });
    return (await saveImage(file, { alt })).path;
  } catch {
    return fail("That picture couldn't be read. Try another one.");
  }
}

/** A free /slug/ (novels, writers, categories and pages share the same URL space). Admin can change it when approving. */
async function freeSlug(title: string, id: number) {
  const base = slugify(title).slice(0, 80) || `novel-${id}`;
  for (let i = 0; i < 30; i++) {
    const s = i ? `${base}-${i + 1}` : base;
    const [p, w, c, pg] = await Promise.all([
      (await col.posts()).findOne({ slug: s }, { projection: { _id: 1 } }),
      (await col.writers()).findOne({ slug: s }, { projection: { _id: 1 } }),
      (await col.categories()).findOne({ slug: s }, { projection: { _id: 1 } }),
      (await col.pages()).findOne({ slug: s }, { projection: { _id: 1 } }),
    ]);
    if (!p && !w && !c && !pg) return s;
  }
  return `${base}-${id}`;
}

/**
 * Writer Studio novels.
 *  create  → a new text (episode) novel, saved as a draft that waits for admin review
 *  update  → change it while it is still waiting / not approved (sent again for review)
 *  cover   → a live novel's new cover, as a request the admin approves
 * Live novels' title, description, category, slug and SEO are never changed here.
 */
export async function POST(req: Request) {
  const ctx = await writerApi(req, { json: false });
  if (ctx instanceof Response) return ctx;
  const fd = await req.formData().catch(() => null);
  if (!fd) return fail("Bad request");
  const { w, m } = ctx;
  const who = { writerId: w._id, memberId: m._id };
  const op = String(fd.get("op") ?? "");
  const posts = await col.posts();

  if (op === "cover") {
    const p = await ownPost(w._id, parseInt(String(fd.get("id")), 10) || 0);
    if (!p) return fail("This novel isn't yours.", 403);
    if (stateOf(p) !== "live") return fail("Change the cover in Details while the novel is in review.");
    const image = await saveCover(fd.get("cover"), p.title, p.slug);
    if (image instanceof Response) return image;
    if (!image) return fail("Choose a picture first.");
    const reqs = await col.coverRequests();
    await reqs.deleteMany({ post_id: p._id, status: "pending" });
    await reqs.insertOne({ _id: await nextId("cover_requests"), post_id: p._id, writer_id: w._id, image, status: "pending", created_at: new Date(), decided_at: null });
    await logWriter(who, "Asked for a new cover", { post_id: p._id, detail: p.title });
    return Response.json({ ok: true });
  }

  const title = String(fd.get("title") ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
  const description = noLinks(String(fd.get("description") ?? ""), 20000);
  const categoryId = parseInt(String(fd.get("category")), 10) || 0;
  if (title.length < 2) return fail("Please write the novel's name.");
  if (description.length < 30) return fail("Please write a few lines about the novel (at least 30 letters).");
  if (!(await (await col.categories()).findOne({ _id: categoryId }, { projection: { _id: 1 } }))) return fail("Please choose a category.");

  if (op === "create") {
    if ((await posts.countDocuments({ writer_id: w._id, review: "pending" })) >= MAX_WAITING) return fail(`You already have ${MAX_WAITING} novels waiting for review. Please wait for those first.`);
    const id = await nextId("posts");
    const slug = await freeSlug(title, id);
    const image = await saveCover(fd.get("cover"), title, slug);
    if (image instanceof Response) return image;
    if (!image) return fail("Please add a cover picture.");
    const now = new Date();
    const doc: Post = {
      _id: id,
      title,
      slug,
      category_id: categoryId,
      additional_categories: [],
      category_ids: [categoryId],
      writer_id: w._id,
      series_id: null,
      season_number: null,
      description: textToHtml(description),
      image,
      read_online_url: "",
      read_mode: "text",
      download_url: "",
      file_size: "",
      file_type: "",
      pages: null,
      posted_date: now,
      updated_at: now,
      status: "draft",
      is_featured: false,
      meta_title: "",
      meta_description: "",
      views: 0,
      reads: 0,
      downloads: 0,
      review: "pending",
      review_note: "",
      submitted_at: now,
    };
    await posts.insertOne(doc);
    await logWriter(who, "Sent a new novel for review", { post_id: id, detail: title });
    return Response.json({ ok: true, id });
  }

  if (op === "update") {
    const p = await ownPost(w._id, parseInt(String(fd.get("id")), 10) || 0);
    if (!p) return fail("This novel isn't yours.", 403);
    const st = stateOf(p);
    if (st !== "review" && st !== "rejected") return fail("Only Kitab Nagri can change a novel after it is approved.", 403);
    const image = await saveCover(fd.get("cover"), title, p.slug);
    if (image instanceof Response) return image;
    await posts.updateOne(
      { _id: p._id, writer_id: w._id, status: "draft" },
      { $set: { title, description: textToHtml(description), category_id: categoryId, category_ids: [categoryId], additional_categories: [], ...(image ? { image } : {}), review: "pending", review_note: "", submitted_at: new Date(), updated_at: new Date() } },
    );
    await logWriter(who, st === "rejected" ? "Sent a novel again for review" : "Edited a novel in review", { post_id: p._id, detail: title });
    return Response.json({ ok: true, id: p._id });
  }

  return fail("Unknown action");
}
