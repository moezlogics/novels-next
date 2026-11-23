import { col } from "@/lib/db";
import { getMemberId } from "@/lib/auth";
import { getPostsByIdsOrdered } from "@/lib/data";

export const dynamic = "force-dynamic";

const MAX = 500; // saved novels per account
const noStore = { "Cache-Control": "private, no-store" };

/** "Save for later" list of a signed-in reader (guests keep theirs in the browser). */
export async function GET() {
  const mid = await getMemberId();
  if (!mid) return Response.json({ signedIn: false, items: [] }, { headers: noStore });
  const rows = await (await col.saved()).find({ member_id: mid }, { projection: { post_id: 1, created_at: 1 } }).sort({ created_at: -1 }).limit(MAX).toArray();
  const ts = new Map(rows.map((r) => [r.post_id, new Date(r.created_at).getTime()]));
  const cards = await getPostsByIdsOrdered(rows.map((r) => r.post_id));
  return Response.json({ signedIn: true, items: cards.map((c) => ({ ...c, ts: ts.get(c.id) || 0 })) }, { headers: noStore });
}

/** Add one or more novels: { post_ids: number[] } (also used once to copy a guest's list into the account). */
export async function POST(req: Request) {
  const mid = await getMemberId();
  if (!mid) return Response.json({ ok: false, error: "Please sign in." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const ids = [...new Set((Array.isArray(b.post_ids) ? b.post_ids : [b.post_id]).map((x: unknown) => parseInt(String(x), 10)).filter((x: number) => x > 0))].slice(0, MAX) as number[];
  if (!ids.length) return Response.json({ ok: false, error: "Nothing to save." }, { status: 400 });
  const saved = await col.saved();
  if ((await saved.countDocuments({ member_id: mid })) >= MAX) return Response.json({ ok: false, error: `You can save up to ${MAX} novels. Remove some first.` }, { status: 400 });
  const real = await (await col.posts()).find({ _id: { $in: ids }, status: "active" }, { projection: { _id: 1 } }).toArray();
  const now = Date.now();
  if (real.length)
    await saved.bulkWrite(
      real.map((p, i) => ({
        updateOne: { filter: { member_id: mid, post_id: p._id }, update: { $setOnInsert: { member_id: mid, post_id: p._id, created_at: new Date(now - i) } }, upsert: true },
      })),
      { ordered: false },
    );
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  const mid = await getMemberId();
  if (!mid) return Response.json({ ok: false }, { status: 401 });
  const pid = parseInt(new URL(req.url).searchParams.get("post_id") || "", 10);
  if (pid) await (await col.saved()).deleteOne({ member_id: mid, post_id: pid });
  return Response.json({ ok: true });
}
