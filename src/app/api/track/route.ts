import { col } from "@/lib/db";
import { getMemberId } from "@/lib/auth";
import { pkDay, pkHour } from "@/lib/studio";

export const dynamic = "force-dynamic";

/** Where the visitor came from (for the writer's stats). "site" = clicked inside Kitab Nagri. */
function source(ref: unknown): "google" | "whatsapp" | "facebook" | "direct" | "site" | "other" {
  const r = String(ref ?? "").slice(0, 300).toLowerCase();
  if (r === "site") return "site";
  if (!r) return "direct";
  if (/google\.|bing\.|yahoo\.|duckduckgo\./.test(r)) return "google";
  if (/whatsapp|wa\.me/.test(r)) return "whatsapp";
  if (/facebook\.|fb\.|instagram\.|messenger\./.test(r)) return "facebook";
  if (/kitabnagri/.test(r)) return "site";
  return "other";
}

/** Lightweight counters: views / reads / downloads (+ the day's numbers for Writer Studio) and episode reads. */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  const id = parseInt(b.id, 10);
  const ev = ["view", "read", "download", "ep"].includes(b.ev) ? (b.ev as string) : "";
  if (!id || !ev) return Response.json({ ok: false }, { status: 400 });

  if (ev === "ep") {
    // one episode opened (the reader sends it once per browser per day)
    const ch = parseInt(b.ch, 10);
    if (ch) await (await col.chapters()).updateOne({ _id: ch, post_id: id, status: "published" }, { $inc: { reads: 1 } });
    return Response.json({ ok: true });
  }

  const field = ev === "view" ? "views" : ev === "read" ? "reads" : "downloads";
  const posts = await col.posts();
  const p = await posts.findOneAndUpdate({ _id: id, status: "active" }, { $inc: { [field]: 1 } }, { projection: { category_id: 1, writer_id: 1 } });
  if (!p) return Response.json({ ok: false }, { status: 404 });

  if (ev !== "download") {
    const day = pkDay();
    const inc: Record<string, number> = ev === "view" ? { views: 1, [`src.${source(b.ref)}`]: 1 } : { reads: 1, [`h.${pkHour()}`]: 1 };
    await (await col.postDaily()).updateOne({ _id: `${id}:${day}` }, { $inc: inc, $setOnInsert: { post_id: id, day, writer_id: p.writer_id ?? null } }, { upsert: true });
  }

  if (ev === "view" && p.category_id) {
    const mid = await getMemberId();
    if (mid) {
      await (await col.memberInterests()).updateOne({ member_id: mid, category_id: p.category_id }, { $inc: { weight: 1 }, $set: { updated_at: new Date() } }, { upsert: true });
    }
  }
  return Response.json({ ok: true });
}
