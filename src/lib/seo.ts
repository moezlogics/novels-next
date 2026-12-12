import type { Metadata } from "next";
import type { Settings } from "./types";
import { mediaUrl, stripTags } from "./utils";

/** Absolute image URL for Open Graph (WhatsApp / Facebook need full URLs). */
export function ogImage(path: string | null | undefined, base: string): string {
  const u = mediaUrl(path);
  if (!u || u.startsWith("data:")) return "";
  return /^https?:/i.test(u) ? u : base + u;
}

export interface MetaInput {
  title: string;
  description: string;
  path: string; // canonical path, e.g. "/about/"
  image?: string;
  imageAlt?: string;
  type?: "website" | "article" | "product";
  robots?: string;
  author?: string;
  published?: string;
  modified?: string;
}

const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF]/g;
export function cleanText(t: string) {
  return String(t || "").replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
}
/** Google shows about 155–160 characters: cut on a word, never mid-word. */
export function metaDescription(t: string, max = 158) {
  const s = cleanText(t);
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 25)).replace(/[\s,.;:–—-]+$/, "") + "…";
}

/** Same tags the PHP header.php printed (canonical, OG, Twitter, article dates). */
export function buildMeta(s: Settings, base: string, raw: MetaInput): Metadata {
  const m = { ...raw, title: cleanText(raw.title), description: metaDescription(raw.description) };
  const url = base + m.path;
  const img = m.image || ogImage(s.homepage_featured_image || s.site_logo, base);
  const robots = m.robots || "index, follow";
  const other: Record<string, string> = { publisher: s.site_name };
  if (m.published) other["publish-date"] = m.published;
  if (m.modified) other["modified-date"] = m.modified;
  return {
    metadataBase: new URL(base),
    title: { absolute: m.title },
    description: m.description,
    robots,
    authors: m.author ? [{ name: m.author }] : undefined,
    alternates: { canonical: url },
    openGraph:
      m.type === "article"
        ? {
            siteName: s.site_name,
            title: m.title,
            description: m.description,
            url,
            type: "article",
            locale: "en_US",
            publishedTime: m.published,
            modifiedTime: m.modified,
            authors: m.author ? [m.author] : undefined,
            images: img ? [{ url: img, alt: m.imageAlt || m.title }] : undefined,
          }
        : {
            siteName: s.site_name,
            title: m.title,
            description: m.description,
            url,
            type: "website",
            locale: "en_US",
            images: img ? [{ url: img, alt: m.imageAlt || m.title }] : undefined,
          },
    twitter: {
      card: "summary_large_image",
      site: s.twitter_handle || undefined,
      title: m.title,
      description: m.description,
      images: img ? [{ url: img, alt: m.imageAlt || m.title }] : undefined,
    },
    other,
  };
}

export function websiteSchema(s: Settings, base: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${base}/#website`,
    name: s.site_name,
    url: `${base}/`,
    description: s.homepage_description || s.seo_description || "",
    inLanguage: "en",
    publisher: { "@id": `${base}/#organization` },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${base}/search/?search={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

export function orgSchema(s: Settings, base: string) {
  const sameAs = [s.whatsapp_channel_url, s.facebook_url, s.instagram_url, s.tiktok_url, s.youtube_url, s.twitter_url, s.pinterest_url, s.telegram_url].filter(Boolean);
  const logo = ogImage(s.site_logo, base);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${base}/#organization`,
    name: s.site_name,
    url: `${base}/`,
    ...(s.homepage_description || s.seo_description ? { description: s.homepage_description || s.seo_description } : {}),
    ...(logo ? { logo: { "@type": "ImageObject", url: logo, caption: s.site_name } } : {}),
    ...(ogImage(s.homepage_featured_image, base) ? { image: ogImage(s.homepage_featured_image, base) } : {}),
    sameAs,
    knowsAbout: ["Urdu novels", "Urdu literature", "Online reading", "PDF books"],
    ...(s.contact_email ? { contactPoint: { "@type": "ContactPoint", email: s.contact_email, contactType: "customer support", availableLanguage: ["English", "Urdu"] } } : {}),
  };
}

export function breadcrumb(base: string, items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...items].map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: base + it.path,
    })),
  };
}

/** One id per writer, shared by the writer page and every novel's "author". */
export const personId = (base: string, slug: string) => `${base}/${slug}/#person`;

type ImgText = { alt: string; title: string; caption: string; description: string } | null | undefined;
type WriterFactsLite = {
  alternateName?: string[];
  gender?: string;
  birthDate?: string;
  birthPlace?: string;
  nationality?: string;
  homeLocation?: string;
  alumniOf?: string[];
  award?: string[];
  knowsLanguage?: string[];
  jobTitle?: string;
  sameAs?: string[];
};
type NovelFactsLite = { alternateName?: string[]; characters?: string[]; setting?: string[]; keywords?: string[]; audience?: string };
const nonEmpty = (a?: string[]) => (a && a.length ? a : undefined);

function imageObject(base: string, path: string, name: string, t: ImgText) {
  const u = ogImage(path, base);
  if (!u) return undefined;
  return { "@type": "ImageObject", url: u, contentUrl: u, name: t?.title || name, ...(t?.caption || t?.alt ? { caption: t.caption || t.alt } : {}), ...(t?.description ? { description: t.description } : {}) };
}

/**
 * Novel page: the Book (in Urdu, free to read and download), its writer, genres, series,
 * real read/download counts and the facts read from its description (characters, setting…).
 */
export function bookSchema(
  base: string,
  n: {
    title: string;
    slug: string;
    description: string;
    image: string;
    posted_date: string;
    updated_at?: string;
    writer?: { name: string; slug: string } | null;
    file_type: string;
    pages: number | null;
    categories?: { name: string; slug: string }[];
    series?: { name: string; slug: string } | null;
    season_number?: number | null;
    stats?: { views: number; reads: number; downloads: number };
    facts?: NovelFactsLite;
    episodes?: { title: string }[];
  },
  cover?: ImgText,
) {
  const url = `${base}/${n.slug}/`;
  const f = n.facts || {};
  const stats = n.stats;
  const genres = (n.categories || []).map((c) => c.name);
  const interaction = stats
    ? [
        ...(stats.reads ? [{ "@type": "InteractionCounter", interactionType: "https://schema.org/ReadAction", userInteractionCount: stats.reads }] : []),
        ...(stats.downloads ? [{ "@type": "InteractionCounter", interactionType: "https://schema.org/DownloadAction", userInteractionCount: stats.downloads }] : []),
      ]
    : [];
  return {
    "@context": "https://schema.org",
    "@type": "Book",
    "@id": `${url}#book`,
    name: n.title,
    ...(nonEmpty(f.alternateName) ? { alternateName: f.alternateName } : {}),
    url,
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    ...(n.image ? { image: imageObject(base, n.image, n.title, cover) } : {}),
    description: stripTags(n.description).replace(/\s+/g, " ").trim().slice(0, 500),
    inLanguage: "ur",
    bookFormat: "https://schema.org/EBook",
    encodingFormat: /pdf/i.test(n.file_type || "PDF") ? "application/pdf" : undefined,
    ...(n.pages ? { numberOfPages: n.pages } : {}),
    ...(genres.length ? { genre: genres } : {}),
    ...(nonEmpty(f.keywords) || genres.length ? { keywords: [...(f.keywords || []), ...genres].slice(0, 15).join(", ") } : {}),
    ...(nonEmpty(f.characters) ? { character: f.characters!.map((c) => ({ "@type": "Person", name: c })) } : {}),
    ...(nonEmpty(f.setting) ? { contentLocation: f.setting!.map((pl) => ({ "@type": "Place", name: pl })) } : {}),
    ...(f.audience ? { audience: { "@type": "Audience", audienceType: f.audience } } : {}),
    datePublished: n.posted_date,
    ...(n.updated_at ? { dateModified: n.updated_at } : {}),
    ...(n.writer?.slug ? { author: { "@type": "Person", "@id": personId(base, n.writer.slug), name: n.writer.name, url: `${base}/${n.writer.slug}/` } } : {}),
    publisher: { "@id": `${base}/#organization` },
    ...(n.series ? { isPartOf: { "@type": "BookSeries", name: n.series.name }, ...(n.season_number ? { position: n.season_number } : {}) } : {}),
    ...(n.episodes && n.episodes.length > 1 ? { hasPart: n.episodes.slice(0, 50).map((e, i) => ({ "@type": "Chapter", name: e.title, position: i + 1 })) } : {}),
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: 0, priceCurrency: "PKR", availability: "https://schema.org/InStock", url },
    ...(interaction.length ? { interactionStatistic: interaction } : {}),
    potentialAction: { "@type": "ReadAction", target: { "@type": "EntryPoint", urlTemplate: url } },
  };
}

/**
 * Writer page: ProfilePage whose main entity is the writer (Person), with facts read from the
 * bio, social profiles, the real number of novels, and the writer's books.
 */
export function writerSchemas(
  base: string,
  s: Settings,
  w: { name: string; slug: string; bio: string; short_bio: string; profile_pic: string; facts?: WriterFactsLite; socials?: Record<string, string | undefined> },
  extra: { novels: { title: string; slug: string; image: string }[]; total: number; genres: string[]; created?: string; modified?: string; imageText?: ImgText },
) {
  const url = `${base}/${w.slug}/`;
  const f = w.facts || {};
  const desc = (stripTags(w.short_bio) || stripTags(w.bio)).replace(/\s+/g, " ").trim().slice(0, 300);
  const person = {
    "@type": "Person",
    "@id": personId(base, w.slug),
    name: w.name,
    ...(nonEmpty(f.alternateName) ? { alternateName: f.alternateName } : {}),
    url,
    ...(desc ? { description: desc } : {}),
    ...(w.profile_pic && !/default/i.test(w.profile_pic) ? { image: imageObject(base, w.profile_pic, w.name, extra.imageText) } : {}),
    jobTitle: f.jobTitle || "Urdu Novelist",
    knowsLanguage: nonEmpty(f.knowsLanguage) || ["Urdu"],
    ...(extra.genres.length ? { knowsAbout: extra.genres.slice(0, 10) } : {}),
    ...(f.gender ? { gender: `https://schema.org/${f.gender}` } : {}),
    ...(f.birthDate ? { birthDate: f.birthDate } : {}),
    ...(f.birthPlace ? { birthPlace: { "@type": "Place", name: f.birthPlace } } : {}),
    ...(f.nationality ? { nationality: { "@type": "Country", name: f.nationality } } : {}),
    ...(f.homeLocation ? { homeLocation: { "@type": "Place", name: f.homeLocation } } : {}),
    ...(nonEmpty(f.alumniOf) ? { alumniOf: f.alumniOf!.map((x) => ({ "@type": "EducationalOrganization", name: x })) } : {}),
    ...(nonEmpty(f.award) ? { award: f.award } : {}),
    ...(() => {
      // the writer's own accounts (admin) + profiles found in the bio
      const same = [...new Set([...Object.values(w.socials || {}).filter((x): x is string => !!x), ...(f.sameAs || [])])];
      return same.length ? { sameAs: same } : {};
    })(),
    ...(extra.total ? { agentInteractionStatistic: { "@type": "InteractionCounter", interactionType: "https://schema.org/WriteAction", userInteractionCount: extra.total } } : {}),
    mainEntityOfPage: { "@id": `${url}#profilepage` },
  };
  return [
    {
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      "@id": `${url}#profilepage`,
      url,
      name: `${w.name} — Novels`,
      ...(desc ? { description: desc } : {}),
      inLanguage: "en",
      isPartOf: { "@id": `${base}/#website` },
      ...(extra.created ? { dateCreated: extra.created } : {}),
      ...(extra.modified ? { dateModified: extra.modified } : {}),
      mainEntity: person,
    },
    ...(extra.novels.length
      ? [
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `Novels by ${w.name}`,
            numberOfItems: extra.total,
            itemListElement: extra.novels.map((b, i) => ({
              "@type": "ListItem",
              position: i + 1,
              url: `${base}/${b.slug}/`,
              name: b.title,
            })),
          },
        ]
      : []),
    breadcrumb(base, [{ name: w.name, path: `/${w.slug}/` }]),
  ];
}

/** Category page: a collection page whose main entity is the list of its novels. */
export function categorySchemas(base: string, s: Settings, c: { name: string; heading: string; slug: string; description: string; image: string }, extra: { novels: { title: string; slug: string }[]; total: number; imageText?: ImgText }) {
  const url = `${base}/${c.slug}/`;
  const title = c.heading || (/novels?$/i.test(c.name.trim()) ? c.name : `${c.name} Novels`);
  const desc = stripTags(c.description).replace(/\s+/g, " ").trim().slice(0, 300) || `${title}: Urdu novels to read online and download as PDF.`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      "@id": `${url}#collectionpage`,
      url,
      name: title,
      description: desc,
      inLanguage: "en",
      isPartOf: { "@id": `${base}/#website` },
      about: { "@type": "Thing", name: c.name },
      ...(c.image ? { primaryImageOfPage: imageObject(base, c.image, c.name, extra.imageText) } : {}),
      mainEntity: {
        "@type": "ItemList",
        name: title,
        numberOfItems: extra.total,
        itemListElement: extra.novels.map((b, i) => ({ "@type": "ListItem", position: i + 1, url: `${base}/${b.slug}/`, name: b.title })),
      },
    },
    breadcrumb(base, [{ name: c.name, path: `/${c.slug}/` }]),
  ];
}
