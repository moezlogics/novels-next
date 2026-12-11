// Shared helpers (safe for both server and client).

export function slugify(input: string): string {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Extract a Google Drive file id from any share / view / open URL. */
export function extractDriveId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m =
    url.match(/\/d\/([a-zA-Z0-9_-]{25,})/) ||
    url.match(/[?&]id=([a-zA-Z0-9_-]{25,})/) ||
    url.match(/open\?id=([a-zA-Z0-9_-]{25,})/);
  return m ? m[1] : null;
}

export function stripTags(html: string): string {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function excerpt(html: string, len = 155): string {
  const t = stripTags(html);
  return t.length > len ? t.slice(0, len) : t;
}

export function hexToRgb(hex: string): string {
  let h = String(hex || "#000000").replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/** Turn a stored path (images/x.webp, ../images/x.webp, https://…) into a site-relative URL. */
export function mediaUrl(path: string | null | undefined): string {
  const p = String(path || "").trim();
  if (!p) return "";
  if (/^(https?:)?\/\//i.test(p) || p.startsWith("data:")) return p;
  return "/" + p.replace(/^(\.\.\/)+/, "").replace(/^\/+/, "");
}

/**
 * A smaller copy of a stored image: "-x200 / -x400 / -x800" (made at upload, or on the first
 * request for older images). The "x" sizes are the sharper set (quality 82); the old "-w" files
 * stay on disk only for old links.
 */
export function thumbUrl(path: string | null | undefined, width: 200 | 400 | 800 = 400): string {
  const u = mediaUrl(path);
  if (!u || !u.startsWith("/images/") || !/\.webp$/i.test(u) || /-[wx]\d+\.webp$/i.test(u)) return u;
  return u.replace(/\.webp$/i, `-x${width}.webp`);
}

/** srcset for covers, so phones with sharp screens get a big enough picture. */
export function coverSrcSet(path: string | null | undefined): string | undefined {
  const u = mediaUrl(path);
  if (!u || !u.startsWith("/images/") || !/\.webp$/i.test(u) || /-[wx]\d+\.webp$/i.test(u)) return undefined;
  return `${thumbUrl(path, 200)} 200w, ${thumbUrl(path, 400)} 400w, ${thumbUrl(path, 800)} 800w`;
}

export function placeholderCover(label = "Novel"): string {
  const safe = String(label).slice(0, 24).replace(/[<&>"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300" viewBox="0 0 200 300"><rect width="200" height="300" fill="#004d5e"/><text x="100" y="150" fill="#fff" font-family="system-ui,sans-serif" font-size="14" text-anchor="middle">${safe}</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

export function letterImage(name: string): string {
  const ch = (String(name || "?").trim()[0] || "?").toUpperCase().replace(/[<&>"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><rect width="150" height="150" fill="#004d5e"/><text x="75" y="97" font-family="sans-serif" font-size="64" font-weight="700" fill="#fff" text-anchor="middle">${ch}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

export const AVATAR_COLORS = ["#0284c7", "#0d9488", "#059669", "#7c3aed", "#db2777", "#ea580c", "#e11d48", "#2563eb"];

/** Same colour picker as PHP (crc32 of lowercase name). */
export function avatarColor(name: string): string {
  const s = String(name || "").trim().toLowerCase();
  let crc = 0 ^ -1;
  for (let i = 0; i < s.length; i++) {
    let c = (crc ^ s.charCodeAt(i)) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  crc = (crc ^ -1) >>> 0;
  // PHP crc32 returns unsigned on 64-bit; abs() keeps it positive
  return AVATAR_COLORS[crc % AVATAR_COLORS.length];
}

export function initial(name: string): string {
  return (String(name || "G").trim().charAt(0) || "G").toUpperCase();
}

export function formatDate(d: Date | string | number, withTime = true): string {
  const dt = new Date(d);
  if (isNaN(dt.getTime())) return "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = String(dt.getDate()).padStart(2, "0");
  let out = `${day} ${months[dt.getMonth()]} ${dt.getFullYear()}`;
  if (withTime) {
    let h = dt.getHours();
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    out += `, ${String(h).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")} ${ap}`;
  }
  return out;
}

export function timeAgo(d: Date | string): string {
  const s = Math.max(1, Math.floor((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const dd = Math.floor(h / 24);
  if (dd < 30) return `${dd}d ago`;
  return formatDate(d, false);
}

export function money(n: number): string {
  return "Rs " + Math.round(Number(n) || 0).toLocaleString("en-PK");
}

/** Never allow H1 inside body content + drop empty headings (same as single.php). */
export function cleanDescription(html: string): string {
  return String(html || "")
    .replace(/<h1(\s[^>]*)?>/gi, "<h2$1>")
    .replace(/<\/h1>/gi, "</h2>")
    .replace(/<h([2-6])(\s[^>]*)?>\s*(?:&nbsp;|\s|<br\s*\/?>)*<\/h\1>/gi, "");
}

/**
 * Description headings: text written as "## Title" / "### Title" becomes a real H2 / H3,
 * and if the biggest heading used is smaller than H2 (e.g. everything is H4), all headings
 * move up so the biggest one is an H2 (the page itself has the only H1).
 */
export function normalizeHeadings(html: string): string {
  let s = String(html || "")
    // **bold** written as text
    .replace(/\*\*([^*<>\n]{1,200}?)\*\*/g, "<strong>$1</strong>")
    // a paragraph made of "- item" / "• item" / "* item" lines → a bullet list
    .replace(/<p([^>]*)>((?:\s*(?:[-•*]\s+)[^<]*?(?:<br\s*\/?>|(?=<\/p>)))+)\s*<\/p>/gi, (_m, _a, body: string) => {
      const items = body.split(/<br\s*\/?>/i).map((x) => x.replace(/^\s*[-•*]\s+/, "").trim()).filter(Boolean);
      return items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>` : _m;
    })
    // a paragraph / line that starts with ## or ###
    .replace(/<p([^>]*)>\s*(#{2,6})\s+([\s\S]*?)<\/p>/gi, (_m, _a, h: string, t: string) => `<h${Math.min(6, h.length)}>${t.trim()}</h${Math.min(6, h.length)}>`)
    .replace(/(^|\n|<br\s*\/?>)\s*(#{2,6})\s+([^\n<]+)/gi, (_m, pre: string, h: string, t: string) => `${pre.startsWith("<br") ? "" : pre}<h${Math.min(6, h.length)}>${t.trim()}</h${Math.min(6, h.length)}>`)
    .replace(/<h1(\s[^>]*)?>/gi, "<h2$1>")
    .replace(/<\/h1>/gi, "</h2>");
  const levels = [...s.matchAll(/<h([2-6])[\s>]/gi)].map((m) => +m[1]);
  const top = levels.length ? Math.min(...levels) : 2;
  if (top > 2) {
    const shift = top - 2;
    s = s.replace(/<(\/?)h([2-6])(\s[^>]*)?>/gi, (_m, close: string, n: string, attrs = "") => `<${close}h${Math.max(2, +n - shift)}${close ? "" : attrs}>`);
  }
  return s;
}

/**
 * What an outside Read/Download link really is. "file" = a PDF or a file-hosting page (the
 * buttons stay "Read Online / Download"); anything else gets an honest label, e.g. a WhatsApp
 * channel or a YouTube playlist is not a download.
 */
export function outsideLink(url: string): { kind: "file" | "page"; label: string; icon: string } {
  const u = String(url || "").toLowerCase();
  if (/\.pdf(\?|#|$)/.test(u) || /(mediafire\.com|mega\.nz|dropbox\.com|terabox|pixeldrain|archive\.org|4shared|onedrive\.live|1drv\.ms|box\.com|sendspace|gofile\.io|scribd\.com)/.test(u)) return { kind: "file", label: "", icon: "" };
  if (/(whatsapp\.com|wa\.me)/.test(u)) return { kind: "page", label: /channel/.test(u) ? "Open WhatsApp Channel" : "Open on WhatsApp", icon: "fa-brands fa-whatsapp" };
  if (/(youtube\.com|youtu\.be)/.test(u)) return { kind: "page", label: /list=|playlist/.test(u) ? "Watch Playlist on YouTube" : "Watch on YouTube", icon: "fa-brands fa-youtube" };
  if (/(facebook\.com|fb\.watch|fb\.com)/.test(u)) return { kind: "page", label: "Open on Facebook", icon: "fa-brands fa-facebook-f" };
  if (/instagram\.com/.test(u)) return { kind: "page", label: "Open on Instagram", icon: "fa-brands fa-instagram" };
  if (/tiktok\.com/.test(u)) return { kind: "page", label: "Watch on TikTok", icon: "fa-brands fa-tiktok" };
  if (/(t\.me|telegram\.)/.test(u)) return { kind: "page", label: "Open on Telegram", icon: "fa-solid fa-paper-plane" };
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {}
  return { kind: "page", label: host ? `Open on ${host}` : "Open link", icon: "fa-solid fa-arrow-up-right-from-square" };
}

/** Normalise WhatsApp numbers: 03xxxxxxxxx → 923xxxxxxxxx */
export function whatsappUrl(num: string): string {
  let d = String(num || "").replace(/\D+/g, "");
  if (/^03\d{9}$/.test(d)) d = "92" + d.slice(1);
  return d ? `https://wa.me/${d}` : "";
}

export function normalizeSocial(url: string): string {
  const u = String(url || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : "https://" + u.replace(/^\/+/, "");
}

/** Menu URLs are stored like "about/" or full URLs — make them site-relative. */
export function menuHref(url: string): string {
  const u = String(url || "").trim();
  if (/^(https?:|#|mailto:|tel:)/i.test(u)) {
    // Old absolute links to the live domain → keep path so they work on any host
    try {
      const parsed = new URL(u);
      if (/kitabnagri\./i.test(parsed.hostname)) return parsed.pathname + parsed.search + parsed.hash;
    } catch {}
    return u;
  }
  const clean = u.replace(/^\/+/, "");
  if (!clean) return "/";
  if (/\.php|[?#]/.test(clean) || clean.endsWith("/")) return "/" + clean;
  return "/" + clean + "/";
}

export function postLink(slug: string): string {
  return `/${slug}/`;
}
