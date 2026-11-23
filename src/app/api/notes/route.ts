import { col } from "@/lib/db";
import { getMemberId } from "@/lib/auth";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "private, no-store" };

/** A signed-in reader's private note for one novel (guests keep theirs in the browser). */
export async function GET(req: Request) {
  const mid = await getMemberId();
  if (!mid) return Response.json({ signedIn: false, note: null }, { headers: noStore });
  const pid = parseInt(new URL(req.url).searchParams.get("post_id") || "", 10);
  if (!pid) return Response.json({ signedIn: true, note: null }, { headers: noStore });
  const n = await (await col.notes()).findOne({ member_id: mid, post_id: pid });
  return Response.json({ signedIn: true, note: n ? { text: n.text, page: n.page, ts: new Date(n.updated_at).getTime() } : null }, { headers: noStore });
}

export async function PUT(req: Request) {
  const mid = await getMemberId();
  if (!mid) return Response.json({ ok: false }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const pid = parseInt(b.post_id, 10);
  if (!pid) return Response.json({ ok: false }, { status: 400 });
  const text = String(b.text || "").slice(0, 5000);
  const page = Math.min(Math.max(parseInt(b.page, 10) || 0, 0), 100000);
  const notes = await col.notes();
  if (!text.trim() && !page) {
    await notes.deleteOne({ member_id: mid, post_id: pid });
    return Response.json({ ok: true });
  }
  await notes.updateOne({ member_id: mid, post_id: pid }, { $set: { text, page, updated_at: new Date(Number(b.ts) || Date.now()) } }, { upsert: true });
  return Response.json({ ok: true });
}
