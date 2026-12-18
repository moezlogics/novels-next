import Link from "next/link";
import { getImageText, htmlImagePaths, withImageText, type CommentView, type NovelDetail } from "@/lib/data";
import { preconnect } from "react-dom";
import { getSettings, siteUrl } from "@/lib/settings";
import { bookSchema, breadcrumb } from "@/lib/seo";
import { cleanDescription, coverSrcSet, extractDriveId, mediaUrl, normalizeHeadings, outsideLink, placeholderCover, thumbUrl } from "@/lib/utils";
import JsonLd from "../JsonLd";
import Ico from "../Icons";
import Comments from "./Comments";
import { DownloadButton, EpisodeList, NovelTracker, ReadButton } from "./NovelClient";
import { WhatsAppGlyph } from "../site/WhatsAppFab";
import SaveButton from "./SaveButton";
import { TextReading } from "./TextEpisodes";
import { DEFAULT_WORDS } from "@/lib/novelWords";
import BookCard from "../site/BookCard";
import { AdZone } from "../ads/AdSlot";

function RelCard({ p }: { p: { id: number; title: string; slug: string; image: string } }) {
  return (
    <Link className="sp-rel-card" href={`/${p.slug}/`}>
      <span className="sp-rel-cover">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.image ? thumbUrl(p.image, 200) : placeholderCover(p.title)} srcSet={p.image ? coverSrcSet(p.image) : undefined} sizes="(min-width: 768px) 140px, 25vw" alt={`${p.title} novel cover`} loading="lazy" decoding="async" width={120} height={150} />
      </span>
      <span className="sp-rel-title">{p.title}</span>
    </Link>
  );
}

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Karachi" });

export default async function NovelView({ novel: n, comments }: { novel: NovelDetail; comments: CommentView[] }) {
  const base = siteUrl();
  const s = await getSettings();
  const url = `${base}/${n.slug}/`;
  // "text" novels: episodes written on the site, read in our own reader (no Drive, no download)
  const text = n.read_mode === "text";
  // scheduled episodes count once their time has passed (the browser re-checks on its own clock)
  const asOf = Date.now();
  const liveChapters = n.chapters.filter((c) => !c.soon || +new Date(c.at) <= asOf);
  const readId = text ? null : extractDriveId(n.read_online_url);
  const dl = { apiKey: s.google_api_key || "", size: n.pdf_size || 0, site: s.site_name };
  if (readId) {
    // open the connections to Google's viewer in the page's first bytes (before any JS runs)
    preconnect("https://drive.google.com");
    preconnect("https://www.gstatic.com", { crossOrigin: "anonymous" });
    preconnect("https://drive.google.com", { crossOrigin: "use-credentials" });
  }
  const dlId = text ? null : extractDriveId(n.download_url);
  // outside links: say honestly where they go (a WhatsApp channel or a YouTube playlist is not a PDF)
  const readOut = !text && !readId && n.read_online_url ? outsideLink(n.read_online_url) : null;
  const dlOut = !text && !dlId && n.download_url ? outsideLink(n.download_url) : null;
  // a "download" that is not a file is hidden; if it goes to the same page as "read", show one button only
  const showDl = !text && !!n.download_url && s.download_enabled !== false && (dlId ? true : dlOut?.kind === "file" || (!!dlOut && n.download_url !== n.read_online_url && !readOut));
  const cover = n.image ? thumbUrl(n.image, 400) : placeholderCover(n.title);
  const imgText = await getImageText([n.image, n.writer?.profile_pic || "", ...htmlImagePaths(n.description)]);
  const coverText = imgText[n.image] || null;
  const writerText = n.writer?.profile_pic ? imgText[n.writer.profile_pic] || null : null;
  const showShop = n.product && !s.shop_coming_soon;
  const hasSeries = n.series && n.seasons.length > 1;

  return (
    <>
      <JsonLd data={bookSchema(base, { ...n, writer: n.writer, facts: n.facts, episodes: text ? liveChapters : n.episodes }, coverText)} />
      <JsonLd data={breadcrumb(base, [...(n.category ? [{ name: n.category.name, path: `/${n.category.slug}/` }] : []), { name: n.title, path: `/${n.slug}/` }])} />
      {hasSeries ? (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `${n.series!.name} — Seasons`,
            itemListOrder: "https://schema.org/ItemListOrderAscending",
            numberOfItems: n.seasons.length,
            itemListElement: n.seasons.map((x, i) => ({ "@type": "ListItem", position: i + 1, url: `${base}/${x.slug}/`, name: x.title })),
          }}
        />
      ) : null}
      <NovelTracker id={n.id} catId={n.category?.id || 0} />

      <div className="sp-wrap">
        <div className="sp-hero">
          <div className="sp-hero-img">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover} srcSet={n.image ? coverSrcSet(n.image) : undefined} sizes="(min-width: 768px) 290px, (min-width: 501px) 200px, 145px" alt={coverText?.alt || `${n.title} novel cover`} title={coverText?.title || undefined} fetchPriority="high" loading="eager" decoding="async" width={260} height={325} />
            <SaveButton card={{ id: n.id, title: n.title, slug: n.slug, image: n.image, writer_name: n.writer?.name || "" }} />
            {showShop ? (
              <div className="sp-buy-now-wrap">
                <Link href={`/shop/${n.product!.slug}/`} className="sp-buy-now-btn" rel="nofollow">
                  <Ico name="shop" /> Buy Hard Book
                </Link>
              </div>
            ) : null}
            {s.whatsapp_channel_url ? (
              <a href={s.whatsapp_channel_url} target="_blank" rel="noopener" className="sp-wa-under" aria-label="Join our WhatsApp Channel">
                <WhatsAppGlyph />
                <span className="sp-wa-short">Join Channel</span>
                <span className="sp-wa-long">Join WhatsApp Channel</span>
              </a>
            ) : null}
          </div>
          <div className="sp-hero-info">
            <h1 className="sp-title">{n.title}</h1>
            <div className="sp-meta-row">
              {n.writer ? (
                <span className="sp-meta-item">
                  <Ico name="user" style={{ width: "0.75rem", height: "0.75rem" }} strokeWidth={2.5} />
                  <Link href={`/${n.writer.slug}/`}>{n.writer.name}</Link>
                </span>
              ) : null}
              {s.comments_enabled !== false ? (
                <span className="sp-meta-item">
                  <Ico name="chat" style={{ width: "0.75rem", height: "0.75rem" }} strokeWidth={2.5} />
                  <a href="#comments" style={{ textDecoration: "none", color: "inherit" }}>
                    {comments.length} Comments
                  </a>
                </span>
              ) : null}
              <span className="sp-meta-item">
                <i className="fa-regular fa-calendar" style={{ width: "0.75rem", height: "0.75rem" }}></i>
                {n.updated_at.slice(0, 10) > n.posted_date.slice(0, 10) ? (
                  <>
                    Updated <time dateTime={n.updated_at}>{fmtDate(n.updated_at)}</time>
                  </>
                ) : (
                  <time dateTime={n.posted_date}>{fmtDate(n.posted_date)}</time>
                )}
              </span>
              {n.pages && !text ? (
                <span className="sp-meta-item">
                  <i className="fa-regular fa-file-lines" style={{ width: "0.75rem", height: "0.75rem" }}></i>
                  {n.pages} pages
                </span>
              ) : null}
            </div>

            {text ? (
              <div className="sp-actions-wrap">
                <TextReading pid={n.id} novel={n.title} writer={n.writer?.name || ""} site={s.site_name || "Kitab Nagri"} chapters={n.chapters} asOf={asOf} />
              </div>
            ) : n.read_online_url || n.download_url ? (
              <div className="sp-actions-wrap">
                {readId ? (
                  <ReadButton pid={n.id} driveId={readId} title={n.title} totalPages={n.pages || 0} cover={cover} dl={dl} preload={s.reader_preload !== false} label={n.words.read} />
                ) : n.read_online_url ? (
                  <a href={n.read_online_url} target="_blank" rel="nofollow noopener noreferrer" className="sp-btn sp-btn-read">
                    {readOut?.kind === "page" ? (
                      <>
                        <i className={readOut.icon} aria-hidden="true"></i> {n.words.read !== DEFAULT_WORDS.read ? n.words.read : readOut.label}
                      </>
                    ) : (
                      <>
                        <Ico name="read" /> {n.words.read}
                      </>
                    )}
                  </a>
                ) : null}
                {showDl ? (
                  dlId ? (
                    <DownloadButton pid={n.id} driveId={dlId} title={n.title} dl={dlId === readId ? dl : { apiKey: dl.apiKey, site: dl.site }} label={n.words.download} />
                  ) : (
                    <a href={n.download_url} target="_blank" rel="nofollow noopener noreferrer" className="sp-btn sp-btn-dl">
                      {dlOut?.kind === "page" ? (
                        <>
                          <i className={dlOut.icon} aria-hidden="true"></i> {n.words.download !== DEFAULT_WORDS.download ? n.words.download : dlOut.label}
                        </>
                      ) : (
                        <>
                          <Ico name="download" /> {n.words.download}
                        </>
                      )}
                    </a>
                  )
                ) : null}
              </div>
            ) : null}
            {!text && n.episodes.length ? <EpisodeList pid={n.id} title={n.title} cover={cover} episodes={n.episodes} dl={{ site: s.site_name }} downloads={s.download_enabled !== false} heading={n.words.list} /> : null}
          </div>
        </div>

        <AdZone page="novel" at="after:hero" />

        <div className="sp-table-wrap">
          <table className="sp-table">
            <tbody>
              <tr>
                <td>Novel Name</td>
                <td>{n.title}</td>
              </tr>
              {n.writer ? (
                <tr>
                  <td>Writer / Author</td>
                  <td>
                    <Link href={`/${n.writer.slug}/`} style={{ color: "var(--theme-secondary)", fontWeight: 600, textDecoration: "none" }}>
                      {n.writer.name}
                    </Link>
                  </td>
                </tr>
              ) : null}
              {n.categories.length ? (
                <tr>
                  <td>Category</td>
                  <td>
                    {n.categories.map((c, i) => (
                      <span key={c.slug}>
                        {i ? ", " : ""}
                        <Link href={`/${c.slug}/`} style={{ color: "var(--theme-secondary)", fontWeight: 600, textDecoration: "none" }}>
                          {c.name}
                        </Link>
                      </span>
                    ))}
                  </td>
                </tr>
              ) : null}
              {text ? (
                <>
                  <tr>
                    <td>Format</td>
                    <td>Online reading (episodes)</td>
                  </tr>
                  <tr>
                    <td>Episodes</td>
                    <td>{liveChapters.length || "Coming soon"}</td>
                  </tr>
                </>
              ) : null}
              {n.file_size && !text ? (
                <tr>
                  <td>File Size</td>
                  <td>{n.file_size}</td>
                </tr>
              ) : null}
              {n.file_type && !text ? (
                <tr>
                  <td>File Format</td>
                  <td>{n.file_type}</td>
                </tr>
              ) : null}
              {n.pages && !text ? (
                <tr>
                  <td>Pages</td>
                  <td>{n.pages}</td>
                </tr>
              ) : null}
              {n.series ? (
                <tr>
                  <td>Series</td>
                  <td>
                    {n.series.name}
                    {n.season_number ? (
                      <>
                        {" "}
                        — <strong>Season {n.season_number}</strong>
                      </>
                    ) : null}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <AdZone page="novel" at="after:table" />

        {n.related?.length ? (
          <section className="sp-related" aria-label="Related novels">
            <h2 className="sp-related-h">Related Novels</h2>
            <div className="sp-related-grid">
              {n.related.map((p) => (
                <BookCard key={p.id} post={p} small={false} coverClass="" sizes="(min-width: 768px) 200px, 25vw" />
              ))}
            </div>
          </section>
        ) : null}

        <AdZone page="novel" at="after:related" />

        {/* comments right after the related novels, so readers find them without scrolling the whole page */}
        {s.comments_enabled !== false ? <Comments postId={n.id} comments={comments} /> : null}

        <AdZone page="novel" at="after:comments" />

        {n.description ? <div className="sp-content kn-prose" dangerouslySetInnerHTML={{ __html: withImageText(normalizeHeadings(cleanDescription(n.description)), imgText) }} /> : null}

        <AdZone page="novel" at="after:description" />

        <div className="sp-share">
          <span className="sp-share-label">Share:</span>
          <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener" className="sp-share-btn sp-share-fb" title="Facebook">
            <i className="fa-brands fa-facebook-f"></i>
          </a>
          <a href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`${n.title} - ${url}`)}`} target="_blank" rel="noopener" className="sp-share-btn sp-share-wa" title="WhatsApp">
            <i className="fa-brands fa-whatsapp"></i>
          </a>
          <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noopener" className="sp-share-btn sp-share-li" title="LinkedIn">
            <i className="fa-brands fa-linkedin-in"></i>
          </a>
        </div>

        {n.writer ? (
          <div className="sp-author-card">
            {n.writer.profile_pic ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(n.writer.profile_pic)} alt={writerText?.alt || n.writer.name} title={writerText?.title || undefined} className="sp-author-avatar" />
            ) : (
              <div className="sp-author-avatar">{n.writer.name.charAt(0).toUpperCase()}</div>
            )}
            <div className="sp-author-details">
              <h2 className="sp-author-heading">
                <Link href={`/${n.writer.slug}/`} className="sp-author-name">
                  About {n.writer.name}
                </Link>
              </h2>
              <p className="sp-author-bio">{n.writer.short_bio || `Read all novels and books written by ${n.writer.name} online or download in PDF format on our platform.`}</p>
            </div>
          </div>
        ) : null}

        <AdZone page="novel" at="after:author" />

        {hasSeries || n.relatedWriter.length || n.relatedCategory.length ? (
          <section className="sp-internal" aria-label="Related novels">
            {hasSeries ? (
              <nav className="sp-series-bar" aria-label={`${n.series!.name} seasons`}>
                <span className="sp-series-bar-label">{n.series!.name}</span>
                <div className="sp-series-tabs" role="list">
                  {n.seasons.map((x) => {
                    const label = x.season_number ? `S${x.season_number}` : "Part";
                    const full = (x.season_number ? `Season ${x.season_number}: ` : "") + x.title;
                    return x.id === n.id ? (
                      <span key={x.id} className="sp-series-tab is-current" role="listitem" aria-current="page" title={full}>
                        {label}
                      </span>
                    ) : (
                      <Link key={x.id} className="sp-series-tab" role="listitem" href={`/${x.slug}/`} title={full}>
                        {label}
                      </Link>
                    );
                  })}
                </div>
              </nav>
            ) : null}
            {n.relatedWriter.length && n.writer ? (
              <div className="sp-rel-block">
                <div className="sp-rel-head">
                  <h2 className="sp-internal-heading">More by {n.writer.name}</h2>
                  <Link className="sp-rel-all" href={`/${n.writer.slug}/`}>
                    All →
                  </Link>
                </div>
                <div className="sp-rel-grid">
                  {n.relatedWriter.map((p) => (
                    <RelCard key={p.id} p={p} />
                  ))}
                </div>
              </div>
            ) : null}
            {n.relatedCategory.length && n.category ? (
              <div className="sp-rel-block">
                <div className="sp-rel-head">
                  <h2 className="sp-internal-heading">More in {n.category.name}</h2>
                  <Link className="sp-rel-all" href={`/${n.category.slug}/`}>
                    All →
                  </Link>
                </div>
                <div className="sp-rel-grid">
                  {n.relatedCategory.map((p) => (
                    <RelCard key={p.id} p={p} />
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        <AdZone page="novel" at="bottom" />
      </div>
    </>
  );
}
