import "@/styles/tailwind.css";
import "@/styles/style.css";
import "@/styles/mobile_nav.css";
import "@/styles/critical.css";
import type { ReactNode } from "react";
import { getSettings, logoWidth, siteUrl } from "@/lib/settings";
import { hexToRgb, mediaUrl } from "@/lib/utils";
import ThirdParty from "./ThirdParty";
import { parseHeadSnippets } from "./HeadSnippet";
import InstantNav from "./InstantNav";
import WhatsAppFab from "./site/WhatsAppFab";
import JsonLd from "./JsonLd";
import { orgSchema, websiteSchema } from "@/lib/seo";
import { toAdConfig } from "@/lib/ads";
import { AdProvider } from "./ads/AdSlot";

function extractMetaToken(raw: string): string {
  const t = raw.trim();
  const m = t.match(/<meta\b[^>]*\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  return (m ? m[1] ?? m[2] ?? m[3] ?? "" : t).trim();
}

export default async function HtmlShell({ bodyClass, children }: { bodyClass: string; children: ReactNode }) {
  const s = await getSettings();
  const adConfig = toAdConfig(s);
  const vars = `:root{--theme-primary:${s.theme_primary};--theme-primary-rgb:${hexToRgb(s.theme_primary)};--theme-secondary:${s.theme_secondary};--theme-secondary-rgb:${hexToRgb(s.theme_secondary)};--theme-hover:${s.theme_hover};--font-sans:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;--logo-w-m:${logoWidth(s.logo_width_mobile)};--logo-w-d:${logoWidth(s.logo_width_desktop)}}`;
  const { nodes: headNodes, metaNames } = parseHeadSnippets([s.search_console, s.custom_head_code]);
  const verify: { name: string; content: string }[] = [];
  const codes: [string, string | undefined][] = [
    ["google-site-verification", s.google_verification],
    ["msvalidate.01", s.bing_verification],
    ["yandex-verification", s.yandex_verification],
    ["p:domain_verify", s.pinterest_verification],
    ["facebook-domain-verification", s.facebook_domain_verification],
    ["google-adsense-account", adConfig.enabled && adConfig.client ? adConfig.client : undefined],
  ];
  for (const [name, raw] of codes) {
    if (!raw || metaNames.has(name)) continue;
    const token = extractMetaToken(raw);
    if (token) verify.push({ name, content: token });
  }
  const third = [s.google_analytics, s.larapush_code, s.custom_footer_code].filter((x): x is string => !!x && !!x.trim());
  const ann = s.announcement_enabled && s.announcement_text ? s.announcement_text : "";
  const base = siteUrl();
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: vars }} />
        <meta name="theme-color" content={s.theme_primary} />
        {/* phones must not turn numbers / emails / addresses in episode text into tappable links */}
        <meta name="format-detection" content="telephone=no, email=no, address=no, date=no" />
        {verify.map((v) => (
          <meta key={v.name} name={v.name} content={v.content} />
        ))}
        {headNodes}
        <JsonLd data={websiteSchema(s, base)} />
        <JsonLd data={orgSchema(s, base)} />
        {/* favicon on every page (site, shop, community, account) */}
        <link rel="icon" href={s.site_favicon ? mediaUrl(s.site_favicon) : "/favicon.ico"} />
        {s.site_favicon ? <link rel="apple-touch-icon" href={mediaUrl(s.site_favicon)} /> : null}
        {s.custom_css ? <style dangerouslySetInnerHTML={{ __html: s.custom_css.replace(/<\/style/gi, "") }} /> : null}
      </head>
      <body className={bodyClass} suppressHydrationWarning>
        {ann ? (
          <div className="kn-announce" style={{ background: s.announcement_bg || "#0f172a", color: s.announcement_color || "#fff" }}>
            {s.announcement_link ? (
              <a href={s.announcement_link} style={{ color: "inherit" }}>
                {ann} <span aria-hidden="true">→</span>
              </a>
            ) : (
              ann
            )}
          </div>
        ) : null}
        <AdProvider config={adConfig}>
          {children}
        </AdProvider>
        <InstantNav />
        <WhatsAppFab url={s.whatsapp_channel_url || ""} />
        {third.length ? <ThirdParty snippets={third} /> : null}
      </body>
    </html>
  );
}
