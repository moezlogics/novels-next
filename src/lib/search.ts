import "server-only";
import { unstable_cache } from "next/cache";
import { col } from "./db";
import { stripTags } from "./utils";

/**
 * Smart search for Roman-Urdu novel names.
 * Readers spell the same name many ways ("Mohabbat / Muhabbat / Mohobbat", "Jaan / Jan",
 * "Ishq / Ishaq", "Jaan-e-Tamanna / Jaane Tamanna") and make typing mistakes. Every name is
 * compared four ways: exact words, word starts (while typing), a "sound" key (vowels and
 * doubled letters removed, q=k, w=v…) and a small edit distance. The novel name counts most,
 * then the writer's name, then the novel's description text.
 */

// words people add that are not part of a name
const STOP = new Set(["novel", "novels", "pdf", "by", "complete", "download", "read", "online", "free", "urdu", "the", "full", "episode", "episodes", "e"]);

export function norm(s: string): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9؀-ۿ]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const words = (s: string) => norm(s).split(" ").filter(Boolean);

/** Sound key: "mohabbat", "muhabat", "mohobbat" → "mhbt"; "ishq"/"ishaq" → "ishk". */
export function skel(w: string): string {
  if (!w || /[؀-ۿ]/.test(w) || /^\d+$/.test(w)) return w;
  let s = w.replace(/ph/g, "f").replace(/ck/g, "k").replace(/q/g, "k").replace(/w/g, "v").replace(/y/g, "i").replace(/(.)\1+/g, "$1");
  s = s[0] + s.slice(1).replace(/[aeiou]/g, "");
  return s.replace(/(.)\1+/g, "$1");
}

/** Edit distance with swaps (Damerau, OSA); stops early above `max`. */
function dist(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length;
  const n = b.length;
  let prev2: number[] = [];
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[n];
}

/** How many mistakes a word of this length may have. */
const tol = (len: number) => (len <= 3 ? 0 : len <= 5 ? 1 : len <= 9 ? 2 : 3);

interface Field {
  toks: string[];
  sks: string[];
  flat: string; // words joined without spaces (and without the "e" of izafat)
  flatSk: string;
}

function field(text: string): Field {
  const toks = words(text);
  const core = toks.filter((t) => t !== "e");
  return { toks, sks: toks.map(skel), flat: core.join(""), flatSk: core.map(skel).join("") };
}

/** 0..1: how well one typed word matches the best word of a field. */
function wordScore(q: string, qs: string, f: Field, typing: boolean): number {
  let best = 0;
  for (let i = 0; i < f.toks.length && best < 1; i++) {
    const t = f.toks[i];
    let s = 0;
    if (t === q) s = 1;
    else if (q.length >= 2 && t.startsWith(q)) s = typing ? 0.92 : q.length >= 3 ? 0.85 : 0;
    if (s < 0.82 && qs.length >= 3 && qs === f.sks[i]) s = 0.82;
    if (s < 0.8 && q.length >= 4) {
      const d = dist(q, t, tol(q.length));
      if (d <= tol(q.length)) s = Math.max(s, 0.8 - 0.12 * d);
      // still typing the last word: compare with the start of the name word
      if (typing && t.length > q.length) {
        const dp = dist(q, t.slice(0, q.length), 1);
        if (dp <= 1) s = Math.max(s, 0.68);
      }
    }
    if (s > best) best = s;
  }
  return best;
}

/** Score a name field (novel title or writer name) against the query. */
function nameScore(qn: string, qt: string[], qsk: string[], qflat: string, qflatSk: string, f: Field, full: string): number {
  if (!qt.length) return 0;
  if (qn === full) return 1000;
  let score = 0;
  if (qflat.length >= 3) {
    if (f.flat === qflat) score = 980;
    else if (f.flat.startsWith(qflat)) score = 850;
    else if (qflat.length >= 4 && f.flat.includes(qflat)) score = 700;
    else if (qflatSk.length >= 3 && f.flatSk === qflatSk) score = 640;
    else if (qflat.length >= 5) {
      const d = dist(qflat, f.flat, tol(qflat.length));
      if (d <= tol(qflat.length)) score = 650 - 60 * d;
      else if (f.flat.length > qflat.length && dist(qflat, f.flat.slice(0, qflat.length), 1) <= 1) score = 560; // typing, one slip
    }
  }
  // word by word (any order)
  let sum = 0;
  let hit = 0;
  qt.forEach((w, i) => {
    const s = wordScore(w, qsk[i], f, i === qt.length - 1);
    sum += s;
    if (s >= 0.5) hit++;
  });
  const avg = sum / qt.length;
  const cover = hit / qt.length;
  if (cover === 1) score = Math.max(score, 400 + 300 * avg);
  else if (qt.length >= 2 && cover >= 0.5) score = Math.max(score, 250 * cover * avg);
  return score;
}

interface NovelDoc {
  id: number;
  slug: string;
  title: string;
  image: string;
  writer: string;
  writerId: number | null;
  reads: number;
  text: string; // description, plain words (first part)
}

export interface WriterHit {
  id: number;
  name: string;
  slug: string;
  image: string;
  count: number;
}

/** The searchable list (refreshed with the rest of the site's content cache). */
const getSearchData = unstable_cache(
  async () => {
    const [posts, writers] = await Promise.all([
      (await col.posts()).find({ status: "active" }, { projection: { title: 1, slug: 1, image: 1, writer_id: 1, reads: 1, description: 1 } }).sort({ _id: -1 }).toArray(),
      (await col.writers()).find({}, { projection: { name: 1, slug: 1, profile_pic: 1 } }).toArray(),
    ]);
    const wmap = new Map(writers.map((w) => [w._id, w]));
    const counts = new Map<number, number>();
    for (const p of posts) if (p.writer_id) counts.set(p.writer_id, (counts.get(p.writer_id) || 0) + 1);
    const novels: NovelDoc[] = posts.map((p) => ({
      id: p._id,
      slug: p.slug,
      title: p.title,
      image: p.image || "",
      writer: (p.writer_id && wmap.get(p.writer_id)?.name) || "",
      writerId: p.writer_id ?? null,
      reads: p.reads || 0,
      text: norm(stripTags(p.description || "")).slice(0, 6000),
    }));
    const ws: WriterHit[] = writers
      .filter((w) => counts.get(w._id))
      .map((w) => ({ id: w._id, name: w.name, slug: w.slug, image: w.profile_pic && !/default/i.test(w.profile_pic) ? w.profile_pic : "", count: counts.get(w._id) || 0 }));
    return { at: Date.now(), novels, writers: ws };
  },
  ["search-data-v1"],
  { tags: ["content"], revalidate: 3600 },
);

// prepared fields, rebuilt only when the data above changes
let prepared: { at: number; novels: (NovelDoc & { tf: Field; wf: Field; tn: string; wn: string; words: Set<string>; wordSk: Set<string> })[]; writers: (WriterHit & { f: Field; n: string })[] } | null = null;

async function getPrepared() {
  const d = await getSearchData();
  if (prepared && prepared.at === d.at) return prepared;
  prepared = {
    at: d.at,
    novels: d.novels.map((n) => {
      const toks = n.text.split(" ").filter((w) => w.length >= 3);
      return { ...n, tf: field(n.title), wf: field(n.writer), tn: norm(n.title), wn: norm(n.writer), words: new Set(toks), wordSk: new Set(toks.map(skel)) };
    }),
    writers: d.writers.map((w) => ({ ...w, f: field(w.name), n: norm(w.name) })),
  };
  return prepared;
}

function parseQuery(q: string) {
  const qn = norm(q).slice(0, 100);
  const all = qn.split(" ").filter(Boolean);
  const qt = all.filter((w) => !STOP.has(w));
  const use = qt.length ? qt : all.filter((w) => w !== "e");
  return { qn: use.join(" "), qt: use, qsk: use.map(skel), qflat: use.join(""), qflatSk: use.map(skel).join("") };
}

/** Novels for a search, best first. Name matches come before writer matches, then text matches. */
export async function searchNovels(q: string): Promise<{ id: number; score: number }[]> {
  const p = parseQuery(q);
  if (p.qflat.length < 2) return [];
  const data = await getPrepared();
  const out: { id: number; score: number; reads: number }[] = [];
  for (const n of data.novels) {
    const title = nameScore(p.qn, p.qt, p.qsk, p.qflat, p.qflatSk, n.tf, n.tn);
    const writer = n.writer ? nameScore(p.qn, p.qt, p.qsk, p.qflat, p.qflatSk, n.wf, n.wn) * 0.62 : 0;
    // "jaam e mohabbat maliha shah": some words in the name, the rest in the writer
    let both = 0;
    if (p.qt.length >= 2 && n.writer) {
      const ok = p.qt.every((w, i) => Math.max(wordScore(w, p.qsk[i], n.tf, i === p.qt.length - 1), wordScore(w, p.qsk[i], n.wf, i === p.qt.length - 1)) >= 0.6);
      if (ok) both = 760;
    }
    // words inside the description
    let text = 0;
    const tw = p.qt.filter((w) => w.length >= 3);
    if (tw.length) {
      const found = tw.filter((w) => n.words.has(w) || (skel(w).length >= 3 && n.wordSk.has(skel(w)))).length;
      if (found === tw.length) text = 150 + 10 * found;
      else if (tw.length >= 3 && found / tw.length >= 0.66) text = 90;
    }
    const score = Math.max(title, writer, both, text);
    if (score >= 90) out.push({ id: n.id, score: score + Math.min(25, Math.log10(1 + n.reads) * 5), reads: n.reads });
  }
  out.sort((a, b) => b.score - a.score || b.reads - a.reads);
  return out.map(({ id, score }) => ({ id, score }));
}

/** Writers whose name matches the search (shown as round icons above the novels). */
export async function searchWriters(q: string, limit = 6): Promise<WriterHit[]> {
  const p = parseQuery(q);
  if (p.qflat.length < 2) return [];
  const data = await getPrepared();
  return data.writers
    .map((w) => ({ w, s: nameScore(p.qn, p.qt, p.qsk, p.qflat, p.qflatSk, w.f, w.n) }))
    .filter((x) => x.s >= 560)
    .sort((a, b) => b.s - a.s || b.w.count - a.w.count)
    .slice(0, limit)
    .map(({ w }) => ({ id: w.id, name: w.name, slug: w.slug, image: w.image, count: w.count }));
}
