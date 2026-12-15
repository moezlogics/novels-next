import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "crypto";
import { col } from "./db";
import type { Member } from "./types";

/*
 * Writer logins only: besides the normal one-way hash (used to check the password), a copy
 * of the password is kept locked with AES-256-GCM so the main admin can read it in the admin
 * panel. The key is made from AUTH_SECRET (in .env.local, never in the database), so a copy
 * of the database alone doesn't show any password. If AUTH_SECRET ever changes, the old
 * copies can't be opened any more and show as "not saved" until the next login.
 */

function key(): Buffer {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 16) throw new Error("AUTH_SECRET is missing in .env.local");
  return Buffer.from(hkdfSync("sha256", s, "kitabnagri", "writer-password-view-v1", 32));
}

export function sealPassword(pw: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(pw, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}

export function openPassword(sealed: string | null | undefined): string | null {
  const [v, iv, tag, ct] = String(sealed || "").split(".");
  if (v !== "v1" || !iv || !tag || !ct) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** After a writer logs in with the right password: keep the readable copy current (fills it for older logins). */
export async function rememberWriterPassword(m: Member, pw: string) {
  if (!m.writer_id || openPassword(m.pw_enc) === pw) return;
  await (await col.members()).updateOne({ _id: m._id }, { $set: { pw_enc: sealPassword(pw) } }).catch(() => {});
}
