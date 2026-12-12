"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import Ico from "../Icons";
import { readDone, readProgress } from "@/lib/textProgress";
import { readMinutes } from "@/lib/textBlocks";
import { loadUrduFont } from "@/lib/urduFont";

const TextReader = dynamic(() => import("../reader/TextReader"), { ssr: false });

export interface TextEpisode {
  id: number;
  title: string;
  words: number;
  at: string;
}

const OPEN = "kn-text-open";
const MOVED = "kn-text-moved"; // the reader closed: the place may have changed
/** Touching "Read" already starts the reader code and the Urdu font, so the reader opens fast. */
function warm() {
  void import("../reader/TextReader");
  void loadUrduFont();
}
const openAt = (i: number) => window.dispatchEvent(new CustomEvent(OPEN, { detail: i }));

/** "Start reading" / "Continue · Episode 4" (this device remembers the place). */
export function TextReadButton({ pid, chapters }: { pid: number; chapters: { id: number }[] }) {
  const [cont, setCont] = useState<{ i: number; pct: number } | null>(null);
  useEffect(() => {
    const read = () => {
      const p = readProgress(pid);
      const i = p ? chapters.findIndex((c) => c.id === p.id) : -1;
      setCont(i >= 0 && (i > 0 || p!.r > 0.02) ? { i, pct: Math.round(p!.r * 100) } : null);
    };
    read();
    window.addEventListener(MOVED, read);
    return () => window.removeEventListener(MOVED, read);
  }, [pid, chapters]);
  if (!chapters.length) return null;
  return (
    <button type="button" className="sp-btn sp-btn-read" onPointerEnter={warm} onTouchStart={warm} onFocus={warm} onClick={() => openAt(cont ? cont.i : 0)}>
      <Ico name="read" /> {cont ? `Continue · Episode ${cont.i + 1}${cont.pct > 2 && cont.pct < 98 ? ` (${cont.pct}%)` : ""}` : "Start Reading Online"}
    </button>
  );
}

const SHOW = 10;

/** The episodes of a text novel. Opens the site's own reader (no PDF, no download). */
export function TextEpisodeList({ pid, novel, writer, site, chapters }: { pid: number; novel: string; writer: string; site: string; chapters: TextEpisode[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(chapters.length <= SHOW + 2);
  const [done, setDone] = useState<number[]>([]);
  const [at, setAt] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  const refresh = useCallback(() => {
    setDone(readDone(pid));
    setAt(readProgress(pid)?.id ?? null);
  }, [pid]);

  useEffect(() => {
    refresh();
    setNow(Date.now());
    const on = (e: Event) => setOpen((e as CustomEvent<number>).detail);
    window.addEventListener(OPEN, on);
    // shared link to an episode: /novel/#ep-3
    const m = /^#ep-(\d+)$/.exec(location.hash);
    if (m && chapters.length) setOpen(Math.min(chapters.length, Math.max(1, +m[1])) - 1);
    return () => window.removeEventListener(OPEN, on);
  }, [chapters.length, refresh]);

  const onClose = useCallback(() => {
    setOpen(null);
    refresh();
    window.dispatchEvent(new Event(MOVED));
  }, [refresh]);

  if (!chapters.length) {
    return (
      <p className="sp-text-soon">
        <Ico name="read" /> Episodes are coming soon. Save this novel to find it again.
      </p>
    );
  }
  const shown = all ? chapters : chapters.slice(0, SHOW);
  return (
    <section className="sp-episodes sp-text-eps" aria-label="Episodes">
      <h2 className="sp-episodes-title">
        <Ico name="read" /> Episodes <span>({chapters.length})</span>
        <small className="sp-text-tag">Online reading</small>
      </h2>
      <ol className="sp-episode-list">
        {shown.map((c, i) => {
          const isNew = now > 0 && now - new Date(c.at).getTime() < 4 * 86400000;
          const state = at === c.id ? " is-current" : done.includes(c.id) ? " is-done" : "";
          return (
            <li key={c.id} className={`sp-episode${state}`}>
              <span className="sp-episode-no">{done.includes(c.id) && at !== c.id ? "✓" : i + 1}</span>
              <span className="sp-episode-name">
                <span className="sp-ep-t" dir="auto">
                  {c.title}
                </span>
                <small>
                  {c.words ? `~${readMinutes(c.words)} min` : ""}
                  {isNew ? <b className="sp-ep-new">New</b> : null}
                  {at === c.id ? <b className="sp-ep-here">You are here</b> : null}
                </small>
              </span>
              <span className="sp-episode-actions">
                <button type="button" className="sp-ep-btn sp-ep-read" onPointerEnter={warm} onTouchStart={warm} onClick={() => setOpen(i)} aria-label={`Read ${c.title}`}>
                  <Ico name="read" /> Read
                </button>
              </span>
            </li>
          );
        })}
      </ol>
      {!all ? (
        <button type="button" className="sp-ep-more" onClick={() => setAll(true)}>
          Show all {chapters.length} episodes
        </button>
      ) : null}
      {open != null ? <TextReader pid={pid} novel={novel} writer={writer} site={site} chapters={chapters} start={open} onClose={onClose} /> : null}
    </section>
  );
}
