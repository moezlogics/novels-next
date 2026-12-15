"use server";
import { revalidatePath } from "next/cache";
import { col, nextId } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { int, requireAdmin, str } from "@/lib/admin";
import { logWriter, makePassword, passwordProblem } from "@/lib/writerAuth";
import { openPassword, sealPassword } from "@/lib/pwVault";

/** must: the writer has to choose their own password after logging in with this one */
export type LoginState = { ok?: string; err?: string; password?: string; email?: string; must?: boolean; at?: number } | null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function freeUsername(base: string) {
  const members = await col.members();
  const root = (base.replace(/[^a-z0-9_]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase() || "writer").slice(0, 24);
  for (let i = 0; i < 50; i++) {
    const u = i ? `${root}_${i + 1}` : root;
    if (!(await members.findOne({ username: u }, { projection: { _id: 1 } }))) return u;
  }
  return `${root}_${Date.now().toString(36)}`;
}

/** Admin: the writer's Studio login (create, new or chosen password, log out everywhere, pause, delete, email). */
export async function writerLoginAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  const admin = await requireAdmin();
  const writerId = int(fd, "writer_id") || 0;
  const op = str(fd, "op", 20);
  const [writers, members] = [await col.writers(), await col.members()];
  const w = await writers.findOne({ _id: writerId });
  if (!w) return { err: "Writer not found." };
  const m = await members.findOne({ writer_id: writerId });
  const done = (s: LoginState): LoginState => {
    revalidatePath(`/newlogin/writers/edit/${writerId}/`);
    return { ...s, at: Date.now() };
  };

  if (op === "create") {
    if (m) return { err: "This writer already has a login." };
    const email = str(fd, "email", 160).toLowerCase();
    if (!EMAIL.test(email)) return { err: "Please enter a valid email address." };
    if (await members.findOne({ email }, { projection: { _id: 1 } })) return { err: "This email is already used by another account. Use a different email." };
    const password = makePassword();
    await members.insertOne({
      _id: await nextId("members"),
      google_id: null,
      name: w.name,
      username: await freeUsername(w.slug),
      email,
      phone: null,
      password_hash: await hashPassword(password),
      pw_enc: sealPassword(password),
      profile_pic: w.profile_pic || null,
      bio: null,
      status: "active",
      created_at: new Date(),
      writer_id: writerId,
      created_by: "admin",
      must_change_pw: true,
      sess_v: 0,
      last_login: null,
    });
    return done({ ok: "Login created. Send these details to the writer.", password, email, must: true });
  }

  if (!m) return { err: "This writer has no login yet." };
  // the writer's activity list shows what an admin changed on their login
  const note = (action: string) => logWriter({ writerId, memberId: m._id }, action, { detail: `by admin ${admin.username}` });
  switch (op) {
    case "reset": {
      const password = makePassword();
      await members.updateOne({ _id: m._id }, { $set: { password_hash: await hashPassword(password), pw_enc: sealPassword(password), must_change_pw: true }, $inc: { sess_v: 1 } });
      await note("Admin made a new password");
      return done({ ok: "New password made. The writer was logged out everywhere.", password, email: m.email, must: true });
    }
    case "setpw": {
      const password = String(fd.get("new_password") ?? "").trim();
      const problem = passwordProblem(password, m.email);
      if (problem) return { err: problem };
      const must = fd.get("must_change") === "1";
      await members.updateOne({ _id: m._id }, { $set: { password_hash: await hashPassword(password), pw_enc: sealPassword(password), must_change_pw: must }, $inc: { sess_v: 1 } });
      await note("Admin set the password");
      return done({ ok: must ? "Password set. The writer chooses their own after logging in." : "Password set. The writer logs in with it.", password, email: m.email, must });
    }
    case "logout":
      await members.updateOne({ _id: m._id }, { $inc: { sess_v: 1 } });
      await note("Admin logged them out everywhere");
      return done({ ok: "Logged out on every device." });
    case "pause":
      await members.updateOne({ _id: m._id }, { $set: { status: "suspended" }, $inc: { sess_v: 1 } });
      await note("Admin paused the login");
      return done({ ok: "Login paused. The writer can't open Writer Studio." });
    case "resume":
      await members.updateOne({ _id: m._id }, { $set: { status: "active" } });
      await note("Admin turned the login back on");
      return done({ ok: "Login turned back on." });
    case "email": {
      const email = str(fd, "email", 160).toLowerCase();
      if (!EMAIL.test(email)) return { err: "Please enter a valid email address." };
      if (email === m.email) return { ok: "Email is the same." };
      if (await members.findOne({ email, _id: { $ne: m._id } }, { projection: { _id: 1 } })) return { err: "This email is already used by another account." };
      await members.updateOne({ _id: m._id }, { $set: { email } });
      await note(`Admin changed the login email to ${email}`);
      return done({ ok: "Email changed. The writer logs in with the new email." });
    }
    case "remove":
      await members.deleteOne({ _id: m._id });
      return done({ ok: "Login deleted. The writer profile and novels are unchanged." });
  }
  return { err: "Unknown action" };
}

/** Main admin only: the writer's current password, read from its locked copy. Every look is noted in the writer's activity. */
export async function revealWriterPassword(writerId: number): Promise<{ password?: string; err?: string }> {
  const admin = await requireAdmin();
  if (admin.role !== "main_admin") return { err: "Only the main admin can see writer passwords." };
  const m = await (await col.members()).findOne({ writer_id: writerId });
  if (!m) return { err: "This writer has no login." };
  const password = openPassword(m.pw_enc);
  if (!password) return { err: "Not saved yet. It shows here after the writer's next login or password change." };
  await logWriter({ writerId, memberId: m._id }, "Admin looked at the password", { detail: `by admin ${admin.username}` });
  return { password };
}
