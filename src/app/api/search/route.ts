import { liveSearch } from "@/lib/data";
import { letterImage, placeholderCover, thumbUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

/** Quick results under the search box: matching writers (round icons) and novels. */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") || "").slice(0, 100);
  const { novels, writers } = await liveSearch(q, 12);
  return Response.json(
    {
      writers: writers.map((w) => ({ name: w.name, link: `/${w.slug}/`, img: w.image ? thumbUrl(w.image, 200) : letterImage(w.name), count: w.count })),
      novels: novels.map((h) => ({ title: h.title, writer_name: h.writer_name, link: `/${h.slug}/`, img: h.image ? thumbUrl(h.image, 200) : placeholderCover(h.title) })),
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
}
