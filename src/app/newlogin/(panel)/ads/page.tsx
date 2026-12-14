import { requireAdmin } from "@/lib/admin";
import { readSettingsUncached } from "@/lib/settings";
import { toAdConfig } from "@/lib/ads";
import { Flash } from "@/components/admin/Fields";
import AdsManager from "@/components/admin/AdsManager";

export const metadata = { title: "AdSense & Ads" };

export default async function AdminAdsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin(true);
  const [s, sp] = await Promise.all([readSettingsUncached(), searchParams]);
  const cfg = toAdConfig(s);

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <AdsManager
        initial={{
          enabled: cfg.enabled,
          autoAds: cfg.autoAds,
          showLabel: cfg.showLabel,
          client: cfg.client,
          slot: cfg.slot,
          archiveEvery: cfg.archiveEvery,
          layout: cfg.layout,
          txtExtra: s.ads_txt_extra || "",
        }}
      />
    </>
  );
}
