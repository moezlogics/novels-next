"use client";
import { localPdfUrl } from "./pdfConst";
import { slugify } from "./utils";

/**
 * Downloads a novel PDF through our same-origin `/api/pdf/<id>/<slug>.pdf` cache/stream endpoint
 * using the browser's native downloader (zero JS RAM, pause/resume support, and CDN + server caching
 * so readers don't wait 10–30s on Google Drive).
 */

export interface DlProgress {
  loaded: number;
  total: number;
}

const warmState = new Map<string, Promise<"cached" | "warming" | "busy">>();

export function pdfFilename(title: string, site: string) {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  return `${clean(title) || "Novel"}${site ? ` - ${clean(site)}` : ""}.pdf`;
}

export function pdfDownloadPath(driveId: string, filename: string) {
  const slug = slugify(filename.replace(/\.pdf$/i, "")).slice(0, 90) || "novel";
  return localPdfUrl(driveId, slug);
}

export function canWarmPdf(): boolean {
  if (typeof navigator === "undefined") return false;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !(c?.saveData || /(^|-)2g$/.test(c?.effectiveType || ""));
}

export function warmPdfCache(driveId: string): Promise<"cached" | "warming" | "busy"> {
  if (!driveId || !canWarmPdf()) return Promise.resolve("busy");
  const hit = warmState.get(driveId);
  if (hit) return hit;
  const p = fetch(`/api/pdf/${encodeURIComponent(driveId)}/?warm=1`, { method: "POST", credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : { status: "busy" }))
    .then((d) => (d?.status === "cached" || d?.status === "warming" ? d.status : "busy") as "cached" | "warming" | "busy")
    .catch(() => "busy" as const);
  warmState.set(driveId, p);
  return p;
}

function clickDownload(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.rel = "nofollow noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Download a novel. Google needs 20–40 s before it sends the first byte of a big PDF, and the
 * browser shows nothing during that time. So we first ask our server to fetch it and report
 * back every second (`onWait(seconds)`); as soon as bytes are coming (or it is already saved)
 * the browser download starts, and fills up straight away.
 */
export async function downloadDrive(opts: { driveId: string; apiKey?: string; filename?: string; size?: number; onProgress?: (p: DlProgress) => void; onWait?: (secs: number) => void }): Promise<"browser"> {
  const filename = opts.filename || "Novel.pdf";
  const href = pdfDownloadPath(opts.driveId, filename);
  const api = `/api/pdf/${encodeURIComponent(opts.driveId)}/`;
  type St = { state?: string; url?: string };
  const ask = (q: string, method = "GET") =>
    fetch(`${api}?${q}=1`, { method, cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<St>) : ({} as St)))
      .catch(() => ({}) as St);
  let st = await ask("prepare", "POST");
  if (st.state === "direct" && st.url) {
    window.location.href = st.url; // too big for our server: Google's own download
    return "browser";
  }
  const t0 = Date.now();
  while (st.state === "waiting" && Date.now() - t0 < 75000) {
    opts.onWait?.(Math.round((Date.now() - t0) / 1000));
    await new Promise((ok) => setTimeout(ok, 1000));
    st = await ask("status");
  }
  clickDownload(href, filename);
  return "browser";
}
