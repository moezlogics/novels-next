import { col } from "@/lib/db";
import { getAdmin } from "@/lib/auth";
import { thumbUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Admin-only: published novels for pickers. ?q= searches the title, ?ids=1,2 returns those novels. */
export async function GET(req: Request) {
  if (!(await getAdmin())) return Response.json({ items: [] }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const posts = await col.posts();
  const ids = (sp.get("ids") || "")
    .split(",")
    .map((x) => parseInt(x, 10))
    .filter((x) => x > 0)
    .slice(0, 50);
  const q = (sp.get("q") || "").trim().slice(0, 80);
  const not = parseInt(sp.get("not") || "", 10) || 0;
  const rows = ids.length
    ? await posts.find({ _id: { $in: ids } }, { projection: { title: 1, image: 1, status: 1 } }).toArray()
    : await posts
        .find({ status: "active", _id: { $ne: not }, ...(q ? { title: { $regex: esc(q), $options: "i" } } : {}) }, { projection: { title: 1, image: 1, status: 1 } })
        .sort({ _id: -1 })
        .limit(20)
        .toArray();
  return Response.json(
    { items: rows.map((p) => ({ id: p._id, title: p.title, img: p.image ? thumbUrl(p.image, 200) : "", live: p.status === "active" })) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
