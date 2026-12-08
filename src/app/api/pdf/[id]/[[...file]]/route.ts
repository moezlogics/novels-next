import { col } from "@/lib/db";
import { PDF_CACHE_CAP, cachedPdfStat, cleanDriveId, fallbackDriveUrl, lookupPdfFilename, pdfPrepare, pdfSize, startPdfJob, tailPdfJob, warmPdf, type PdfJob } from "@/lib/pdfCache";
import { nodeStream } from "@/lib/serveFile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function disposition(name: string) {
  const utf8 = name.replace(/[\r\n]/g, " ").trim() || "Novel.pdf";
  const ascii = utf8.replace(/[^\x20-\x7E]/g, "").replace(/["\\]/g, "").trim() || "Novel.pdf";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(utf8)}`;
}

function pdfHeaders(filename: string, cacheStatus: "HIT" | "STREAM" | "MISS"): Record<string, string> {
  return {
    "Content-Type": "application/pdf",
    "Content-Disposition": disposition(filename),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=2592000, s-maxage=2592000",
    "Cloudflare-CDN-Cache-Control": "public, max-age=2592000",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Cache": cacheStatus,
  };
}

function parseRange(range: string | null, total: number): { start: number; end: number } | "invalid" | null {
  if (!range) return null;
  if (!/^bytes=\d*-\d*$/.test(range)) return "invalid";
  const [a, b] = range.replace("bytes=", "").split("-");
  if (!a && !b) return "invalid";
  const start = a ? parseInt(a, 10) : Math.max(0, total - parseInt(b, 10));
  const end = a && b ? Math.min(parseInt(b, 10), total - 1) : total - 1;
  if (start > end || start >= total || start < 0) return "invalid";
  return { start, end };
}

function serveCached(req: Request, st: { path: string; size: number; mtimeMs: number }, filename: string, isHead: boolean): Response {
  const etag = `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
  const headers = { ...pdfHeaders(filename, "HIT"), ETag: etag };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

  const r = parseRange(req.headers.get("range"), st.size);
  if (r === "invalid") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${st.size}` } });
  if (r) {
    const h = { ...headers, "Content-Range": `bytes ${r.start}-${r.end}/${st.size}`, "Content-Length": String(r.end - r.start + 1) };
    return new Response(isHead ? null : nodeStream(st.path, r.start, r.end), { status: 206, headers: h });
  }
  const h = { ...headers, "Content-Length": String(st.size) };
  return new Response(isHead ? null : nodeStream(st.path, 0, st.size - 1), { headers: h });
}

type Ctx = { params: Promise<{ id: string; file?: string[] }> };

export async function POST(req: Request, ctx: Ctx) {
  const id = cleanDriveId((await ctx.params).id);
  if (id.length < 10) return Response.json({ status: "invalid" }, { status: 400 });
  const url = new URL(req.url);
  if (url.searchParams.has("prepare")) {
    // too big for our cache: tell the page to use Google's own link
    const saved = await (await col.posts()).findOne({ $or: [{ read_online_url: { $regex: id } }, { download_url: { $regex: id } }] }, { projection: { pdf_size: 1 } });
    if ((saved?.pdf_size || 0) > PDF_CACHE_CAP) return Response.json({ state: "direct", url: fallbackDriveUrl(id) }, { headers: { "Cache-Control": "no-store" } });
    return Response.json(await pdfPrepare(id, true), { headers: { "Cache-Control": "no-store" } });
  }
  if (!url.searchParams.has("warm")) return Response.json({ error: "Unsupported" }, { status: 400 });
  const status = await warmPdf(id);
  return Response.json({ status }, { headers: { "Cache-Control": "no-store" } });
}

async function handleGetOrHead(req: Request, ctx: Ctx, isHead: boolean) {
  const { id: rawId, file } = await ctx.params;
  const id = cleanDriveId(rawId);
  if (id.length < 10) return new Response("Invalid file id", { status: 400 });
  const url = new URL(req.url);

  if (url.searchParams.has("info")) {
    const size = await pdfSize(id);
    if (!size) return Response.json({ error: "Could not reach this PDF on Google Drive. Make sure it is shared publicly." }, { status: 502, headers: { "Cache-Control": "no-store" } });
    (await col.posts()).updateMany({ read_online_url: { $regex: id }, pdf_size: { $ne: size } }, { $set: { pdf_size: size } }).catch(() => {});
    return Response.json({ size }, { headers: { "Cache-Control": "public, max-age=3600", "Cloudflare-CDN-Cache-Control": "public, max-age=3600" } });
  }

  if (url.searchParams.has("status")) return Response.json(await pdfPrepare(id, false), { headers: { "Cache-Control": "no-store" } });

  if (url.searchParams.has("warm")) {
    const status = await warmPdf(id);
    return Response.json({ status }, { headers: { "Cache-Control": "no-store" } });
  }

  const filename = await lookupPdfFilename(id, file?.[0] || "");
  const st = await cachedPdfStat(id);
  if (st) return serveCached(req, st, filename, isHead);

  if (isHead) {
    const size = await pdfSize(id);
    if (!size) return Response.redirect(fallbackDriveUrl(id), 302);
    return new Response(null, { headers: { ...pdfHeaders(filename, "MISS"), "Content-Length": String(size) } });
  }

  // Novels too big for our cache go straight to Google's own download link
  const saved = await (await col.posts()).findOne({ $or: [{ read_online_url: { $regex: id } }, { download_url: { $regex: id } }] }, { projection: { pdf_size: 1 } });
  if ((saved?.pdf_size || 0) > PDF_CACHE_CAP) return Response.redirect(fallbackDriveUrl(id), 302);

  const job = startPdfJob(id, false);
  if (!job) return Response.redirect(fallbackDriveUrl(id), 302);

  // Google needs 20–30 s before it sends the first byte of a big PDF. Waiting silently made
  // readers think the button was broken, so we answer within 3 s: the browser shows the download
  // straight away and fills it as the bytes arrive.
  const quick = await Promise.race([job.ready, new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
  const doneStat = await cachedPdfStat(id);
  if (doneStat) return serveCached(req, doneStat, filename, false);
  if (quick === false) return Response.redirect(fallbackDriveUrl(id), 302);

  // still arriving from Google: send the whole file (no byte ranges until it is saved)
  const headers: Record<string, string> = { ...pdfHeaders(filename, "STREAM"), "Accept-Ranges": "none" };
  if (quick === true && job.total > 0) headers["Content-Length"] = String(job.total);
  return new Response(quick === true ? tailPdfJob(job) : afterReady(job, id), { headers });
}

/** A stream that waits for Google's first bytes, then passes the file on. */
function afterReady(job: PdfJob, id: string): ReadableStream<Uint8Array> {
  let inner: ReadableStreamDefaultReader<Uint8Array> | null = null;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        if (!inner) {
          const ok = await job.ready;
          const st = await cachedPdfStat(id);
          const src = st ? nodeStream(st.path, 0, st.size - 1) : ok ? tailPdfJob(job) : null;
          if (!src) {
            controller.error(new Error("Google Drive did not send the file"));
            return;
          }
          inner = src.getReader();
        }
        const { done, value } = await inner.read();
        if (done) controller.close();
        else controller.enqueue(value);
      } catch (e) {
        controller.error(e);
      }
    },
    cancel(reason) {
      inner?.cancel(reason).catch(() => {});
    },
  });
}

export function GET(req: Request, ctx: Ctx) {
  return handleGetOrHead(req, ctx, false);
}

export function HEAD(req: Request, ctx: Ctx) {
  return handleGetOrHead(req, ctx, true);
}
