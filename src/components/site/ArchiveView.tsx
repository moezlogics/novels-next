import { Fragment } from "react";
import "@/styles/carousel.css";
import { getArchive, getCarouselCategories, getCarouselWriters, getCategory, getImageText, getWriter, getWriterGenres } from "@/lib/data";
import RoundCarousel from "./RoundCarousel";
import { searchWriters } from "@/lib/search";
import { categorySchemas, writerSchemas } from "@/lib/seo";
import { getSettings, siteUrl } from "@/lib/settings";
import JsonLd from "../JsonLd";
import BookCard from "./BookCard";
import { normalizeHeadings, thumbUrl } from "@/lib/utils";
import { socialList } from "@/lib/socials";
import LoadMore from "./LoadMore";
import { AdUnitView, AdZone } from "../ads/AdSlot";
import { adsAt, toAdConfig } from "@/lib/ads";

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
  }
  let writerGenres: string[] = [];
  let writerPicAlt = "";
  if (writer) {
    const [it, genres] = await Promise.all([writer.profile_pic ? getImageText([writer.profile_pic]) : Promise.resolve({} as Awaited<ReturnType<typeof getImageText>>), getWriterGenres(writer.id)]);
    schema = writerSchemas(base, s, { ...writer, facts: writer.facts as Parameters<typeof writerSchemas>[2]["facts"] }, { novels: items, total, genres: genres.names, created: genres.first, modified: genres.last, imageText: writer.profile_pic ? it[writer.profile_pic] : null });
    writerGenres = genres.names.slice(0, 3);
    writerPicAlt = (writer.profile_pic && it[writer.profile_pic]?.alt) || `${writer.name}, Urdu novelist`;
  }
  const socials = writer ? socialList(writer.socials) : [];
  const adConf = toAdConfig(s);
  const archFeed = adsAt(adConf, "archive", "feed");
  const archEvery = adConf.archiveEvery;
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
      {writer ? (
        <div className="wr-head-wrap">
          <div className="global-container wr-head">
            {writer.profile_pic ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="wr-av" src={thumbUrl(writer.profile_pic, 200)} alt={writerPicAlt} width={88} height={88} decoding="async" />
            ) : (
              <span className="wr-av wr-av-l" aria-hidden="true">
                {writer.name.trim().charAt(0).toUpperCase()}
              </span>
            )}
            <div className="wr-info">
              <h1>{heading}</h1>
              <p className="wr-meta">
                {page > 1 ? `Page ${page} of ${totalPages} · ` : ""}
                {total} {total === 1 ? "novel" : "novels"}
                {writerGenres.length ? ` · ${writerGenres.join(", ")}` : ""}
              </p>
              {page === 1 && writer.short_bio ? <p className="wr-bio">{writer.short_bio}</p> : null}
              {socials.length ? (
                <ul className="wr-social" aria-label={`${writer.name} on social media`}>
                  {socials.map((x) => (
                    <li key={x.k}>
                      <a href={x.url} target="_blank" rel="nofollow noopener noreferrer external" className={`wr-s wr-s-${x.k}`} title={`${writer.name} on ${x.label}`} aria-label={`${writer.name} on ${x.label}`}>
                        <i className={x.icon} aria-hidden="true"></i>
                        <span>{x.label.replace(/ \(.*\)$/, "").replace(/ channel$/, "")}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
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
      )}

      {foundWriters.length ? (
        <section className="global-container search-writers" aria-label="Writers">
          <h2 className="search-sec-h">Writers</h2>
          <RoundCarousel items={foundWriters.map((w) => ({ id: w.id, name: w.name, slug: w.slug, image: w.image }))} label="Writers found" />
        </section>
      ) : null}

      <div className="global-container py-10">
        <AdZone page="archive" at="top" />
        {kind === "search" && foundWriters.length && items.length ? <h2 className="search-sec-h">Novels</h2> : <h2 className="sr-only">{kind === "search" ? `Novels matching “${search}”` : /novels?\s*$/i.test(heading) ? heading : `${heading} novels`}</h2>}
        <div id="posts-container" className="kn-novel-grid">
          {items.length ? (
            items.map((p, i) => (
              <Fragment key={p.id}>
                <BookCard post={p} coverClass="mb-4" small={false} eager={i < 3} />
                {archFeed.length && (i + 1) % archEvery === 0 && i < items.length - 1 ? (
                  <AdUnitView unit={archFeed[Math.floor(i / archEvery) % archFeed.length]!} className="kn-ad--feed" suffix={`a-${i}`} />
                ) : null}
              </Fragment>
            ))
          ) : (
            <div className="col-span-full rounded-md border border-amber-100 bg-amber-50 px-4 py-6 text-center text-amber-700">No novels found matching your criteria.</div>
          )}
          {totalPages > page ? <LoadMore query={query.toString()} totalPages={totalPages} start={page} initialCount={(page - 1) * 12 + items.length} /> : null}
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
        <AdZone page="archive" at="bottom" />
      </div>

      {/* the description is shown on page 1 only, so pages 2, 3… don't repeat the same text */}
      {bottom && page === 1 ? (
        <div className="border-t border-slate-100 bg-slate-50/50 py-12 mb-6" data-slug={slug}>
          <div className="global-container">
            <div className="kn-prose max-w-none text-[0.95rem] md:text-base bg-white rounded-md p-6 md:p-8 border border-slate-100 shadow-sm" dangerouslySetInnerHTML={{ __html: normalizeHeadings(bottom) }} />
          </div>
        </div>
      ) : null}
      <AdZone page="archive" at="end" wrap="global-container pb-6" />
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
