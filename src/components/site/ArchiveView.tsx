import "@/styles/carousel.css";
import { getArchive, getCarouselCategories, getCarouselWriters, getCategory, getImageText, getWriter, getWriterGenres } from "@/lib/data";
import RoundCarousel from "./RoundCarousel";
import { searchWriters } from "@/lib/search";
import { categorySchemas, writerSchemas } from "@/lib/seo";
import { getSettings, siteUrl } from "@/lib/settings";
import JsonLd from "../JsonLd";
import BookCard from "./BookCard";
import { normalizeHeadings } from "@/lib/utils";
import LoadMore from "./LoadMore";

export default async function ArchiveView({ kind, id, search, page = 1 }: { kind: "category" | "writer" | "search"; id?: number; search?: string; page?: number }) {
  const base = siteUrl();
  const s = await getSettings();
  let heading = "Search Results";
  let bottom = "";
  let slug = "";
  let schema: unknown[] = [];
  const filter: { categoryId?: number; writerId?: number; search?: string } = {};

  let cat: Awaited<ReturnType<typeof getCategory>> = null;
  let writer: Awaited<ReturnType<typeof getWriter>> = null;
  if (kind === "category" && id) {
    cat = (await getCategory(id))!;
    heading = cat.h1 || cat.name;
    bottom = cat.description;
    slug = cat.slug;
    filter.categoryId = id;
  } else if (kind === "writer" && id) {
    writer = (await getWriter(id))!;
    heading = writer.name;
    bottom = writer.bio;
    slug = writer.slug;
    filter.writerId = id;
  } else {
    filter.search = search || "";
  }

  const [{ items, totalPages, total }, rail, foundWriters] = await Promise.all([
    getArchive(filter, page, 12),
    kind === "writer" ? getCarouselWriters() : kind === "category" ? getCarouselCategories() : Promise.resolve([]),
    kind === "search" && page === 1 ? searchWriters(filter.search || "", 8) : Promise.resolve([]),
  ]);
  // schema.org for this page (built from the page's own content)
  if (cat) {
    const it = cat.image ? (await getImageText([cat.image]))[cat.image] : null;
    schema = categorySchemas(base, s, { name: cat.name, heading: cat.h1 || "", slug: cat.slug, description: cat.description, image: cat.image }, { novels: items, total, imageText: it });
  } else if (writer) {
    const [it, genres] = await Promise.all([writer.profile_pic ? getImageText([writer.profile_pic]) : Promise.resolve({} as Awaited<ReturnType<typeof getImageText>>), getWriterGenres(writer.id)]);
    schema = writerSchemas(base, s, { ...writer, facts: writer.facts as Parameters<typeof writerSchemas>[2]["facts"] }, { novels: items, total, genres: genres.names, created: genres.first, modified: genres.last, imageText: writer.profile_pic ? it[writer.profile_pic] : null });
  }
  const query = new URLSearchParams();
  if (filter.categoryId) query.set("category", String(filter.categoryId));
  if (filter.writerId) query.set("writer", String(filter.writerId));
  if (filter.search) query.set("search", filter.search);

  return (
    <>
      {schema.map((d, i) => (
        <JsonLd key={i} data={d} />
      ))}
      {kind !== "search" && rail.length ? (
        <div className="global-container round-rail">
          <RoundCarousel items={rail} active={slug} label={kind === "writer" ? "Writers" : "Categories"} />
        </div>
      ) : null}
      <div className="py-8 bg-slate-50/50 border-b border-slate-100/80">
        <div className="global-container">
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900" style={{ margin: 0 }}>
            {heading}
          </h1>
          {page > 1 ? (
            <p className="text-sm text-slate-500" style={{ margin: "4px 0 0" }}>
              Page {page} of {totalPages}
            </p>
          ) : null}
          {kind === "search" ? (
            <p className="text-sm text-slate-500 mt-1" style={{ margin: "4px 0 0" }}>
              Showing results for: <span className="font-semibold text-slate-800">&quot;{search}&quot;</span> ({total})
            </p>
          ) : null}
        </div>
      </div>

      {foundWriters.length ? (
        <section className="global-container search-writers" aria-label="Writers">
          <h2 className="search-sec-h">Writers</h2>
          <RoundCarousel items={foundWriters.map((w) => ({ id: w.id, name: w.name, slug: w.slug, image: w.image }))} label="Writers found" />
        </section>
      ) : null}

      <div className="global-container py-10">
        {kind === "search" && foundWriters.length && items.length ? <h2 className="search-sec-h">Novels</h2> : <h2 className="sr-only">{kind === "search" ? `Novels matching “${search}”` : /novels?\s*$/i.test(heading) ? heading : `${heading} novels`}</h2>}
        <div id="posts-container" className="kn-novel-grid">
          {items.length ? (
            items.map((p, i) => <BookCard key={p.id} post={p} coverClass="mb-4" small={false} eager={i < 3} />)
          ) : (
            <div className="col-span-full rounded-md border border-amber-100 bg-amber-50 px-4 py-6 text-center text-amber-700">No novels found matching your criteria.</div>
          )}
          {totalPages > page ? <LoadMore query={query.toString()} totalPages={totalPages} start={page} /> : null}
        </div>
        {slug && page > 1 ? (
          <a href={`/${slug}/`} className="kn-first">
            ‹ Back to the first page
          </a>
        ) : null}
        {slug && totalPages > 1 ? (
          <>
            <PageLinks base={`/${slug}/`} page={page} pages={totalPages} />
            <noscript>
              <style>{`.kn-pages{position:static!important;width:auto;height:auto;margin:22px 0 0!important;overflow:visible;clip-path:none;white-space:normal}`}</style>
            </noscript>
          </>
        ) : null}
      </div>

      {/* the description is shown on page 1 only, so pages 2, 3… don't repeat the same text */}
      {bottom && page === 1 ? (
        <div className="border-t border-slate-100 bg-slate-50/50 py-12 mb-6" data-slug={slug}>
          <div className="global-container">
            <div className="prose prose-slate max-w-none text-slate-600 text-sm md:text-base leading-relaxed bg-white rounded-md p-6 md:p-8 border border-slate-100 shadow-sm" dangerouslySetInnerHTML={{ __html: normalizeHeadings(bottom) }} />
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Plain page links (PHP's ?page=N format) so search engines can reach every novel. */
function PageLinks({ base, page, pages }: { base: string; page: number; pages: number }) {
  const href = (n: number) => (n <= 1 ? base : `${base}?page=${n}`);
  const nums = [...new Set([1, 2, page - 1, page, page + 1, pages - 1, pages].filter((n) => n >= 1 && n <= pages))].sort((a, b) => a - b);
  return (
    <nav className="kn-pages" aria-label="Pages">
      {page > 1 ? (
        <a href={href(page - 1)} rel="prev">
          ‹ Previous
        </a>
      ) : null}
      {nums.map((n, i) => (
        <span key={n} style={{ display: "contents" }}>
          {i > 0 && n - nums[i - 1] > 1 ? <span className="gap">…</span> : null}
          {n === page ? <b aria-current="page">{n}</b> : <a href={href(n)}>{n}</a>}
        </span>
      ))}
      {page < pages ? (
        <a href={href(page + 1)} rel="next">
          Next ›
        </a>
      ) : null}
    </nav>
  );
}
