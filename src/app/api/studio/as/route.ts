import { col } from "@/lib/db";
import { getAdmin, startStudioAs } from "@/lib/auth";
import { logWriter, sameSite } from "@/lib/writerAuth";

export const dynamic = "force-dynamic";

/**
 * Admin panel → "Open Writer Studio": the admin sees and uses the Studio exactly as this
 * writer, without knowing their password. "Back to admin" in the Studio ends it.
 */
export async function POST(req: Request) {
  const admin = await getAdmin();
  if (!admin || !sameSite(req)) return Response.redirect(new URL("/newlogin/", req.url), 303);
  const fd = await req.formData().catch(() => null);
  const writerId = Number(fd?.get("writer_id")) || 0;
  const m = writerId ? await (await col.members()).findOne({ writer_id: writerId }) : null;
  if (!m) return Response.redirect(new URL(`/newlogin/writers/edit/${writerId}/?err=${encodeURIComponent("This writer has no login yet.")}`, req.url), 303);
  await startStudioAs(admin._id, m._id);
  await logWriter({ writerId, memberId: m._id }, "Admin opened Writer Studio", { detail: `by admin ${admin.username}` });
  return Response.redirect(new URL("/studio/", req.url), 303);
}
