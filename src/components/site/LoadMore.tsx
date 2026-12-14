"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import type { PostCard } from "@/lib/types";
import BookCard from "./BookCard";
import { AdUnitView, useAdsAt, useAdsConfig } from "../ads/AdSlot";

/**
 * Infinite scroll: the next page of novels is added to the same grid when the reader
 * gets near the end. No button and no page numbers on screen. (Search engines still
 * reach every page through the plain page links that stay in the HTML.)
 */
export default function LoadMore({ query, totalPages, start = 1, initialCount = 12 }: { query: string; totalPages: number; start?: number; initialCount?: number }) {
  const [page, setPage] = useState(start);
  const [items, setItems] = useState<PostCard[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const done = page >= totalPages;
  const feedUnits = useAdsAt("archive", "feed");
  const every = useAdsConfig().archiveEvery || 12;

  const load = async () => {
    if (busy || done) return;
    setBusy(true);
    setFailed(false);
    try {
      const r = await fetch(`/api/archive/?${query}&page=${page + 1}`);
      if (!r.ok) throw new Error();
      const d: { items: PostCard[] } = await r.json();
      setItems((x) => [...x, ...(d.items || [])]);
      setPage((p) => p + 1);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };

  useEffect(() => {
    if (done || failed || !sentinel.current) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && load(), { rootMargin: "700px" });
    io.observe(sentinel.current);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, done, busy, failed]);

  return (
    <>
      {items.map((p, i) => {
        const pos = initialCount + i + 1;
        return (
          <Fragment key={p.id}>
            <BookCard post={p} coverClass="mb-4" small={false} />
            {feedUnits.length && pos % every === 0 && i < items.length - 1 ? (
              <AdUnitView unit={feedUnits[Math.floor((pos - 1) / every) % feedUnits.length]!} className="kn-ad--feed" suffix={`al-${i}`} />
            ) : null}
          </Fragment>
        );
      })}
      <div ref={sentinel} className="col-span-full" />
      {!done ? (
        <div className="col-span-full kn-inf" role="status" aria-live="polite">
          {failed ? (
            <button type="button" onClick={load}>
              Could not load more novels. Tap to try again
            </button>
          ) : (
            <span className="kn-inf-dots" aria-label="Loading more novels">
              <i></i>
              <i></i>
              <i></i>
            </span>
          )}
        </div>
      ) : null}
    </>
  );
}
