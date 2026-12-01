/** Google Drive's own viewer (Google renders the pages on its servers). */
export function drivePreviewUrl(driveId: string) {
  return `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`;
}

/** Direct Google download fallback URL. */
export function driveDownloadUrl(driveId: string) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`;
}

/** Same-origin CDN-cacheable PDF download path (ends in .pdf so Cloudflare caches it). */
export function localPdfUrl(driveId: string, slug = "novel") {
  const safe = slug.replace(/[^a-z0-9-]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "novel";
  return `/api/pdf/${encodeURIComponent(driveId)}/${safe}.pdf`;
}
