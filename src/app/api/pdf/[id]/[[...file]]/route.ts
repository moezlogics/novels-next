import { col } from "@/lib/db";
import { cachedPdfStat, cleanDriveId, fallbackDriveUrl, lookupPdfFilename, pdfSize, startPdfJob, tailPdfJob, warmPdf } from "@/lib/pdfCache";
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

  const job = startPdfJob(id, false);
  if (!job) return Response.redirect(fallbackDriveUrl(id), 302);

  const ok = await job.ready;
  const doneStat = await cachedPdfStat(id);
  if (doneStat) return serveCached(req, doneStat, filename, false);
  if (!ok) return Response.redirect(fallbackDriveUrl(id), 302);

  const range = req.headers.get("range");
  if (range && !/^bytes=0-\d*$/.test(range)) {
    // Non-zero byte range while still downloading: wait briefly for file completion, else redirect
    await Promise.race([
      new Promise<void>((resolve) => {
        if (job.done) return resolve();
        job.emitter.once("done", resolve);
      }),
      new Promise<void>((resolve) => setTimeout(resolve, 20_000)),
    ]);
    const afterStat = await cachedPdfStat(id);
    if (afterStat) return serveCached(req, afterStat, filename, false);
    return Response.redirect(fallbackDriveUrl(id), 302);
  }

  const headers = pdfHeaders(filename, "STREAM");
  if (job.total > 0) headers["Content-Length"] = String(job.total);
  if (range && job.total > 0) {
    const r = parseRange(range, job.total);
    if (r && r !== "invalid") {
      headers["Content-Range"] = `bytes ${r.start}-${r.end}/${job.total}`;
      headers["Content-Length"] = String(r.end - r.start + 1);
      return new Response(tailPdfJob(job), { status: 206, headers });
    }
  }
  return new Response(tailPdfJob(job), { headers });
}

export function GET(req: Request, ctx: Ctx) {
  return handleGetOrHead(req, ctx, false);
}

export function HEAD(req: Request, ctx: Ctx) {
  return handleGetOrHead(req, ctx, true);
}
