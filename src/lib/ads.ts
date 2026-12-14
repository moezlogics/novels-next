import type { Settings } from "./types";

/*
 * Google AdSense — visual placement architecture modeled for Kitab Nagri.
 * Publisher ID, default ad unit, Auto Ads, in-feed spacing, and every per-page
 * placement are configurable in Admin (/newlogin/ads/) and stored in Mongo settings.
 */

export type AdPage = "home" | "novel" | "archive" | "shop" | "community" | "other";
export type AdSize = "auto" | "banner" | "box" | "multiplex";

export interface AdItem {
  id: string;
  page: AdPage;
  at: string;
  slot?: string;
  size?: AdSize;
}

export interface AdConfig {
  enabled: boolean;
  autoAds: boolean;
  client: string;
  slot: string;
  archiveEvery: number;
  showLabel: boolean;
  layout: string;
}

export interface AdUnit {
  id: string;
  client: string;
  slot: string;
  size: AdSize;
  showLabel: boolean;
}

export type LayoutPart =
  | { type: "section"; key: string; label: string; hint?: string; tall?: boolean }
  | { type: "zone"; at: string; label: string; feed?: boolean };

export interface PageLayout {
  key: AdPage;
  label: string;
  main: LayoutPart[];
}

const sec = (key: string, label: string, extra: { hint?: string; tall?: boolean } = {}): LayoutPart => ({
  type: "section",
  key,
  label,
  ...extra,
});
const gap = (at: string, label: string, feed = false): LayoutPart => ({
  type: "zone",
  at,
  label,
  ...(feed ? { feed } : {}),
});

/** Every public page in Kitab Nagri mapped with its real ordered sections & ad gaps. */
export const AD_PAGES: PageLayout[] = [
  {
    key: "home",
    label: "Homepage",
    main: [
      sec("cats", "Categories carousel"),
      gap("after:cats", "Below categories carousel"),
      sec("recent", "Recent Uploads (24 novels + Load More)", { tall: true }),
      gap("feed", "Inside Recent Uploads (every N loaded novels)", true),
      gap("after:recent", "After Recent Uploads (above banners)"),
      sec("banners", "Admin promo banners"),
      sec("famous", "Famous Novels"),
      gap("after:famous", "After Famous Novels"),
      sec("trending", "Most Read"),
      gap("after:trending", "After Most Read"),
      sec("writers", "Writers carousel"),
      gap("after:writers", "After Writers carousel"),
      sec("content", "Homepage SEO content"),
      gap("bottom", "Above footer"),
    ],
  },
  {
    key: "novel",
    label: "Novel Page",
    main: [
      sec("hero", "Cover, Title & Read / Download buttons", { tall: true }),
      gap("after:hero", "Below hero & buttons"),
      sec("table", "Novel info table (writer, category, pages…)"),
      gap("after:table", "After info table"),
      sec("related", "Related Novels grid"),
      gap("after:related", "After Related Novels"),
      sec("comments", "Comments section"),
      gap("after:comments", "After Comments"),
      sec("description", "Novel description & images", { tall: true }),
      gap("after:description", "After Description"),
      sec("author", "Share buttons & Author card"),
      gap("after:author", "After Author card"),
      sec("more", "Seasons, More by Writer & Category"),
      gap("bottom", "Above footer"),
    ],
  },
  {
    key: "archive",
    label: "Categories, Writers & Search",
    main: [
      sec("header", "Carousel & Archive heading"),
      gap("top", "Above novels grid"),
      sec("grid", "Novels grid", { tall: true, hint: "Categories, writers & search results" }),
      gap("feed", "Inside novels grid (every N novels)", true),
      gap("bottom", "Below novels grid"),
      sec("text", "Category / Writer bio text"),
      gap("end", "Above footer"),
    ],
  },
  {
    key: "shop",
    label: "Bookstore",
    main: [
      gap("top", "Under Bookstore header & search"),
      sec("products", "Bookstore products / Seller store / Book details", { tall: true }),
      gap("bottom", "Above Bookstore footer CTA"),
    ],
  },
  {
    key: "community",
    label: "Community",
    main: [
      gap("top", "Under Community header"),
      sec("feed", "Readers' feed, stories & profiles", { tall: true }),
      gap("bottom", "Above Community footer"),
    ],
  },
  {
    key: "other",
    label: "Other Pages",
    main: [
      gap("top", "Under page header"),
      sec("content", "Page content", { tall: true, hint: "About, Contact, Publish Your Novel, Saved & Custom pages" }),
      gap("bottom", "Above footer"),
    ],
  },
];

/** Balanced, policy-safe default layout used until the admin saves a custom layout. */
export const DEFAULT_AD_LAYOUT: AdItem[] = [
  { id: "home-recent", page: "home", at: "after:recent", size: "auto" },
  { id: "home-writers", page: "home", at: "after:writers", size: "banner" },
  { id: "novel-table", page: "novel", at: "after:table", size: "auto" },
  { id: "novel-desc", page: "novel", at: "after:description", size: "auto" },
  { id: "novel-bottom", page: "novel", at: "bottom", size: "banner" },
  { id: "arch-top", page: "archive", at: "top", size: "banner" },
  { id: "arch-feed", page: "archive", at: "feed", size: "auto" },
  { id: "arch-bottom", page: "archive", at: "bottom", size: "auto" },
  { id: "shop-bottom", page: "shop", at: "bottom", size: "banner" },
  { id: "comm-bottom", page: "community", at: "bottom", size: "banner" },
  { id: "other-bottom", page: "other", at: "bottom", size: "banner" },
];

/** Canonical ads.txt line for Google AdSense publisher ID. */
export function adsTxtLine(client: string): string {
  const pub = client.trim().replace(/^ca-/i, "");
  return pub ? `google.com, ${pub}, DIRECT, f08c47fec0942fa0` : "";
}

/** Extract publisher ID (`ca-pub-...`) and ad slot from pasted AdSense HTML snippet. */
export function parseAdCode(code: string): { client?: string; slot?: string } {
  const client = /ca-pub-\d{10,20}/.exec(code)?.[0];
  const slot = /data-ad-slot\s*=\s*["']?(\d{5,20})/.exec(code)?.[1];
  return { client, slot };
}

/** Extract public-safe AdSense config from Settings for client & server components. */
export function toAdConfig(s: Partial<Settings>): AdConfig {
  const rawEvery = Number(s.ads_archive_every);
  return {
    enabled: s.ads_enabled !== false,
    autoAds: !!s.ads_auto_ads,
    client: String(s.ads_client || "").trim(),
    slot: String(s.ads_slot || "").replace(/\D/g, ""),
    archiveEvery: Number.isFinite(rawEvery) ? Math.min(24, Math.max(3, rawEvery)) : 12,
    showLabel: s.ads_show_label !== false,
    layout: typeof s.ads_layout === "string" ? s.ads_layout : "",
  };
}

/** Resolve active layout items from JSON string or fall back to DEFAULT_AD_LAYOUT. */
export function adLayout(c: Pick<AdConfig, "layout">): AdItem[] {
  if (c.layout && c.layout.trim()) {
    try {
      const parsed = JSON.parse(c.layout) as AdItem[];
      if (Array.isArray(parsed)) return parsed.filter((a) => a && a.id && a.page && a.at);
    } catch {
      // Ignore invalid JSON and fall back to recommended defaults
    }
  }
  return DEFAULT_AD_LAYOUT;
}

/** Return the active ad units for one gap of one page (empty when ads are off or incomplete). */
export function adsAt(c: AdConfig, page: AdPage, at: string, layout = adLayout(c)): AdUnit[] {
  if (!c.enabled || !c.client) return [];
  return layout
    .filter((a) => a.page === page && a.at === at)
    .map((a) => ({
      id: a.id,
      client: c.client,
      slot: (a.slot || "").replace(/\D/g, "") || c.slot,
      size: a.size ?? "auto",
      showLabel: c.showLabel,
    }))
    .filter((u) => !!u.slot);
}
