import "server-only";
import { EventEmitter } from "node:events";
import fsp from "node:fs/promises";
import path from "node:path";
import { col } from "./db";
import { driveDownloadUrl } from "./pdfConst";
import { nodeStream } from "./serveFile";
import { getSettings, readSettingsUncached, siteUrl } from "./settings";
import { storageDir } from "./storage";

/**
 * Google Drive PDF cache & live streamer.
 *
 * Google Drive takes 3–30s before sending byte 1 on cold direct downloads,
 * and mobile browsers / WebViews often drop or hang on cross-origin Drive links.
 * This module:
 *   1. Serves cached PDFs from STORAGE_DIR/pdf/<id>.pdf in ~10ms with Range + CDN support.
 *   2. Deduplicates concurrent downloads & tails live `.part` files with zero RAM buffering.
 *   3. Pre-warms in the background when a reader interacts with a novel page.
 *   4. Caps disk usage via LRU pruning (PDF_CACHE_MAX_MB, default 1500 MB).
 */

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
const MAX_FILE_BYTES = 250 * 1024 * 1024;
/** Files bigger than this are not kept on our server; readers get Google's own download link. */
export const PDF_CACHE_CAP = MAX_FILE_BYTES;
const MAX_CACHE_BYTES = Math.max(256, parseInt(process.env.PDF_CACHE_MAX_MB || "1500", 10) || 1500) * 1024 * 1024;
const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;
const MAX_CONCURRENT_WARMS = 3;
const CHUNK_SIZE = 256 * 1024;

export interface PdfJob {
  id: string;
  partPath: string;
  total: number;
  written: number;
  done: boolean;
  cachedPath: string | null;
  error: string | null;
  isWarm: boolean;
  emitter: EventEmitter;
  ready: Promise<boolean>;
}

type G = typeof globalThis & {
  _knResolve?: Map<string, { url: string; at: number }>;
  _knSizes?: Map<string, number>;
  _knPdfJobs?: Map<string, PdfJob>;
  _knPdfNames?: Map<string, { name: string; at: number }>;
  _knLastPrune?: number;
};
const g = globalThis as G;
const resolved = (g._knResolve ??= new Map());
const sizes = (g._knSizes ??= new Map());
const jobs = (g._knPdfJobs ??= new Map());
const names = (g._knPdfNames ??= new Map());

export function cleanDriveId(id: string): string {
  return String(id || "").replace(/[^a-zA-Z0-9_-]/g, "");
}

function cacheDir() {
  return storageDir("pdf");
}

function cachePath(id: string) {
  return path.join(cacheDir(), `${id}.pdf`);
}

function directUrl(id: string) {
  return `https://drive.usercontent.google.com/download?id=${id}&export=download&authuser=0&confirm=t`;
}

function extractConfirmUrl(id: string, html: string): string | null {
  const action = html.match(/action="([^"]+)"/)?.[1]?.replace(/&amp;/g, "&") || "https://drive.usercontent.google.com/download";
  const params = new URLSearchParams();
  for (const m of html.matchAll(/<input[^>]+type=["']hidden["'][^>]*>/gi)) {
    const tag = m[0];
    const k = tag.match(/name=["']([^"']+)["']/i)?.[1];
    const v = tag.match(/value=["']([^"']*)["']/i)?.[1];
    if (k && v !== undefined) params.set(k, v);
  }
  if (!params.has("id")) params.set("id", id);
  if (!params.has("confirm")) params.set("confirm", "t");
  if (!params.get("uuid") && !params.get("at")) return null;
  return `${action}?${params.toString()}`;
}

/** Follow Drive redirects once and remember the final URL (and size) for 3 hours. */
export async function resolveDrive(id: string, force = false): Promise<string> {
  const hit = resolved.get(id);
  if (!force && hit && Date.now() - hit.at < 3 * 3600 * 1000) return hit.url;
  let url = directUrl(id);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Range: "bytes=0-0" }, redirect: "follow", signal: AbortSignal.timeout(35000) });
    const type = r.headers.get("content-type") || "";
    if (r.ok && !type.includes("text/html")) {
      url = r.url || url;
      const total = parseInt(r.headers.get("content-range")?.split("/")[1] || "", 10);
      if (total > 0) sizes.set(id, total);
    } else if (type.includes("text/html")) {
      const html = await r.text();
      const next = extractConfirmUrl(id, html);
      if (next) url = next;
    }
    r.body?.cancel().catch(() => { });
  } catch { }
  resolved.set(id, { url, at: Date.now() });
  return url;
}

/** Size in bytes, or 0 when the file is private / deleted / unreachable. */
export async function pdfSize(raw: string): Promise<number> {
  const id = cleanDriveId(raw);
  const st = await cachedPdfStat(id);
  if (st) return st.size;
  const known = sizes.get(id);
  if (known) return known;
  for (let attempt = 0; attempt < 2; attempt++) {
    const url = await resolveDrive(id, attempt > 0);
    const after = sizes.get(id);
    if (after) return after;
    const r = await fetch(url, { headers: { "User-Agent": UA, Range: "bytes=0-0" }, redirect: "follow", signal: AbortSignal.timeout(35000) }).catch(() => null);
    const total = parseInt(r?.headers.get("content-range")?.split("/")[1] || "", 10);
    r?.body?.cancel().catch(() => { });
    if (total > 0) {
      sizes.set(id, total);
      return total;
    }
  }
  return 0;
}

export async function cachedPdfStat(raw: string): Promise<{ path: string; size: number; mtimeMs: number } | null> {
  const id = cleanDriveId(raw);
  if (id.length < 10) return null;
  const p = cachePath(id);
  const st = await fsp.stat(p).catch(() => null);
  if (!st || !st.isFile() || st.size < 1024) return null;
  if (Date.now() - st.mtimeMs > CACHE_TTL_MS) {
    await fsp.rm(p, { force: true }).catch(() => { });
    return null;
  }
  if (Date.now() - st.mtimeMs > 10 * 60_000) {
    const now = new Date();
    fsp.utimes(p, now, now).catch(() => { });
  }
  return { path: p, size: st.size, mtimeMs: st.mtimeMs };
}

export async function lookupPdfFilename(raw: string, fallbackSlug = ""): Promise<string> {
  const id = cleanDriveId(raw);
  const cached = names.get(id);
  if (cached && Date.now() - cached.at < 3600_000) return cached.name;

  let name = "";
  try {
    const [s, post] = await Promise.all([
      getSettings().catch(() => readSettingsUncached()),
      (await col.posts()).findOne(
        { $or: [{ download_url: { $regex: id } }, { read_online_url: { $regex: id } }, { "episodes.links.url": { $regex: id } }] },
        { projection: { title: 1, episodes: 1 } },
      ),
    ]);
    if (post?.title) {
      const ep = (post.episodes || []).find((e) => (e.links || []).some((l) => l.url.includes(id)));
      const base = ep ? `${post.title} ${ep.title}` : post.title;
      const clean = (v: string) => v.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
      name = `${clean(base)}${s.site_name ? ` - ${clean(s.site_name)}` : ""}.pdf`;
    }
  } catch { }

  if (!name) {
    const stem = fallbackSlug.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    name = `${stem || "novel"}.pdf`;
  }
  names.set(id, { name, at: Date.now() });
  return name;
}

async function openUpstreamFetch(url: string, headers: Record<string, string>) {
  const ac = new AbortController();
  let timer = setTimeout(() => ac.abort(), 45_000);
  const clear = () => clearTimeout(timer);
  const bump = (ms = 30_000) => {
    clearTimeout(timer);
    timer = setTimeout(() => ac.abort(), ms);
  };
  try {
    const res = await fetch(url, { headers, redirect: "follow", signal: ac.signal });
    return { res, ac, clear, bump };
  } catch (e) {
    clear();
    throw e;
  }
}

async function openUpstream(id: string) {
  // 1) Try usercontent direct download (handles virus-scan confirmation form if returned)
  const firstUrl = resolved.get(id)?.url || directUrl(id);
  let attempt = await openUpstreamFetch(firstUrl, { "User-Agent": UA }).catch(() => null);
  if (attempt) {
    const ct = attempt.res.headers.get("content-type") || "";
    if (attempt.res.ok && !ct.includes("text/html") && attempt.res.body) return attempt;
    if (ct.includes("text/html")) {
      const cookies = (attempt.res.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).filter(Boolean);
      const html = await attempt.res.text().catch(() => "");
      attempt.clear();
      const confirmed = extractConfirmUrl(id, html);
      if (confirmed) {
        resolved.set(id, { url: confirmed, at: Date.now() });
        const hdrs: Record<string, string> = { "User-Agent": UA };
        if (cookies.length) hdrs.Cookie = cookies.join("; ");
        attempt = await openUpstreamFetch(confirmed, hdrs).catch(() => null);
        if (attempt && attempt.res.ok && !(attempt.res.headers.get("content-type") || "").includes("text/html") && attempt.res.body) return attempt;
        attempt?.res.body?.cancel().catch(() => { });
        attempt?.clear();
      }
    } else {
      attempt.res.body?.cancel().catch(() => { });
      attempt.clear();
    }
  }

  // 2) Fallback to Google Drive API v3 if configured in Admin → Settings
  const s = await getSettings().catch(() => readSettingsUncached()).catch(() => null);
  const apiKey = s?.google_api_key?.trim();
  if (apiKey) {
    const apiUrl = `https://www.googleapis.com/drive/v3/files/${id}?alt=media&acknowledgeAbuse=true&key=${encodeURIComponent(apiKey)}`;
    const apiAttempt = await openUpstreamFetch(apiUrl, { "User-Agent": UA, Referer: `${siteUrl()}/` }).catch(() => null);
    if (apiAttempt && apiAttempt.res.ok && !(apiAttempt.res.headers.get("content-type") || "").includes("text/html") && apiAttempt.res.body) {
      return apiAttempt;
    }
    apiAttempt?.res.body?.cancel().catch(() => { });
    apiAttempt?.clear();
  }

  return null;
}

async function prunePdfCache() {
  const now = Date.now();
  if (g._knLastPrune && now - g._knLastPrune < 30_000) return;
  g._knLastPrune = now;

  try {
    const dir = cacheDir();
    const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    const files: { path: string; size: number; mtimeMs: number }[] = [];
    let total = 0;

    for (const ent of entries) {
      if (!ent.isFile()) continue;
      const p = path.join(dir, ent.name);
      const st = await fsp.stat(p).catch(() => null);
      if (!st) continue;
      if (ent.name.includes(".part.")) {
        if (now - st.mtimeMs > 3600_000) await fsp.rm(p, { force: true }).catch(() => { });
        continue;
      }
      if (!ent.name.endsWith(".pdf")) continue;
      if (now - st.mtimeMs > CACHE_TTL_MS) {
        await fsp.rm(p, { force: true }).catch(() => { });
        continue;
      }
      total += st.size;
      files.push({ path: p, size: st.size, mtimeMs: st.mtimeMs });
    }

    if (total <= MAX_CACHE_BYTES) return;
    files.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const target = Math.floor(MAX_CACHE_BYTES * 0.85);
    for (const f of files) {
      if (total <= target) break;
      await fsp.rm(f.path, { force: true }).catch(() => { });
      total -= f.size;
    }
  } catch { }
}

export function startPdfJob(raw: string, isWarm = false): PdfJob | null {
  const id = cleanDriveId(raw);
  if (id.length < 10) return null;

  const existing = jobs.get(id);
  if (existing) {
    if (!isWarm) existing.isWarm = false;
    return existing;
  }

  if (isWarm) {
    let activeWarms = 0;
    for (const j of jobs.values()) if (j.isWarm && !j.done) activeWarms++;
    if (activeWarms >= MAX_CONCURRENT_WARMS) return null;
  }

  const emitter = new EventEmitter();
  emitter.setMaxListeners(100);
  const partPath = path.join(cacheDir(), `${id}.pdf.part.${process.pid}.${Date.now()}`);
  const finalPath = cachePath(id);
  let resolveReady!: (ok: boolean) => void;
  const ready = new Promise<boolean>((r) => (resolveReady = r));

  const job: PdfJob = {
    id,
    partPath,
    total: 0,
    written: 0,
    done: false,
    cachedPath: null,
    error: null,
    isWarm,
    emitter,
    ready,
  };
  jobs.set(id, job);

  void (async () => {
    let wh: fsp.FileHandle | null = null;
    let settledReady = false;
    let upstream: Awaited<ReturnType<typeof openUpstream>> = null;
    const markReady = (ok: boolean) => {
      if (!settledReady) {
        settledReady = true;
        resolveReady(ok);
      }
    };

    try {
      upstream = await openUpstream(id);
      if (!upstream || !upstream.res.body) throw new Error("Upstream unavailable");

      const total = parseInt(upstream.res.headers.get("content-length") || "0", 10) || 0;
      if (total > MAX_FILE_BYTES) throw new Error("Exceeds cache cap");
      job.total = total;
      if (total > 0) sizes.set(id, total);

      const reader = upstream.res.body.getReader();
      const first = await reader.read();
      upstream.bump();
      if (first.done || !first.value?.length) throw new Error("Empty upstream body");

      const head = Buffer.from(first.value.subarray(0, 64)).toString("utf8").trimStart().toLowerCase();
      if (head.startsWith("<!doctype") || head.startsWith("<html")) throw new Error("Google returned HTML instead of PDF");

      await fsp.mkdir(cacheDir(), { recursive: true });
      wh = await fsp.open(partPath, "w");
      await wh.write(first.value);
      job.written = first.value.length;
      markReady(true);
      emitter.emit("data");

      for (; ;) {
        const next = await reader.read();
        upstream.bump();
        if (next.done) break;
        if (!next.value?.length) continue;
        if (job.written + next.value.length > MAX_FILE_BYTES) throw new Error("Exceeds cache cap");
        await wh.write(next.value);
        job.written += next.value.length;
        emitter.emit("data");
      }

      upstream.clear();
      await wh.close();
      wh = null;

      if (job.written < 1024 || (job.total > 0 && job.written !== job.total)) {
        throw new Error("Incomplete download");
      }
      try {
        await fsp.rename(partPath, finalPath);
      } catch {
        await fsp.copyFile(partPath, finalPath);
        await fsp.rm(partPath, { force: true }).catch(() => { });
      }
      job.cachedPath = finalPath;
      sizes.set(id, job.written);
      void prunePdfCache();
    } catch (e) {
      upstream?.clear();
      upstream?.res.body?.cancel().catch(() => { });
      if (wh) await wh.close().catch(() => { });
      await fsp.rm(partPath, { force: true }).catch(() => { });
      job.error = (e as Error)?.message || "Download failed";
      markReady(false);
    } finally {
      job.done = true;
      jobs.delete(id);
      emitter.emit("done");
    }
  })();

  return job;
}

/**
 * Where a download stands: "cached" (on our server), "streaming" (Google is sending bytes),
 * "waiting" (asked Google, no bytes yet), "failed", or "none". `start` begins fetching
 * for a reader who pressed Download (not limited like background warming).
 */
export async function pdfPrepare(raw: string, start: boolean): Promise<{ state: "cached" | "streaming" | "waiting" | "failed" | "none"; written: number; total: number }> {
  const id = cleanDriveId(raw);
  const st = await cachedPdfStat(id);
  if (st) return { state: "cached", written: st.size, total: st.size };
  let job: PdfJob | undefined = jobs.get(id);
  if (!job && start) job = startPdfJob(id, false) || undefined;
  if (!job) return { state: "none", written: 0, total: 0 };
  if (job.error) return { state: "failed", written: job.written, total: job.total };
  return { state: job.written > 0 ? "streaming" : "waiting", written: job.written, total: job.total };
}

export async function warmPdf(raw: string): Promise<"cached" | "warming" | "busy" | "invalid"> {
  const id = cleanDriveId(raw);
  if (id.length < 10) return "invalid";
  if (await cachedPdfStat(id)) return "cached";
  if (jobs.has(id)) return "warming";
  const job = startPdfJob(id, true);
  return job ? "warming" : "busy";
}

export function tailPdfJob(job: PdfJob): ReadableStream<Uint8Array> {
  if (job.done && job.cachedPath) {
    return nodeStream(job.cachedPath, 0, Math.max(0, job.written - 1));
  }

  let fh: fsp.FileHandle | null = null;
  let pos = 0;
  let closed = false;
  let wake: (() => void) | null = null;
  const buf = Buffer.allocUnsafe(CHUNK_SIZE);

  const onEvent = () => {
    if (wake) {
      const fn = wake;
      wake = null;
      fn();
    }
  };
  job.emitter.on("data", onEvent);
  job.emitter.on("done", onEvent);

  const cleanup = async () => {
    if (closed) return;
    closed = true;
    job.emitter.off("data", onEvent);
    job.emitter.off("done", onEvent);
    onEvent();
    if (fh) {
      const handle = fh;
      fh = null;
      await handle.close().catch(() => { });
    }
  };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (!closed) {
          if (!fh) {
            const target = job.cachedPath || job.partPath;
            fh = await fsp.open(target, "r").catch(() => null);
            if (!fh && job.cachedPath) fh = await fsp.open(job.cachedPath, "r");
            if (!fh) throw new Error("Stream file unavailable");
          }
          const avail = job.written - pos;
          if (avail > 0) {
            const { bytesRead } = await fh.read(buf, 0, Math.min(avail, buf.length), pos);
            if (bytesRead > 0) {
              pos += bytesRead;
              controller.enqueue(Uint8Array.from(buf.subarray(0, bytesRead)));
              return;
            }
          }
          if (job.done) {
            if (job.error || (job.total > 0 && pos < job.total)) {
              throw new Error(job.error || "Download interrupted");
            }
            await cleanup();
            controller.close();
            return;
          }
          await new Promise<void>((resolve) => {
            wake = resolve;
          });
        }
      } catch (e) {
        await cleanup();
        controller.error(e);
      }
    },
    async cancel() {
      await cleanup();
    },
  });
}

export function fallbackDriveUrl(raw: string): string {
  const id = cleanDriveId(raw);
  return resolved.get(id)?.url || driveDownloadUrl(id);
}
