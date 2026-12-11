import "server-only";
import { createHash } from "node:crypto";
import { col } from "./db";
import { getSettings } from "./settings";
import { stripTags } from "./utils";
import type { StoredFactsDoc } from "./types";

/**
 * Facts for schema.org, read from the content the admin already writes:
 *  - writer bio → birth date/place, nationality, education, awards, pen names, social links
 *  - novel description → main characters, setting, themes, other spellings of the title
 * An OpenAI model reads the text once when it is saved (cheap, text only) and may only copy
 * facts that are written there. Social links are also taken straight from links in the text.
 */

export interface WriterFacts {
  alternateName?: string[];
  gender?: "Female" | "Male";
  birthDate?: string; // YYYY or YYYY-MM-DD
  birthPlace?: string;
  nationality?: string;
  homeLocation?: string;
  alumniOf?: string[];
  award?: string[];
  knowsLanguage?: string[];
  jobTitle?: string;
  sameAs?: string[];
}

export interface NovelFacts {
  alternateName?: string[];
  characters?: string[];
  setting?: string[];
  keywords?: string[];
  audience?: string;
}

export interface StoredFacts<T> {
  data: T;
  hash: string;
  at: Date;
  model?: string;
  error?: string;
}

const PROFILE_HOSTS = /(facebook\.com|fb\.com|instagram\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|tiktok\.com|threads\.net|linkedin\.com|wikipedia\.org|wikidata\.org|goodreads\.com|amazon\.[a-z.]+\/(?:.*\/)?e\/|pinterest\.com|t\.me|whatsapp\.com\/channel)/i;

/** Profile links written in the bio (both <a href> and plain text). */
export function profileLinks(html: string): string[] {
  const out = new Set<string>();
  const add = (u: string) => {
    const url = u.replace(/[).,;'"]+$/, "");
    if (/^https?:\/\//i.test(url) && PROFILE_HOSTS.test(url) && !/\/(sharer|share|intent|dialog)\b/i.test(url)) out.add(url);
  };
  for (const m of String(html || "").matchAll(/href=["']([^"']+)["']/gi)) add(m[1]);
  for (const m of stripTags(String(html || "")).matchAll(/https?:\/\/[^\s<>"']+/gi)) add(m[0]);
  return [...out].slice(0, 12);
}

const hashOf = (...parts: string[]) => createHash("sha1").update(parts.join("\u0000")).digest("hex").slice(0, 16);
const clean = (v: unknown, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const list = (v: unknown, n = 8, max = 80) => (Array.isArray(v) ? [...new Set(v.map((x) => clean(x, max)).filter(Boolean))].slice(0, n) : []);

async function askModel(system: string, user: string): Promise<{ json: Record<string, unknown>; model: string }> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set");
  const model = process.env.OPENAI_MODEL || (await getSettings().catch(() => null))?.image_ai_model?.trim() || "gpt-4o-mini";
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, temperature: 0, max_tokens: 500, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      signal: AbortSignal.timeout(40000),
    }).catch(() => null);
    if (r && r.ok) {
      const d = await r.json().catch(() => null);
      return { json: JSON.parse(d?.choices?.[0]?.message?.content || "{}"), model };
    }
    if (r && r.status !== 429 && r.status < 500) {
      const d = await r.json().catch(() => null);
      throw new Error(d?.error?.message ? `OpenAI: ${d.error.message}` : `OpenAI error ${r.status}`);
    }
    await new Promise((ok) => setTimeout(ok, 1500 * attempt));
  }
  throw new Error("OpenAI did not answer");
}

const RULES =
  "Copy ONLY facts that are written in the text. If something is not clearly stated, leave it out (empty string or empty list). Never guess, never use outside knowledge, never invent. Keep names in the spelling used in the text. Answer in JSON.";

export async function extractWriterFacts(name: string, bioHtml: string, shortBio = ""): Promise<{ data: WriterFacts; model?: string }> {
  const links = profileLinks(`${bioHtml} ${shortBio}`);
  const text = stripTags(`${shortBio}\n${bioHtml}`).replace(/\s+/g, " ").trim().slice(0, 6000);
  if (text.length < 40 || !process.env.OPENAI_API_KEY) return { data: links.length ? { sameAs: links } : {} };
  const { json, model } = await askModel(
    `You read a short biography of an Urdu novel writer and pull out facts for schema.org Person. ${RULES}
Keys: alternateName (list: pen names or other spellings of the writer's name that the text gives), gender ("Female" or "Male" only when the text uses she/her or he/his for the writer, else ""), birthDate ("YYYY" or "YYYY-MM-DD" only if written), birthPlace (only if the text says where the writer was BORN), nationality (country), homeLocation (city or area the writer is from or lives in, e.g. "from Multan"), alumniOf (list of schools/colleges/universities), award (list of awards or honours), knowsLanguage (list of languages the writer writes in, e.g. "Urdu"), jobTitle (e.g. "Urdu novelist", "Digest writer", only from the text).`,
    `Writer: ${name}\nBiography:\n${text}`,
  );
  const g = clean(json.gender, 10);
  const data: WriterFacts = {
    alternateName: list(json.alternateName, 5).filter((x) => x.toLowerCase() !== name.toLowerCase()),
    gender: g === "Female" || g === "Male" ? g : undefined,
    birthDate: /^\d{4}(-\d{2}-\d{2})?$/.test(clean(json.birthDate, 10)) ? clean(json.birthDate, 10) : undefined,
    birthPlace: clean(json.birthPlace) || undefined,
    nationality: clean(json.nationality, 60) || undefined,
    homeLocation: clean(json.homeLocation) || undefined,
    alumniOf: list(json.alumniOf, 4, 120),
    award: list(json.award, 6, 120),
    knowsLanguage: list(json.knowsLanguage, 4, 30),
    jobTitle: clean(json.jobTitle, 60) || undefined,
    sameAs: links,
  };
  return { data, model };
}

export async function extractNovelFacts(title: string, writer: string, descHtml: string): Promise<{ data: NovelFacts; model?: string }> {
  const text = stripTags(descHtml).replace(/\s+/g, " ").trim().slice(0, 7000);
  if (text.length < 60 || !process.env.OPENAI_API_KEY) return { data: {} };
  const { json, model } = await askModel(
    `You read the description of an Urdu novel and pull out facts for schema.org Book. ${RULES}
Keys: alternateName (list: other spellings or the Urdu-script title of THIS novel if the text gives them), characters (list of up to 8 main character names named in the text), setting (list of places where the story happens, if named), keywords (list of up to 8 short themes or tropes the text clearly describes, e.g. "forced marriage", "revenge", "haveli"), audience (e.g. "Adults" or "Teens", only if the text says so).`,
    `Novel: ${title}${writer ? ` by ${writer}` : ""}\nDescription:\n${text}`,
  );
  return {
    data: {
      alternateName: list(json.alternateName, 4).filter((x) => x.toLowerCase() !== title.toLowerCase()),
      characters: list(json.characters, 8, 60).filter((x) => x.toLowerCase() !== writer.toLowerCase()),
      setting: list(json.setting, 4, 80),
      keywords: list(json.keywords, 8, 40),
      audience: clean(json.audience, 30) || undefined,
    },
    model,
  };
}

/** Read facts for one writer, unless the text has not changed since last time. */
export async function refreshWriterFacts(id: number, force = false): Promise<StoredFacts<WriterFacts> | null> {
  const writers = await col.writers();
  const w = await writers.findOne({ _id: id });
  if (!w) return null;
  const hash = hashOf(w.name, w.bio || "", w.short_bio || "");
  const old = (w as { facts?: StoredFacts<WriterFacts> }).facts;
  if (!force && old?.hash === hash && !old.error) return old;
  let facts: StoredFacts<WriterFacts>;
  try {
    const r = await extractWriterFacts(w.name, w.bio || "", w.short_bio || "");
    facts = { data: r.data, hash, at: new Date(), model: r.model };
  } catch (e) {
    facts = { data: { sameAs: profileLinks(`${w.bio || ""} ${w.short_bio || ""}`) }, hash, at: new Date(), error: (e as Error).message.slice(0, 200) };
  }
  await writers.updateOne({ _id: id }, { $set: { facts: facts as unknown as StoredFactsDoc } });
  return facts;
}

export async function refreshNovelFacts(id: number, force = false): Promise<StoredFacts<NovelFacts> | null> {
  const posts = await col.posts();
  const p = await posts.findOne({ _id: id }, { projection: { title: 1, description: 1, writer_id: 1, facts: 1 } });
  if (!p) return null;
  const writer = p.writer_id ? (await (await col.writers()).findOne({ _id: p.writer_id }, { projection: { name: 1 } }))?.name || "" : "";
  const hash = hashOf(p.title, writer, p.description || "");
  const old = (p as { facts?: StoredFacts<NovelFacts> }).facts;
  if (!force && old?.hash === hash && !old.error) return old;
  let facts: StoredFacts<NovelFacts>;
  try {
    const r = await extractNovelFacts(p.title, writer, p.description || "");
    facts = { data: r.data, hash, at: new Date(), model: r.model };
  } catch (e) {
    facts = { data: {}, hash, at: new Date(), error: (e as Error).message.slice(0, 200) };
  }
  await posts.updateOne({ _id: id }, { $set: { facts: facts as unknown as StoredFactsDoc } });
  return facts;
}

/** After a save: read the facts in the background (the save never waits). */
export function queueFacts(kind: "writer" | "novel", id: number) {
  setTimeout(() => {
    const run = kind === "writer" ? refreshWriterFacts(id) : refreshNovelFacts(id);
    void run
      .then(async () => {
        const { revalidateTag } = await import("next/cache");
        try {
          revalidateTag("content", { expire: 0 });
        } catch {}
      })
      .catch(() => {});
  }, 1500);
}
