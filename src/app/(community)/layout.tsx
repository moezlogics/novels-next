import "@/styles/icons-community.css";
import "@/styles/community.css";
import type { ReactNode } from "react";
import HtmlShell from "@/components/HtmlShell";
import Header from "@/components/site/Header";
import Footer from "@/components/site/Footer";
import MobileNav from "@/components/site/MobileNav";
import { getCarouselCategories } from "@/lib/data";
import { getSettings } from "@/lib/settings";
import { CommunityAdZone } from "@/components/ads/AdSlot";

export default async function CommunityLayout({ children }: { children: ReactNode }) {
  const s = await getSettings();
  return (
    <HtmlShell bodyClass="bg-white font-sans text-slate-800 antialiased has-mobile-nav comm-app-page">
      <Header />
      <main id="app-container">
        {!s.community_coming_soon ? <CommunityAdZone at="top" wrap="global-container pt-4" /> : null}
        {children}
        {!s.community_coming_soon ? <CommunityAdZone at="bottom" wrap="global-container pb-6" /> : null}
      </main>
      <Footer />
      <MobileNav community={!s.community_coming_soon} shop={!s.shop_coming_soon} cats={(await getCarouselCategories()).map((c) => ({ name: c.name, slug: c.slug, image: c.image }))} />
    </HtmlShell>
  );
}
