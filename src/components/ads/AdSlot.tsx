"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { adLayout, adsAt, type AdConfig, type AdPage, type AdSize, type AdUnit } from "@/lib/ads";

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const DEFAULT_CFG: AdConfig = {
  enabled: false,
  autoAds: false,
  client: "",
  slot: "",
  archiveEvery: 12,
  showLabel: true,
  layout: "",
};

const AdContext = createContext<AdConfig>(DEFAULT_CFG);

const SCRIPT_ID = "adsbygoogle-js";

function loadAdSense(client: string) {
  if (!client || typeof document === "undefined") return;
  if (document.getElementById(SCRIPT_ID) || document.querySelector('script[src*="pagead/js/adsbygoogle.js"]')) return;
  const s = document.createElement("script");
  s.id = SCRIPT_ID;
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(s);
}

/** Provides site-wide AdSense settings and optionally loads Auto Ads after page load. */
export function AdProvider({ config, children }: { config: AdConfig; children: ReactNode }) {
  useEffect(() => {
    if (!config.enabled || !config.autoAds || !config.client) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      timer = setTimeout(() => loadAdSense(config.client), 900);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    return () => {
      window.removeEventListener("load", arm);
      if (timer) clearTimeout(timer);
    };
  }, [config.enabled, config.autoAds, config.client]);

  return <AdContext.Provider value={config}>{children}</AdContext.Provider>;
}

export function useAdsConfig(): AdConfig {
  return useContext(AdContext);
}

export function useAdsAt(page: AdPage, at: string): AdUnit[] {
  const config = useAdsConfig();
  const layout = useMemo(() => adLayout(config), [config]);
  return useMemo(() => adsAt(config, page, at, layout), [config, page, at, layout]);
}

const FORMAT: Record<AdSize, string> = {
  banner: "horizontal",
  box: "rectangle",
  auto: "auto",
  multiplex: "autorelaxed",
};

function Ad({ unit, className }: { unit: AdUnit; className?: string }) {
  const client = unit?.client ?? "";
  const slot = unit?.slot ?? "";
  const box = useRef<HTMLDivElement>(null);
  const ins = useRef<HTMLModElement>(null);
  const [near, setNear] = useState(false);
  const [unfilled, setUnfilled] = useState(false);

  // Load only after initial page load completes AND slot is within ~600px of viewport.
  useEffect(() => {
    if (!slot || near) return;
    const el = box.current;
    if (!el) return;
    let io: IntersectionObserver | null = null;
    const watch = () => {
      if (typeof IntersectionObserver === "undefined") {
        setNear(true);
        return;
      }
      io = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting && el.offsetWidth > 0) {
            setNear(true);
            io?.disconnect();
          }
        },
        { rootMargin: "600px 0px" },
      );
      io.observe(el);
    };
    if (document.readyState === "complete") watch();
    else window.addEventListener("load", watch, { once: true });
    return () => {
      io?.disconnect();
      window.removeEventListener("load", watch);
    };
  }, [slot, near]);

  // Push once to adsbygoogle and collapse smoothly if AdSense returns unfilled.
  useEffect(() => {
    const el = ins.current;
    if (!near || !slot || !el) return;
    loadAdSense(client);
    if (!el.getAttribute("data-adsbygoogle-status")) {
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Never allow an ad blocker or slot error to disrupt reading.
      }
    }
    const mo = new MutationObserver(() => {
      if (el.getAttribute("data-ad-status") === "unfilled") setUnfilled(true);
    });
    mo.observe(el, { attributes: true, attributeFilter: ["data-ad-status"] });
    return () => mo.disconnect();
  }, [near, client, slot]);

  if (!unit || unfilled) return null;
  const isLocal = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

  return (
    <div ref={box} className={`kn-ad kn-ad--${unit.size}${className ? ` ${className}` : ""}`}>
      {unit.showLabel ? <p className="kn-ad-label">Advertisement</p> : null}
      {near ? (
        <ins
          ref={ins}
          className="adsbygoogle"
          style={{ display: "block" }}
          data-ad-client={unit.client}
          data-ad-slot={unit.slot}
          data-ad-format={FORMAT[unit.size]}
          data-full-width-responsive="true"
          {...(isLocal ? { "data-adtest": "on" } : {})}
        />
      ) : null}
    </div>
  );
}

/** Renders all admin-configured ads assigned to a specific page gap. Returns null when empty. */
export function AdZone({ page, at, className, wrap }: { page: AdPage; at: string; className?: string; wrap?: string }) {
  const pathname = usePathname() || "/";
  const units = useAdsAt(page, at);
  if (!units.length) return null;
  const ads = units.map((u) => <Ad key={`${pathname}-${u.id}`} unit={u} className={className} />);
  return wrap ? <div className={wrap}>{ads}</div> : <>{ads}</>;
}

/** Renders a pre-resolved ad unit (used for repeating in-feed placements). */
export function AdUnitView({ unit, className, suffix = "" }: { unit: AdUnit; className?: string; suffix?: string | number }) {
  const pathname = usePathname() || "/";
  return <Ad key={`${pathname}-${unit.id}-${suffix}`} unit={unit} className={className} />;
}

/** Community pages wrapper: skips writer/editor forms automatically. */
export function CommunityAdZone({ at, wrap }: { at: "top" | "bottom"; wrap?: string }) {
  const pathname = usePathname() || "";
  if (/\/write\/?$/i.test(pathname)) return null;
  return <AdZone page="community" at={at} wrap={wrap} />;
}
