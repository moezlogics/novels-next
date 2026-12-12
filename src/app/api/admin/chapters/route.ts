import { getAdmin } from "@/lib/auth";
import { addChapters, bulkChapters, chapterBody, chapterRows, deleteChapter, reorderChapters, saveChapter } from "@/lib/chapters";

export const dynamic = "force-dynamic";

const num = (v: unknown) => Math.max(0, parseInt(String(v ?? ""), 10) || 0);

/** Admin only: text episodes of a novel (list, open, save, add many, bulk actions, delete, reorder). */
export async function POST(req: Request) {
  if (!(await getAdmin())) return Response.json({ ok: false, error: "Please log in again." }, { status: 401 });
  // same-site JSON only (no cross-site form posts)
  const site = req.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin") || !(req.headers.get("content-type") || "").includes("application/json")) {
    return Response.json({ ok: false, error: "Bad request" }, { status: 403 });
  }
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const postId = num(b.postId);
  switch (b.op) {
    case "list":
      return Response.json({ ok: true, rows: await chapterRows(postId) });
    case "get":
      return Response.json({ ok: true, chapter: await chapterBody(num(b.id)) });
    case "save":
      return Response.json(
        await saveChapter({ id: num(b.id), postId, title: String(b.title ?? ""), body: String(b.body ?? ""), status: b.status, at: b.at }),
      );
    case "add-many":
      return Response.json(await addChapters(postId, Array.isArray(b.items) ? b.items : []));
    case "bulk":
      return Response.json(await bulkChapters(postId, b.action, (Array.isArray(b.ids) ? b.ids : []).map(num).filter(Boolean), Array.isArray(b.times) ? b.times : []));
    case "delete":
      return Response.json({ ok: true, rows: await deleteChapter(num(b.id), postId) });
    case "order":
      return Response.json({ ok: true, rows: await reorderChapters(postId, (Array.isArray(b.ids) ? b.ids : []).map(num).filter(Boolean)) });
  }
  return Response.json({ ok: false, error: "Unknown action" }, { status: 400 });
}
