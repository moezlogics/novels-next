"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import type { Banner, PostCard } from "@/lib/types";
import { mediaUrl } from "@/lib/utils";
import BookCard from "./BookCard";
import { AdUnitView, useAdsAt, useAdsConfig } from "../ads/AdSlot";

function BannerSet({ list, kind }: { list: Banner[]; kind: "m" | "d" }) {
  const track = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const hold = useRef(0);
  useEffect(() => {
    if (list.length < 2) return;
    const t = setInterval(() => {
      const el = track.current;
      if (!el || document.hidden || Date.now() < hold.current || !root.current?.offsetParent) return;
      setIdx((i) => {
        const n = (i + 1) % list.length;
        el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
        return n;
      });
    }, 4500);
    return () => clearInterval(t);
  }, [list.length]);
  return (
    <div ref={root} className={`kn-banner kn-banner--${kind}`}>
      <div
        ref={track}
        className="kn-banner-track"
        onScroll={(e) => {
          const el = e.currentTarget;
          const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
          if (i !== idx && i >= 0 && i < list.length) setIdx(i);
        }}
        onPointerDown={() => (hold.current = Date.now() + 7000)}
        onTouchStart={() => (hold.current = Date.now() + 7000)}
      >
        {list.map((b, i) => {
          // eslint-disable-next-line @next/next/no-img-element
          const img = <img src={mediaUrl(b.img)} alt={`Banner ${i + 1}`} width={b.w || undefined} height={b.h || undefined} loading="lazy" decoding="async" />;
          return (
            <div className="kn-banner-slide" key={i}>
              {b.link ? <a href={b.link}>{img}</a> : img}
            </div>
          );
        })}
      </div>
      {list.length > 1 ? (
        <div className="kn-banner-dots" aria-hidden="true">
          {list.map((_, i) => (
            <span key={i} className={`kn-bdot${i === idx ? " on" : ""}`}></span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Banners({ mobile, desktop }: { mobile: Banner[]; desktop: Banner[] }) {
  if (!mobile.length && !desktop.length) return null;
  return (
    <>
      {mobile.length ? <BannerSet list={mobile} kind="m" /> : null}
      {desktop.length ? <BannerSet list={desktop} kind="d" /> : null}
    </>
  );
}

const HOME_PER_PAGE = 24;

export function HomeRecentLoadMore({ initialIds, total }: { initialIds: number[]; total: number }) {
  const [items, setItems] = useState<PostCard[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(() => Math.ceil(total / HOME_PER_PAGE));
  const [exhausted, setExhausted] = useState(() => total <= initialIds.length);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const lockRef = useRef(false);
  const feedUnits = useAdsAt("home", "feed");
  const every = useAdsConfig().archiveEvery || 12;

  const load = async () => {
    if (lockRef.current || exhausted || page >= totalPages) return;
    lockRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const nextPage = page + 1;
      const r = await fetch(`/api/archive/?page=${nextPage}&limit=${HOME_PER_PAGE}`);
      if (!r.ok) throw new Error();
      const d: { totalPages?: number; items?: PostCard[] } = await r.json();
      const nextTotalPages = typeof d.totalPages === "number" ? d.totalPages : totalPages;
      const batch = d.items || [];
      setTotalPages(nextTotalPages);
      setItems((prev) => {
        const seen = new Set(initialIds);
        for (const x of prev) seen.add(x.id);
        const fresh = batch.filter((x) => !seen.has(x.id));
        return fresh.length ? [...prev, ...fresh] : prev;
      });
      setPage(nextPage);
      if (!batch.length || nextPage >= nextTotalPages) setExhausted(true);
    } catch {
      setFailed(true);
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      {items.map((p, i) => {
        const pos = initialIds.length + i + 1;
        return (
          <Fragment key={p.id}>
            <BookCard post={p} />
            {feedUnits.length && pos % every === 0 && i < items.length - 1 ? (
              <AdUnitView unit={feedUnits[Math.floor((pos - 1) / every) % feedUnits.length]!} className="kn-ad--feed" suffix={`hl-${i}`} />
            ) : null}
          </Fragment>
        );
      })}
      {!exhausted && page < totalPages ? (
        <div className="col-span-full kn-load-more-wrap">
          <button type="button" className="kn-load-more-btn" onClick={load} disabled={busy}>
            {busy ? (
              <>
                <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Loading…
              </>
            ) : failed ? (
              "Could not load — Tap to try again"
            ) : (
              <>
                Load More <i className="fa-solid fa-chevron-down" aria-hidden="true"></i>
              </>
            )}
          </button>
        </div>
      ) : null}
    </>
  );
}


