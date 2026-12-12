"use server";
import { revalidatePath } from "next/cache";
import { col, nextId } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { int, requireAdmin, str } from "@/lib/admin";
import { makePassword } from "@/lib/writerAuth";

export type LoginState = { ok?: string; err?: string; password?: string; email?: string; at?: number } | null;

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

/** Admin: the writer's Studio login (create, new password, log out everywhere, pause, remove, email). */
export async function writerLoginAction(_prev: LoginState, fd: FormData): Promise<LoginState> {
  await requireAdmin();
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
    return done({ ok: "Login created. Send these details to the writer.", password, email });
  }

  if (!m) return { err: "This writer has no login yet." };
  switch (op) {
    case "reset": {
      const password = makePassword();
      await members.updateOne({ _id: m._id }, { $set: { password_hash: await hashPassword(password), must_change_pw: true }, $inc: { sess_v: 1 } });
      return done({ ok: "New password made. The writer was logged out everywhere.", password, email: m.email });
    }
    case "logout":
      await members.updateOne({ _id: m._id }, { $inc: { sess_v: 1 } });
      return done({ ok: "Logged out on every device." });
    case "pause":
      await members.updateOne({ _id: m._id }, { $set: { status: "suspended" }, $inc: { sess_v: 1 } });
      return done({ ok: "Login paused. The writer can't open Writer Studio." });
    case "resume":
      await members.updateOne({ _id: m._id }, { $set: { status: "active" } });
      return done({ ok: "Login turned back on." });
    case "email": {
      const email = str(fd, "email", 160).toLowerCase();
      if (!EMAIL.test(email)) return { err: "Please enter a valid email address." };
      if (email === m.email) return { ok: "Email is the same." };
      if (await members.findOne({ email, _id: { $ne: m._id } }, { projection: { _id: 1 } })) return { err: "This email is already used by another account." };
      await members.updateOne({ _id: m._id }, { $set: { email } });
      return done({ ok: "Email changed. The writer logs in with the new email." });
    }
    case "remove":
      await members.deleteOne({ _id: m._id });
      return done({ ok: "Login removed. The writer profile and novels are unchanged." });
  }
  return { err: "Unknown action" };
}
