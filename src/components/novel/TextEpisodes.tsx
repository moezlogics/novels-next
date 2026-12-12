"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import Ico from "../Icons";
import { readProgress } from "@/lib/textProgress";
import { loadUrduFont } from "@/lib/urduFont";
import { releaseText, useEpisodes, type TimedEpisode } from "@/lib/episodeTime";

const TextReader = dynamic(() => import("../reader/TextReader"), { ssr: false });

export type TextEpisode = TimedEpisode;

/** Touching a button already starts the reader code and the Urdu font, so the reader opens fast. */
function warm() {
  void import("../reader/TextReader");
  void loadUrduFont();
}

/**
 * Text novel on its page: just "Start reading / Continue" and "Episodes". Everything else
 * (the episode list, what is read, when the next one comes out) lives inside the reader.
 */
export function TextReading({ pid, novel, writer, site, chapters, asOf }: { pid: number; novel: string; writer: string; site: string; chapters: TimedEpisode[]; asOf: number }) {
  const { live, upcoming, ready } = useEpisodes(chapters, asOf);
  const [cont, setCont] = useState(-1); // episode to continue, -1 = not started
  const [open, setOpen] = useState<{ i: number; list: boolean } | null>(null);

  const refresh = useCallback(() => {
    const p = readProgress(pid);
    const i = p ? live.findIndex((c) => c.id === p.id) : -1;
    setCont(i >= 0 && (i > 0 || p!.r > 0.02) ? i : -1);
  }, [pid, live]);
  useEffect(refresh, [refresh]);

  // shared link to an episode: /novel/#ep-3 (only once it is out)
  const hasLive = live.length > 0;
  useEffect(() => {
    const m = /^#ep-(\d+)$/.exec(location.hash);
    if (hasLive && m && +m[1] >= 1 && +m[1] <= live.length) setOpen({ i: +m[1] - 1, list: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasLive]);

  const onClose = useCallback(() => {
    setOpen(null);
    refresh();
  }, [refresh]);

  const next = upcoming[0];
  if (!live.length) {
    return (
      <p className="sp-text-soon">
        <Ico name="read" />
        {next && ready ? `Episode 1 comes out ${releaseText(next.at).replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase())}.` : "The first episode is on its way."}
      </p>
    );
  }
  return (
    <>
      <button type="button" className="sp-btn sp-btn-read" onPointerEnter={warm} onTouchStart={warm} onFocus={warm} onClick={() => setOpen({ i: Math.max(0, cont), list: false })}>
        <Ico name="read" /> {cont >= 0 ? `Continue episode ${cont + 1}` : "Start reading"}
      </button>
      <button type="button" className="sp-btn sp-btn-dl" onPointerEnter={warm} onTouchStart={warm} onClick={() => setOpen({ i: Math.max(0, cont), list: true })}>
        <i className="fa-solid fa-list-ul" aria-hidden="true"></i> Episodes ({live.length})
      </button>
      {open && live[open.i] ? (
        <TextReader pid={pid} novel={novel} writer={writer} site={site} chapters={live} next={next && ready ? { n: next.n, at: next.at } : null} start={open.i} list={open.list} onClose={onClose} />
      ) : null}
    </>
  );
}
