import { col } from "@/lib/db";
import { checkPassword, hashPassword, startMemberSession } from "@/lib/auth";
import { fail, logWriter, passwordProblem, WRITER_TTL, writerApi } from "@/lib/writerAuth";
import { sealPassword } from "@/lib/pwVault";

export const dynamic = "force-dynamic";

/**
 * New password. The first time (admin's temporary password) the old one isn't asked again.
 * Every other device is logged out; this one stays in.
 */
export async function POST(req: Request) {
  const ctx = await writerApi(req, { allowTemp: true });
  if (ctx instanceof Response) return ctx;
  if (ctx.admin) return fail("You opened this Studio as admin. Set the writer's password from the admin panel instead.");
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const current = String(b.current ?? "");
  const next = String(b.next ?? "");
  const first = !!ctx.m.must_change_pw;
  if (!first && !(await checkPassword(current, ctx.m.password_hash))) return fail("Your current password is wrong.");
  const problem = passwordProblem(next, ctx.m.email);
  if (problem) return fail(problem);
  if (await checkPassword(next, ctx.m.password_hash)) return fail("Choose a password you haven't used here before.");

  const members = await col.members();
  const v = (ctx.m.sess_v || 0) + 1;
  await members.updateOne({ _id: ctx.m._id }, { $set: { password_hash: await hashPassword(next), pw_enc: sealPassword(next), must_change_pw: false, sess_v: v } });
  await startMemberSession({ ...ctx.m, sess_v: v }, WRITER_TTL);
  await logWriter({ writerId: ctx.w._id, memberId: ctx.m._id }, first ? "Set their own password" : "Changed password");
  return Response.json({ ok: true });
}
