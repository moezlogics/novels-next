import type { SocialKey, WriterSocials } from "./types";

/** A writer's social accounts: one place for the admin form, the writer page and schema.org. */
export const SOCIALS: { k: SocialKey; label: string; icon: string; ph: string; handle?: string }[] = [
  { k: "facebook", label: "Facebook", icon: "fa-brands fa-facebook-f", ph: "https://facebook.com/page-name", handle: "https://facebook.com/" },
  { k: "instagram", label: "Instagram", icon: "fa-brands fa-instagram", ph: "https://instagram.com/name or @name", handle: "https://instagram.com/" },
  { k: "youtube", label: "YouTube", icon: "fa-brands fa-youtube", ph: "https://youtube.com/@channel", handle: "https://youtube.com/@" },
  { k: "tiktok", label: "TikTok", icon: "fa-brands fa-tiktok", ph: "https://tiktok.com/@name or @name", handle: "https://tiktok.com/@" },
  { k: "x", label: "X (Twitter)", icon: "fa-brands fa-x-twitter", ph: "https://x.com/name or @name", handle: "https://x.com/" },
  { k: "threads", label: "Threads", icon: "fa-brands fa-threads", ph: "https://threads.net/@name", handle: "https://threads.net/@" },
  { k: "telegram", label: "Telegram", icon: "fa-brands fa-telegram", ph: "https://t.me/channel", handle: "https://t.me/" },
  { k: "whatsapp", label: "WhatsApp channel", icon: "fa-brands fa-whatsapp", ph: "https://whatsapp.com/channel/…" },
  { k: "pinterest", label: "Pinterest", icon: "fa-brands fa-pinterest", ph: "https://pinterest.com/name", handle: "https://pinterest.com/" },
  { k: "website", label: "Website / blog", icon: "fa-solid fa-globe", ph: "https://writer-website.com" },
];

/** Admin input → clean https links ("@name" becomes the full profile link). Anything else is dropped. */
export function cleanSocials(get: (k: SocialKey) => string): WriterSocials {
  const out: WriterSocials = {};
  for (const s of SOCIALS) {
    let v = get(s.k).trim().slice(0, 300);
    if (!v) continue;
    if (/^@?[\w.]{2,60}$/.test(v) && s.handle) v = s.handle + v.replace(/^@/, "");
    if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
    try {
      const u = new URL(v);
      if (u.protocol !== "https:" && u.protocol !== "http:") continue;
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
