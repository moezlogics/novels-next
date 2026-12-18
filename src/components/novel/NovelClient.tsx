"use client";
import { useEffect, useState } from "react";
import Ico from "../Icons";
import { canWarmPdf, downloadDrive, pdfFilename, warmPdfCache } from "@/lib/driveDownload";
import { bumpAffinity } from "@/lib/readerStore";
import { readerCommand, type DlInfo, type ReaderSpec } from "@/lib/readerBus";



/** Is it OK to load the reader in the background on this connection? */
function canPreload() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !(c?.saveData || /(^|-)2g$/.test(c?.effectiveType || ""));
}

export function ReadButton({ pid, driveId, title, totalPages, cover, dl, preload = true, label = "Read Online Free" }: { pid: number; driveId: string; title: string; totalPages: number; cover: string; dl?: DlInfo; preload?: boolean; label?: string }) {
  // the reader itself lives in the site layout (ReaderHost) so it keeps its place across pages
  const spec = (): ReaderSpec => ({ key: `${pid}:main`, pid, items: [{ label: title, driveId }], title, cover, totalPages, dl });
  const warm = () => readerCommand("preload", spec());

  useEffect(() => {
    if (new URLSearchParams(location.search).get("read") === "1") {
      readerCommand("open", spec());
      return;
    }
    // Most visitors of a novel page read it, so Google's viewer is loaded early — but only
    // after the page is on screen and the visitor starts using it (first touch, scroll or
    // key), so its heavy scripts never slow the novel page itself. Touching "Read" also
    // starts it. Skipped on data-saver / 2G connections.
    if (!preload || !canPreload()) return;
    const evs = ["pointerdown", "touchstart", "scroll", "keydown", "mousemove"] as const;
    let fired = false;
    const go = () => {
      if (fired) return;
      fired = true;
      evs.forEach((e) => window.removeEventListener(e, go));
      setTimeout(warm, 400);
    };
    evs.forEach((e) => window.addEventListener(e, go, { passive: true, once: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, go));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, preload]);

  return (
    <button type="button" className="sp-btn sp-btn-read" aria-label={`${label}: ${title}`} onPointerEnter={warm} onTouchStart={warm} onFocus={warm} onClick={() => readerCommand("open", spec())}>
      <Ico name="read" /> {label}
    </button>
  );
}

export interface EpisodeView {
  title: string;
  links: { url: string; label: string; driveId: string }[];
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "website";
  }
};

/** Episodes: Drive links open in the site's reader (with an episode switcher); other links open that site (nofollow). */
export function EpisodeList({ pid, title, cover, episodes, dl, downloads = true, heading = "Episodes" }: { pid: number; title: string; cover: string; episodes: EpisodeView[]; dl?: DlInfo; downloads?: boolean; heading?: string }) {
  // every Drive link becomes one reader item, named after its episode
  const items: { label: string; driveId: string }[] = [];
  for (const e of episodes) {
    const drive = e.links.filter((l) => l.driveId);
    drive.forEach((l, j) => items.push({ label: drive.length > 1 ? `${e.title} (${l.label || j + 1})` : e.title, driveId: l.driveId }));
  }
  const open = (driveId: string) =>
    readerCommand("open", { key: `${pid}:ep`, pid, items, start: Math.max(0, items.findIndex((x) => x.driveId === driveId)), title, cover, totalPages: 0, dl: { site: dl?.site } });
  return (
    <section className="sp-episodes" aria-label={heading}>
      <h2 className="sp-episodes-title">
        <Ico name="read" /> {heading} <span>({episodes.length})</span>
      </h2>
      <ol className="sp-episode-list">
        {episodes.map((e, i) => (
          <li key={i} className="sp-episode">
            <span className="sp-episode-no">{i + 1}</span>
            <span className="sp-episode-name">{e.title}</span>
            <span className="sp-episode-actions">
              {e.links.map((l, j) =>
                l.driveId ? (
                  <span key={j} style={{ display: "contents" }}>
                    <button type="button" className="sp-ep-btn sp-ep-read" onPointerEnter={() => readerCommand("preload", { key: `${pid}:ep`, pid, items, title, cover, totalPages: 0 })} onClick={() => open(l.driveId)}>
                      <Ico name="read" /> {l.label || "Read"}
                    </button>
                    {downloads ? (
                      <button
                        type="button"
                        className="sp-ep-btn sp-ep-dl"
                        aria-label={`Download ${e.title}`}
                        title="Download PDF"
                        onPointerEnter={() => void warmPdfCache(l.driveId)}
                        onTouchStart={() => void warmPdfCache(l.driveId)}
                        onClick={() => void downloadDrive({ driveId: l.driveId, filename: pdfFilename(`${title} ${e.title}`, dl?.site || "") })}
                      >
                        <Ico name="download" />
                      </button>
                    ) : null}
                  </span>
                ) : (
                  <a key={j} className="sp-ep-btn sp-ep-ext" href={l.url} target="_blank" rel="nofollow noopener noreferrer">
                    <Ico name="read" /> {l.label || `Read on ${host(l.url)}`}
                  </a>
                ),
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function DownloadButton({ pid, driveId, title, dl, label = "Download Free" }: { pid: number; driveId: string; title: string; dl?: DlInfo; label?: string }) {
  const [state, setState] = useState<"" | "starting" | "started" | "error">("");
  const [waited, setWaited] = useState(0);
  const mb = dl?.size ? dl.size / 1048576 : 0;

  const warm = () => void warmPdfCache(driveId);

  // get the file ready on our server while the reader looks at the page
  useEffect(() => {
    if (!canWarmPdf()) return;
    const evs = ["pointerdown", "touchstart", "scroll", "keydown"] as const;
    let fired = false;
    let tid: ReturnType<typeof setTimeout> | null = null;
    const go = () => {
      if (fired) return;
      fired = true;
      evs.forEach((e) => window.removeEventListener(e, go));
      tid = setTimeout(warm, 900);
    };
    evs.forEach((e) => window.addEventListener(e, go, { passive: true, once: true }));
    return () => {
      evs.forEach((e) => window.removeEventListener(e, go));
      if (tid) clearTimeout(tid);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveId]);

  useEffect(() => {
    if (state === "started") {
      const t = setTimeout(() => setState(""), 15000);
      return () => clearTimeout(t);
    }
  }, [state]);

  const start = async () => {
    if (state === "starting") return;
    setState("starting");
    setWaited(0);
    fetch("/api/track/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pid, ev: "download" }), keepalive: true }).catch(() => {});
    try {
      await downloadDrive({ driveId, apiKey: dl?.apiKey, size: dl?.size, filename: pdfFilename(title, dl?.site || ""), onWait: setWaited });
      setState("started");
    } catch {
      setState("error");
    }
  };

  const text = state === "starting" ? (waited >= 2 ? `Preparing file from Google… ${waited}s` : "Starting download…") : state === "started" ? "Download started ✓" : state === "error" ? "Tap to try again" : mb ? `${label} (${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB)` : label;

  return (
    <>
      <button
        type="button"
        className={`sp-btn sp-btn-dl${state === "starting" ? " is-downloading" : ""}`}
        onPointerEnter={warm}
        onTouchStart={warm}
        onFocus={warm}
        onClick={start}
        disabled={state === "starting"}
        aria-live="polite"
      >
        <Ico name="download" /> <span className="dl-text">{text}</span>
      </button>
      {state === "starting" && waited >= 2 ? (
        <p className="sp-dl-note" role="status">
          Google takes up to 30 seconds to send big novels. Please wait, the download starts by itself.
        </p>
      ) : state === "started" ? (
        <p className="sp-dl-note" role="status">
          Your download has started. Check your phone&apos;s downloads (or the browser&apos;s download bar).
        </p>
      ) : null}
    </>
  );
}

/** View counter + guest category affinity (after paint, never blocks render). */
export function NovelTracker({ id, catId }: { id: number; catId: number }) {
  useEffect(() => {
    const run = () => {
      bumpAffinity(catId);
      try {
        const k = `kn_v_${id}`;
        if (sessionStorage.getItem(k)) return;
        sessionStorage.setItem(k, "1");
      } catch {}
      // landed straight on this page → the real referrer; reached by clicking inside the site → "site"
      let ref = "site";
      try {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        if (!nav || nav.name.split("#")[0] === location.href.split("#")[0]) ref = document.referrer || "";
      } catch {}
      fetch("/api/track/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ev: "view", ref }), keepalive: true }).catch(() => {});
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 });
    else setTimeout(run, 1500);
  }, [id, catId]);
  return null;
}
