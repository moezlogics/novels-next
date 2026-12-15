import "server-only";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { randomInt } from "crypto";
import { getMember, studioAs } from "./auth";
import { col } from "./db";
import type { AdminUser, Member, Post, Writer } from "./types";

/*
 * Writer Studio access. A writer login is a normal member account that an admin made and
 * linked to a writer profile (members.writer_id). Nobody can sign up as a writer, and the
 * reader sign-up never sets writer_id.
 */

export const STUDIO = "/studio";
export const WRITER_TTL = 60 * 60 * 24 * 30;

/** admin: set when an admin opened this writer's Studio from the admin panel */
export type WriterCtx = { m: Member; w: Writer; admin?: AdminUser };

export async function getWriterCtx(): Promise<WriterCtx | null> {
  const as = await studioAs();
  if (as) {
    const w = await (await col.writers()).findOne({ _id: as.m.writer_id! });
    if (w) return { m: as.m, w, admin: as.admin };
  }
  const m = await getMember();
  if (!m?.writer_id) return null;
  const w = await (await col.writers()).findOne({ _id: m.writer_id });
  return w ? { m, w } : null;
}

/** Studio pages: a writer login, with their own password already set. */
export async function requireWriter(passwordPage = false): Promise<WriterCtx> {
  const ctx = await getWriterCtx();
  if (!ctx) redirect(`${STUDIO}/login/`);
  if (ctx.m.must_change_pw && !passwordPage && !ctx.admin) redirect(`${STUDIO}/password/`);
  return ctx;
}

/** Requests from another site are refused (no cross-site form posts or fetches). */
export function sameSite(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

export const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });

/** Studio API guard. Returns the writer, or the error response to send back. */
export async function writerApi(req: Request, opts: { json?: boolean; allowTemp?: boolean } = {}): Promise<WriterCtx | Response> {
  if (!sameSite(req)) return fail("Bad request", 403);
  if (opts.json !== false && !(req.headers.get("content-type") || "").includes("application/json")) return fail("Bad request", 403);
  const ctx = await getWriterCtx();
  if (!ctx) return fail("Please log in again.", 401);
  if (ctx.m.must_change_pw && !opts.allowTemp && !ctx.admin) return fail("Please set your new password first.", 403);
  return ctx;
}

/** The novel, only if it belongs to this writer. */
export async function ownPost(writerId: number, postId: number): Promise<Post | null> {
  if (!postId) return null;
  return (await col.posts()).findOne({ _id: postId, writer_id: writerId });
}

export async function clientInfo() {
  const h = await headers();
  return {
    ip: (h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "").trim().slice(0, 45),
    ua: (h.get("user-agent") || "").slice(0, 200),
  };
}

/** Activity log line (shown to the admin on the writer page, and logins to the writer). */
export async function logWriter(ctx: { writerId: number; memberId: number }, action: string, extra: { post_id?: number | null; detail?: string } = {}) {
  const { ip, ua } = await clientInfo();
  // done by an admin inside the writer's Studio: say so, so the writer's history stays honest
  const as = /\bby admin\b/.test(extra.detail || "") ? null : await studioAs().catch(() => null);
  const detail = [extra.detail, as ? `by admin ${as.admin.username}` : ""].filter(Boolean).join(" · ");
  await (await col.writerLog())
    .insertOne({ writer_id: ctx.writerId, member_id: ctx.memberId, action, post_id: extra.post_id ?? null, detail: detail.slice(0, 300), ip, ua, at: new Date() })
    .catch(() => {});
}

/** "Chrome on Android" from a user-agent string. */
export function deviceName(ua = ""): string {
  const os = /android/i.test(ua) ? "Android" : /iphone|ipad|ios/i.test(ua) ? "iPhone" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : /linux/i.test(ua) ? "Linux" : "";
  const br = /edg\//i.test(ua) ? "Edge" : /opr\/|opera/i.test(ua) ? "Opera" : /samsungbrowser/i.test(ua) ? "Samsung Internet" : /fban|fbav/i.test(ua) ? "Facebook app" : /chrome|crios/i.test(ua) ? "Chrome" : /firefox|fxios/i.test(ua) ? "Firefox" : /safari/i.test(ua) ? "Safari" : "Browser";
  return os ? `${br} on ${os}` : br;
}

/** Easy to read out and type: no 0/O, 1/l/I. */
export function makePassword(len = 10): string {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let p = "";
  while (p.length < len) p += abc[randomInt(abc.length)];
  return /\d/.test(p) ? p : p.slice(0, -1) + String(randomInt(2, 10));
}

export function passwordProblem(pw: string, email = ""): string {
  if (pw.length < 8) return "Use at least 8 characters.";
  if (pw.length > 128) return "That password is too long.";
  if (email && pw.toLowerCase() === email.toLowerCase()) return "Don't use your email as the password.";
  if (/^(.)\1+$/.test(pw) || /^(12345678|password|kitabnagri)/i.test(pw)) return "That password is too easy to guess.";
  return "";
}
