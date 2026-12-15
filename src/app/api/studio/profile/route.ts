import { col } from "@/lib/db";
import { bustSite } from "@/lib/admin";
import { cleanSocials } from "@/lib/socials";
import { queueFacts } from "@/lib/entityFacts";
import { fail, logWriter, writerApi } from "@/lib/writerAuth";
import { htmlToText, noLinks, sameText, textToHtml } from "@/lib/writerText";
import type { Writer } from "@/lib/types";

export const dynamic = "force-dynamic";

const PHOTO = /^image\/(jpeg|png|webp)$/;

/**
 * Writer Studio profile: photo, bio, short bio and social links. Never the name, URL or SEO
 * fields (those stay admin-only). The photo is used everywhere the writer appears.
 */
export async function POST(req: Request) {
  const ctx = await writerApi(req, { json: false });
  if (ctx instanceof Response) return ctx;
  const fd = await req.formData().catch(() => null);
  if (!fd) return fail("Bad request");
  const { w, m } = ctx;
  const set: Partial<Writer> = {};
  const changed: string[] = [];

  const photo = fd.get("photo");
  if (photo instanceof File && photo.size > 0) {
    if (!PHOTO.test(photo.type) || /\.svg$/i.test(photo.name)) return fail("Please choose a JPG, PNG or WebP photo.");
    if (photo.size > 8 * 1024 * 1024) return fail("That photo is too big (8 MB max).");
    const { saveImage } = await import("@/lib/storage");
    try {
      const file = new File([await photo.arrayBuffer()], `${w.slug || "writer"}.${photo.type.split("/")[1]}`, { type: photo.type });
      set.profile_pic = (await saveImage(file, { alt: w.name, maxWidth: 800 })).path;
      changed.push("photo");
    } catch {
      return fail("That photo couldn't be read. Try another one.");
    }
  }

  if (fd.has("bio")) {
    const text = noLinks(String(fd.get("bio") ?? ""), 8000);
    if (!sameText(text, htmlToText(w.bio || ""))) {
      set.bio = textToHtml(text);
      changed.push("bio");
    }
  }
  if (fd.has("short_bio")) {
    const sb = noLinks(String(fd.get("short_bio") ?? ""), 600).replace(/\n+/g, " ");
    if (sb !== (w.short_bio || "")) {
      set.short_bio = sb;
      changed.push("short bio");
    }
  }
  if (fd.has("socials")) {
    // the writer sets only social accounts; a website link the admin added stays as it is
    const socials = cleanSocials((k) => String(fd.get(`social_${k}`) ?? ""), true);
    if (w.socials?.website) socials.website = w.socials.website;
    if (JSON.stringify(socials) !== JSON.stringify(w.socials || {})) {
      set.socials = socials;
      changed.push("social links");
    }
  }

  if (!changed.length) return Response.json({ ok: true, changed: 0, photo: w.profile_pic });
  await (await col.writers()).updateOne({ _id: w._id }, { $set: set });
  if (set.profile_pic) await (await col.members()).updateOne({ _id: m._id }, { $set: { profile_pic: set.profile_pic } });
  if (set.bio) queueFacts("writer", w._id);
  bustSite();
  await logWriter({ writerId: w._id, memberId: m._id }, "Updated profile", { detail: changed.join(", ") });
  return Response.json({ ok: true, changed: changed.length, photo: set.profile_pic || w.profile_pic });
}
