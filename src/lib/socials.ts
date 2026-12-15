import type { SocialKey, WriterSocials } from "./types";

/** A writer's social accounts: one place for the admin form, the writer page and schema.org. */
export const SOCIALS: { k: SocialKey; label: string; icon: string; ph: string; handle?: string; hosts?: string[] }[] = [
  { k: "facebook", label: "Facebook", icon: "fa-brands fa-facebook-f", ph: "https://facebook.com/page-name", handle: "https://facebook.com/", hosts: ["facebook.com", "fb.com", "fb.me"] },
  { k: "instagram", label: "Instagram", icon: "fa-brands fa-instagram", ph: "https://instagram.com/name or @name", handle: "https://instagram.com/", hosts: ["instagram.com", "instagr.am"] },
  { k: "youtube", label: "YouTube", icon: "fa-brands fa-youtube", ph: "https://youtube.com/@channel", handle: "https://youtube.com/@", hosts: ["youtube.com", "youtu.be"] },
  { k: "tiktok", label: "TikTok", icon: "fa-brands fa-tiktok", ph: "https://tiktok.com/@name or @name", handle: "https://tiktok.com/@", hosts: ["tiktok.com"] },
  { k: "x", label: "X (Twitter)", icon: "fa-brands fa-x-twitter", ph: "https://x.com/name or @name", handle: "https://x.com/", hosts: ["x.com", "twitter.com"] },
  { k: "threads", label: "Threads", icon: "fa-brands fa-threads", ph: "https://threads.net/@name", handle: "https://threads.net/@", hosts: ["threads.net", "threads.com"] },
  { k: "telegram", label: "Telegram", icon: "fa-brands fa-telegram", ph: "https://t.me/channel", handle: "https://t.me/", hosts: ["t.me", "telegram.me", "telegram.org"] },
  { k: "whatsapp", label: "WhatsApp channel", icon: "fa-brands fa-whatsapp", ph: "https://whatsapp.com/channel/…", hosts: ["whatsapp.com", "wa.me"] },
  { k: "pinterest", label: "Pinterest", icon: "fa-brands fa-pinterest", ph: "https://pinterest.com/name", handle: "https://pinterest.com/", hosts: ["pinterest.com", "pin.it"] },
  { k: "website", label: "Website / blog", icon: "fa-solid fa-globe", ph: "https://writer-website.com" },
];

/** What a writer may set in Writer Studio: the social accounts, never a website link. */
export const WRITER_SOCIALS = SOCIALS.filter((s) => s.hosts);

/**
 * Input → clean https links ("@name" becomes the full profile link). Anything else is dropped.
 * `writer`: Writer Studio rules: only the social accounts, and each link must be on its own site
 * (a "Facebook" box can't carry some other website).
 */
export function cleanSocials(get: (k: SocialKey) => string, writer = false): WriterSocials {
  const out: WriterSocials = {};
  for (const s of writer ? WRITER_SOCIALS : SOCIALS) {
    let v = get(s.k).trim().slice(0, 300);
    if (!v) continue;
    if (/^@?[\w.]{2,60}$/.test(v) && s.handle) v = s.handle + v.replace(/^@/, "");
    if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
    try {
      const u = new URL(v);
      if (u.protocol !== "https:" && u.protocol !== "http:") continue;
      const host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
      if (writer && !s.hosts!.some((h) => host === h || host.endsWith("." + h))) continue;
      out[s.k] = u.toString();
    } catch {
      /* not a link */
    }
  }
  return out;
}

/** Filled accounts in display order. */
export function socialList(s?: WriterSocials | null) {
  return SOCIALS.filter((x) => s?.[x.k]).map((x) => ({ ...x, url: s![x.k]! }));
}
