import { col } from "@/lib/db";
import { checkPassword, recordAttempt, startMemberSession, tooManyAttempts } from "@/lib/auth";
import { clientInfo, fail, logWriter, sameSite, WRITER_TTL } from "@/lib/writerAuth";
import { rememberWriterPassword } from "@/lib/pwVault";

export const dynamic = "force-dynamic";

/** Writer Studio login: only accounts an admin linked to a writer profile can log in here. */
export async function POST(req: Request) {
  if (!sameSite(req) || !(req.headers.get("content-type") || "").includes("application/json")) return fail("Bad request", 403);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 160);
  const password = String(b.password ?? "").slice(0, 200);
  if (!email || !password) return fail("Enter your email and password.");

  const { ip } = await clientInfo();
  const keys = [`studio-ip:${ip}`, `studio-email:${email}`];
  for (const k of keys) if (await tooManyAttempts(k)) return fail("Too many wrong tries. Please wait 15 minutes and try again.", 429);

  const members = await col.members();
  const m = await members.findOne({ email });
  const ok = !!m?.writer_id && (await checkPassword(password, m.password_hash));
  await Promise.all(keys.map((k) => recordAttempt(k, ok)));
  if (!m || !ok) return fail("Wrong email or password.", 401);
  if (m.status !== "active") return fail("This login is paused. Please contact Kitab Nagri on WhatsApp.", 403);

  await startMemberSession(m, WRITER_TTL);
  await members.updateOne({ _id: m._id }, { $set: { last_login: new Date() } });
  await rememberWriterPassword(m, password);
  await logWriter({ writerId: m.writer_id!, memberId: m._id }, "Logged in");
  return Response.json({ ok: true, next: m.must_change_pw ? "/studio/password/" : "/studio/" });
}
