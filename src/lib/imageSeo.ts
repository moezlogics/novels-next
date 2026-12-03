import "server-only";
import sharp from "sharp";
import { col } from "./db";
import { getSettings } from "./settings";
import { storagePath } from "./storage";
import type { Media } from "./types";

/**
 * AI image SEO: an OpenAI vision model looks at each uploaded image and writes its
 * alt text, title, caption and description (same idea as the PHP site's image_seo.php).
 * It is told where the image is used (which novel's cover, which writer's photo…), so
 * the text is about the right thing. Images are shrunk before sending and read in the
 * model's "low detail" mode, so each image costs a fraction of a cent.
 */

export interface ImageMeta {
  alt: string;
  title: string;
  caption: string;
  description: string;
}

const DEFAULT_MODEL = "gpt-4o-mini";

/** Cut at a word boundary and drop stray quotes. */
function trim(s: unknown, max: number): string {
  let t = String(s || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "");
  if (t.length > max) t = t.slice(0, max + 1).replace(/\s+\S*$/, "").replace(/[,;:\-–—]+$/, "");
  return t;
}

export function imageAiReady() {
  return !!process.env.OPENAI_API_KEY;
}

/** Only real pictures in the site's own folder (not community uploads, not SVG logos). */
export function isAiImage(path: string) {
  return /^images\//.test(path) && !/\.svg$/i.test(path);
}

/** Words about where the image is used, so the model knows what it is looking at. */
export async function imageContext(path: string): Promise<string> {
  const file = path.split("/").pop() || path;
  const esc = file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const [post, writer, cat, product, inText] = await Promise.all([
    (await col.posts()).findOne({ image: path }, { projection: { title: 1, writer_id: 1, category_ids: 1 } }),
    (await col.writers()).findOne({ profile_pic: path }, { projection: { name: 1 } }),
    (await col.categories()).findOne({ image: path }, { projection: { name: 1 } }),
    (await col.products()).findOne({ $or: [{ image: path }, { gallery_images: path }] }, { projection: { title: 1, author: 1 } }),
    (await col.posts()).findOne({ description: { $regex: esc } }, { projection: { title: 1 } }),
  ]);
  if (post) {
    const [w, cats] = await Promise.all([
      post.writer_id ? (await col.writers()).findOne({ _id: post.writer_id }, { projection: { name: 1 } }) : null,
      post.category_ids?.length ? (await col.categories()).find({ _id: { $in: post.category_ids } }, { projection: { name: 1 } }).toArray() : [],
    ]);
    return `Cover image of the Urdu novel "${post.title}"${w ? ` by ${w.name}` : ""}.${cats.length ? ` Genres: ${cats.map((c) => c.name).join(", ")}.` : ""}`;
  }
  if (writer) return `Profile picture of the Urdu novel writer ${writer.name}.`;
  if (cat) return `Image for the "${cat.name}" category of Urdu novels.`;
  if (product) return `Photo of the printed book "${product.title}"${product.author ? ` by ${product.author}` : ""}, sold in the site's bookstore.`;
  if (inText) return `Image used inside the page about the Urdu novel "${inText.title}".`;
  return "";
}

const SYSTEM = [
  "You write image SEO text for Kitab Nagri (kitabnagri.com.pk), a website where people read Urdu novels online and download them as PDF.",
  "Look carefully at the image itself: people, their clothes and mood, the setting, colours, and any text printed on it (often the novel's title and the writer's name).",
  "Also use the context about where the image is used. Return JSON with exactly these keys: alt, title, caption, description.",
  'alt: under 125 characters. Say what it is and what is visible, most important words first, e.g. "Jaam e Mohabbat novel cover by Maliha Shah, a couple walking by the sea at sunset". Never start with "image of" or "picture of".',
  'title: under 70 characters, a short name for the image, e.g. "Jaam e Mohabbat by Maliha Shah – novel cover".',
  "caption: one natural sentence under 160 characters, the kind printed under a picture.",
  "description: 2–3 sentences under 450 characters about what the image shows and how it relates to the novel or page.",
  "Write in clear, simple English. Keep names exactly as written in the context (Roman Urdu spellings). Do not invent facts that are neither visible nor given (no plot, awards, prices). No keyword stuffing, no emojis, no hashtags.",
].join("\n");

/** Ask the model about one stored image. Throws with a readable message on failure. */
export async function generateImageMeta(path: string, hint = ""): Promise<ImageMeta & { model: string }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set in .env");
  if (/\.svg$/i.test(path)) throw new Error("SVG images are skipped");
  const abs = storagePath(path);
  if (!abs) throw new Error("Bad image path");
  let jpeg: Buffer;
  try {
    jpeg = await sharp(abs).resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 72 }).toBuffer();
  } catch {
    throw new Error("Image file is missing or unreadable");
  }
  const s = await getSettings();
  const model = s.image_ai_model?.trim() || process.env.OPENAI_IMAGE_MODEL || DEFAULT_MODEL;
  const context = (await imageContext(path)) || (hint ? `Uploaded for: ${hint}.` : "Not known.");
  const file = (path.split("/").pop() || "").replace(/^\d+-[a-f0-9]+-/, "").replace(/\.\w+$/, "").replace(/-/g, " ");

  const body = JSON.stringify({
    model,
    temperature: 0.3,
    max_tokens: 400,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: [
          { type: "text", text: `Where this image is used: ${context}\nFile name: "${file}"` },
          { type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpeg.toString("base64")}`, detail: "low" } },
        ],
      },
    ],
  });

  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(45000),
      });
      if (r.status === 429 || r.status >= 500) {
        lastErr = `OpenAI busy (${r.status})`;
        await new Promise((ok) => setTimeout(ok, 2000 * attempt));
        continue;
      }
      const d = await r.json().catch(() => null);
      if (!r.ok) throw new Error(d?.error?.message ? `OpenAI: ${d.error.message}` : `OpenAI error ${r.status}`);
      const j = JSON.parse(d?.choices?.[0]?.message?.content || "{}");
      const meta = { alt: trim(j.alt, 125), title: trim(j.title, 70), caption: trim(j.caption, 160), description: trim(j.description, 450) };
      if (!meta.alt) throw new Error("The model returned no alt text");
      return { ...meta, model };
    } catch (e) {
      lastErr = (e as Error).message || "Request failed";
      if (/OpenAI: /.test(lastErr)) break; // key/model problems will not fix themselves
      await new Promise((ok) => setTimeout(ok, 1500 * attempt));
    }
  }
  throw new Error(lastErr || "OpenAI request failed");
}

/** Write AI text into one media row. Returns the row, with ai_error set when it failed. */
export async function applyImageMeta(id: number, { bust = true } = {}): Promise<Media | null> {
  const media = await col.media();
  const m = await media.findOne({ _id: id });
  if (!m) return null;
  try {
    const meta = await generateImageMeta(m.path, m.alt_text || m.original_name);
    const set = { alt_text: meta.alt, title: meta.title, caption: meta.caption, description: meta.description, ai_at: new Date(), ai_model: meta.model, ai_error: "", ai_pending: false };
    await media.updateOne({ _id: id }, { $set: set });
    if (bust) await bustImageMeta();
    return { ...m, ...set };
  } catch (e) {
    const ai_error = (e as Error).message.slice(0, 300);
    await media.updateOne({ _id: id }, { $set: { ai_error, ai_pending: false } });
    return { ...m, ai_error };
  }
}

/** Pages read image text through the "media" cache tag; refresh it after changes. */
export async function bustImageMeta() {
  const { revalidateTag } = await import("next/cache");
  try {
    revalidateTag("media", { expire: 0 });
  } catch {}
}

// ── new uploads: written in the background a few seconds later (the upload never waits) ──
const queue: number[] = [];
let running = 0;
function pump() {
  while (running < 2 && queue.length) {
    const id = queue.shift()!;
    running++;
    applyImageMeta(id)
      .catch(() => {})
      .finally(() => {
        running--;
        pump();
      });
  }
}

/** Called by saveImage. Waits ~8 s so the novel/writer the image belongs to is saved first. */
export async function queueImageMeta(id: number, path: string) {
  if (!imageAiReady() || !isAiImage(path)) return;
  const s = await getSettings();
  if (s.image_ai_enabled === false) return;
  await (await col.media()).updateOne({ _id: id }, { $set: { ai_pending: true } });
  setTimeout(() => {
    queue.push(id);
    pump();
  }, 8000);
}
