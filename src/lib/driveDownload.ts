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

export async function downloadDrive(opts: { driveId: string; apiKey?: string; filename?: string; size?: number; onProgress?: (p: DlProgress) => void }): Promise<"browser"> {
  const filename = opts.filename || "Novel.pdf";
  const a = document.createElement("a");
  a.href = pdfDownloadPath(opts.driveId, filename);
  a.download = filename;
  a.rel = "nofollow noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return "browser";
}
