"use client";
import "@/styles/text-reader.css";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { textBlocks, readMinutes } from "@/lib/textBlocks";
import { loadUrduFont, urduFontReady, watchUrduFont } from "@/lib/urduFont";
import { markDone, readDone, readProgress, saveProgress } from "@/lib/textProgress";
import { countdown, releaseText, useClock } from "@/lib/episodeTime";

export interface TextChapter {
  id: number;
  title: string;
  words: number;
}

type Theme = "light" | "sepia" | "dark" | "black";
interface Prefs {
  theme: Theme;
  size: number;
  lh: number;
  font: "nq" | "nk";
  align: "justify" | "start";
}

const THEMES: { k: Theme; label: string }[] = [
  { k: "light", label: "White" },
  { k: "sepia", label: "Paper" },
  { k: "dark", label: "Dusk" },
  { k: "black", label: "Night" },
];
const SPACING = [
  { v: 1.85, label: "Tight" },
  { v: 2.15, label: "Normal" },
  { v: 2.5, label: "Wide" },
];
const WM_COLOR: Record<Theme, string> = { light: "#000", sepia: "#5b4020", dark: "#fff", black: "#fff" };
const WM_ALPHA: Record<Theme, number> = { light: 0.05, sepia: 0.065, dark: 0.045, black: 0.04 };
const PREFS_KEY = "kn-tr-prefs";

function loadPrefs(): Prefs {
  const small = typeof window !== "undefined" && window.innerWidth < 640;
  const dark = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const base: Prefs = { theme: dark ? "dark" : "light", size: small ? 21 : 24, lh: 2.15, font: "nq", align: "justify" };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
  } catch {
    return base;
  }
}

// ── Episode text: fetched only when read, scrambled on the way (see /api/read) ──
const texts = new Map<number, string>();
const inflight = new Map<number, Promise<string>>();
const b64 = (s: string) => {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
function getText(id: number): Promise<string> {
  const hit = texts.get(id);
  if (hit != null) return Promise.resolve(hit);
  let p = inflight.get(id);
  if (!p) {
    p = fetch(`/api/read/${id}/`, { headers: { "x-kn-r": "1" }, credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 429 ? "slow" : r.status === 404 ? ((await r.json().catch(() => ({}))) as { error?: string }).error || "gone" : "net");
        const j = (await r.json()) as { k: string; d: string };
        const k = b64(j.k);
        const d = b64(j.d);
        for (let i = 0; i < d.length; i++) d[i] ^= k[i % k.length];
        const t = new TextDecoder().decode(d);
        texts.set(id, t);
        return t;
      })
      .finally(() => inflight.delete(id));
    inflight.set(id, p);
  }
  return p;
}

/** Light "Kitab Nagri" marks across the page: on every screenshot, never in the way. */
function watermark(text: string, theme: Theme) {
  const t = text.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="230"><g fill="${WM_COLOR[theme]}" fill-opacity="${WM_ALPHA[theme]}" font-family="system-ui,Segoe UI,Arial,sans-serif" font-size="20" font-weight="700"><text x="20" y="80" transform="rotate(-24 20 80)">${t}</text><text x="180" y="200" transform="rotate(-24 180 200)">${t}</text></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const ERR: Record<string, string> = {
  gone: "This episode is not available right now.",
  soon: "This episode is not out yet. It opens at its release time.",
  slow: "Too many requests. Please wait a minute and try again.",
  net: "Could not load the episode. Check your internet and try again.",
};

export default function TextReader({
  pid,
  novel,
  writer,
  site,
  chapters,
  next: upcoming,
  start,
  list = false,
  onClose,
}: {
  pid: number;
  novel: string;
  writer: string;
  site: string;
  chapters: TextChapter[];
  /** the next scheduled episode (not out yet): shown at the end of the latest one */
  next?: { n: number; at: string } | null;
  start: number;
  /** open with the episode list showing */
  list?: boolean;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(() => Math.min(Math.max(0, start), chapters.length - 1));
  const [got, setGot] = useState<{ id: number; t: string } | null>(null);
  const [err, setErr] = useState("");
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [fontOk, setFontOk] = useState(urduFontReady);
  const [fontPct, setFontPct] = useState(0);
  const [waitFont, setWaitFont] = useState(!urduFontReady());
  const [bars, setBars] = useState(true);
  const [panel, setPanel] = useState<"" | "list" | "settings">(list ? "list" : "");
  const [ratio, setRatio] = useState(0);
  const [shield, setShield] = useState(false);
  const [toast, setToast] = useState("");
  const [done, setDone] = useState<number[]>(() => readDone(pid));
  const [nonce, setNonce] = useState(0);
  const clock = useClock(!!upcoming);

  const scroller = useRef<HTMLDivElement>(null);
  const ratioRef = useRef(0);
  const restore = useRef<number | null>(null);
  const pushed = useRef(false);
  const panelRef = useRef(panel);
  panelRef.current = panel;

  const ch = chapters[idx];
  const prev = idx > 0 ? chapters[idx - 1] : null;
  const next = idx < chapters.length - 1 ? chapters[idx + 1] : null;
  // never show the previous episode's text under the new title
  const text = ch ? (got && got.id === ch.id ? got.t : (texts.get(ch.id) ?? null)) : null;
  const blocks = useMemo(() => (text ? textBlocks(text) : []), [text]);

  // per-episode reads for the writer's stats: once per episode per browser per day, after the text shows
  const chId = ch?.id;
  const shown = text !== null;
  useEffect(() => {
    if (!chId || !shown) return;
    try {
      const k = `kn_ep_${chId}`;
      const today = new Date().toDateString();
      if (localStorage.getItem(k) === today) return;
      localStorage.setItem(k, today);
    } catch {}
    fetch("/api/track/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pid, ev: "ep", ch: chId }), keepalive: true }).catch(() => {});
  }, [chId, shown, pid]);

  const say = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((t) => (t === m ? "" : t)), 2300);
  }, []);

  // ── the Urdu font: once, only here ──
  useEffect(() => {
    if (prefs.font !== "nq" || fontOk) {
      setWaitFont(false);
      return;
    }
    const off = watchUrduFont(setFontPct);
    let live = true;
    // wait a little for the font so the text does not jump; slow network: show the text, swap later
    const t = window.setTimeout(() => live && setWaitFont(false), 2500);
    void loadUrduFont().then((ok) => {
      if (!live) return;
      if (ok) {
        restore.current = ratioRef.current;
        setFontOk(true);
      }
      setWaitFont(false);
    });
    return () => {
      live = false;
      off();
      clearTimeout(t);
    };
  }, [prefs.font, fontOk]);

  // ── load the episode (and quietly get the next one ready) ──
  useEffect(() => {
    if (!ch) return;
    let live = true;
    setErr("");
    const saved = readProgress(pid);
    restore.current = saved && saved.id === ch.id && saved.r > 0.02 && saved.r < 0.97 ? saved.r : 0;
    if (restore.current) say("Continuing where you left off");
    getText(ch.id).then(
      (t) => live && setGot({ id: ch.id, t }),
      (e: Error) => live && setErr(ERR[e.message] || ERR.net),
    );
    const n = chapters[idx + 1];
    const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const pre = n && !c?.saveData ? window.setTimeout(() => void getText(n.id).catch(() => {}), 2500) : 0;
    return () => {
      live = false;
      clearTimeout(pre);
    };
  }, [ch, idx, chapters, pid, nonce, say]);

  const ready = text != null && !waitFont;

  // put the reader back where it was (saved place, or after the font swap)
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !ready) return;
    const r = restore.current;
    restore.current = null;
    el.scrollTop = r ? r * Math.max(0, el.scrollHeight - el.clientHeight) : 0;
    ratioRef.current = r || 0;
    setRatio(r || 0);
  }, [ready, text, fontOk, prefs.size, prefs.lh, prefs.font]);

  // ── address (#ep-3), phone back button, keys, screen awake ──
  useEffect(() => {
    const h = `#ep-${idx + 1}`;
    if (location.hash !== h) {
      if (!pushed.current && !/^#ep-\d+$/.test(location.hash)) {
        history.pushState(history.state, "", `${location.pathname}${location.search}${h}`);
        pushed.current = true;
      } else history.replaceState(history.state, "", `${location.pathname}${location.search}${h}`);
    }
  }, [idx]);

  const close = useCallback(() => {
    if (pushed.current && /^#ep-\d+$/.test(location.hash)) history.back();
    else {
      history.replaceState(history.state, "", `${location.pathname}${location.search}`);
      onClose();
    }
  }, [onClose]);

  useEffect(() => {
    document.body.classList.add("tr-open");
    scroller.current?.focus({ preventScroll: true });
    fetch("/api/track/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pid, ev: "read" }), keepalive: true }).catch(() => {});
    const onPop = () => {
      if (!/^#ep-\d+$/.test(location.hash)) onClose();
    };
    const fine = window.matchMedia("(pointer: fine)").matches;
    const hide = () => setShield(true);
    const show = () => setShield(false);
    const onVis = () => (document.visibilityState === "hidden" ? hide() : show());
    const onKey = (e: KeyboardEvent) => {
      const k = (e.key || "").toLowerCase();
      if (k === "escape") {
        if (panelRef.current) setPanel("");
        else close();
        return;
      }
      // no copy / select all / save / print / view source inside the reader
      if ((e.ctrlKey || e.metaKey) && ["c", "x", "a", "s", "p", "u"].includes(k)) {
        e.preventDefault();
        return;
      }
      // screenshot keys (PrintScreen, Win+Shift+S, Cmd+Shift+3/4): hide the text
      if (k === "printscreen" || k === "meta" || k === "os" || (e.metaKey && e.shiftKey)) hide();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = (e.key || "").toLowerCase();
      if (k === "printscreen") {
        navigator.clipboard?.writeText(" ").catch(() => {});
        window.setTimeout(show, 1200);
      } else if (k === "meta" || k === "os") window.setTimeout(() => document.hasFocus() && show(), 400);
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("keyup", onKeyUp, true);
    document.addEventListener("visibilitychange", onVis);
    if (fine) {
      window.addEventListener("blur", hide);
      window.addEventListener("focus", show);
    }
    type WL = { release: () => Promise<void> };
    let lock: WL | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WL> } };
    const wake = () => nav.wakeLock && document.visibilityState === "visible" && nav.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      document.body.classList.remove("tr-open");
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("keyup", onKeyUp, true);
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("blur", hide);
      window.removeEventListener("focus", show);
      lock?.release().catch(() => {});
    };
  }, [pid, onClose, close]);

  // ── scrolling: progress bar, saved place, bars hide while reading ──
  const lastY = useRef(0);
  const saveT = useRef(0);
  const onScroll = () => {
    const el = scroller.current;
    if (!el || !ready || !ch) return;
    const max = Math.max(1, el.scrollHeight - el.clientHeight);
    const r = Math.min(1, el.scrollTop / max);
    ratioRef.current = r;
    setRatio(r);
    const dy = el.scrollTop - lastY.current;
    if (Math.abs(dy) > 10) {
      if (r > 0.985) setBars(true);
      else if (dy > 0 && el.scrollTop > 80) setBars(false);
      else if (dy < 0) setBars(true);
      lastY.current = el.scrollTop;
    }
    clearTimeout(saveT.current);
    saveT.current = window.setTimeout(() => {
      saveProgress(pid, ch.id, r);
      if (r > 0.92 && !done.includes(ch.id)) {
        markDone(pid, ch.id);
        setDone((d) => [...d, ch.id]);
      }
    }, 400);
  };

  const go = (i: number) => {
    if (i < 0 || i >= chapters.length) return;
    if (i === idx + 1 && ch) {
      markDone(pid, ch.id);
      setDone((d) => (d.includes(ch.id) ? d : [...d, ch.id]));
    }
    setPanel("");
    setBars(true);
    setIdx(i);
    saveProgress(pid, chapters[i].id, 0);
  };

  const update = (p: Partial<Prefs>) => {
    restore.current = ratioRef.current;
    const n = { ...prefs, ...p };
    setPrefs(n);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(n));
    } catch {
      /* ignore */
    }
  };

  const block = (e: React.SyntheticEvent) => e.preventDefault();
  const listRef = useCallback((el: HTMLOListElement | null) => el?.querySelector(".on")?.scrollIntoView({ block: "center" }), []);
  const tap = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button,a")) return;
    setBars((b) => !b);
  };

  if (!ch) return null;
  const wm = watermark(site || "Kitab Nagri", prefs.theme);
  const font = prefs.font === "nq" ? "tr-nq" : "tr-nk";

  return (
    <div
      className={`tr tr-t-${prefs.theme}${bars ? "" : " tr-bars-off"}${shield ? " tr-shielded" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${novel}: ${ch.title}`}
      onCopy={block}
      onCut={block}
      onContextMenu={block}
      onDragStart={block}
    >
      <div className="tr-prog" aria-hidden="true">
        <i style={{ transform: `scaleX(${ratio})` }} />
      </div>
      <header className="tr-top">
        <button className="tr-ib" onClick={close} aria-label="Close reader" title="Close (Esc)">
          <i className="fa-solid fa-chevron-left"></i>
        </button>
        <div className="tr-ttl">
          <b dir="auto">{novel}</b>
          <small>
            Episode {idx + 1} of {chapters.length}
          </small>
        </div>
        <button className="tr-ib" onClick={() => setPanel(panel === "list" ? "" : "list")} aria-label="All episodes" title="All episodes">
          <i className="fa-solid fa-list-ul"></i>
        </button>
        <button className="tr-ib tr-aa" onClick={() => setPanel(panel === "settings" ? "" : "settings")} aria-label="Reading settings" title="Reading settings">
          Aa
        </button>
      </header>

      <div className="tr-scroll" ref={scroller} onScroll={onScroll} onClick={tap} tabIndex={-1}>
        <article
          className={`tr-page ${font} tr-a-${prefs.align}`}
          lang="ur"
          dir="rtl"
          style={{ fontSize: `${prefs.size}px`, lineHeight: prefs.lh, backgroundImage: wm } as React.CSSProperties}
        >
          <header className="tr-head" dir="ltr">
            <span className="tr-kick">Episode {idx + 1}</span>
            <h1 dir="auto">{ch.title}</h1>
            <span className="tr-by" dir="auto">
              {novel}
              {writer ? <span> by {writer}</span> : null}
            </span>
            {ch.words ? <span className="tr-len">{readMinutes(ch.words)} min read</span> : null}
          </header>

          {err ? (
            <div className="tr-err" dir="ltr">
              <p>{err}</p>
              <button className="tr-btn" onClick={() => setNonce((n) => n + 1)}>
                Try again
              </button>
            </div>
          ) : !ready ? (
            <div className="tr-skel" aria-label="Loading" dir="ltr">
              {prefs.font === "nq" && !fontOk && fontPct > 0 ? <p className="tr-fontload">Loading Urdu font… {fontPct}% (only the first time)</p> : null}
              {Array.from({ length: 9 }).map((_, i) => (
                <i key={i} style={{ width: `${i % 4 === 3 ? 55 : 92 - (i % 3) * 6}%` }} />
              ))}
            </div>
          ) : (
            <div className="tr-text">
              {blocks.map((b, i) => (b.k === "br" ? <div key={i} className="tr-br" aria-hidden="true"><i /><i /><i /></div> : b.k === "h" ? <h2 key={i}>{b.t}</h2> : <p key={i}>{b.t}</p>))}
            </div>
          )}

          {ready && !err ? (
            <footer className="tr-end" dir="ltr">
              <p className="tr-done">End of episode {idx + 1}</p>
              {next ? (
                <button className="tr-btn tr-next" onClick={() => go(idx + 1)}>
                  <span>Episode {idx + 2}</span>
                  <b dir="auto">{next.title}</b>
                  <i className="fa-solid fa-chevron-right"></i>
                </button>
              ) : upcoming ? (
                <div className="tr-soon" role="status">
                  <span>You are up to date. Episode {upcoming.n} comes out</span>
                  <b>{releaseText(upcoming.at, clock)}</b>
                  <small>{countdown(+new Date(upcoming.at) - clock)}</small>
                </div>
              ) : (
                <p className="tr-latest">You are up to date. New episodes will show here when they come out.</p>
              )}
              <div className="tr-end-row">
                {prev ? (
                  <button className="tr-btn tr-ghost" onClick={() => go(idx - 1)}>
                    <i className="fa-solid fa-arrow-left"></i> Previous
                  </button>
                ) : null}
                <button className="tr-btn tr-ghost" onClick={() => setPanel("list")}>
                  <i className="fa-solid fa-list-ul"></i> All episodes
                </button>
              </div>
              <small className="tr-copy">
                © {writer || novel}, {site}. For reading on {site} only. Copying or re-posting is not allowed.
              </small>
            </footer>
          ) : null}
        </article>
      </div>

      <nav className="tr-bot" aria-label="Episodes">
        <button className="tr-nav" onClick={() => go(idx - 1)} disabled={!prev} aria-label="Previous episode">
          <i className="fa-solid fa-chevron-left"></i> <span>Previous</span>
        </button>
        <button className="tr-mid" onClick={() => setPanel("list")} aria-label={`Episode ${idx + 1} of ${chapters.length}, ${Math.round(ratio * 100)}% read. Open the episode list`}>
          <span className="tr-mid-t">
            {idx + 1} <small>/ {chapters.length}</small>
          </span>
          <span className="tr-mid-bar">
            <i style={{ transform: `scaleX(${ratio})` }} />
          </span>
        </button>
        <button className="tr-nav" onClick={() => go(idx + 1)} disabled={!next} aria-label="Next episode">
          <span>Next</span> <i className="fa-solid fa-chevron-right"></i>
        </button>
      </nav>

      {panel ? (
        <>
          <div className="tr-sheet-bg" onClick={() => setPanel("")} />
          <div className="tr-sheet" role="dialog" aria-label={panel === "list" ? "All episodes" : "Reading settings"}>
            <div className="tr-sheet-head">
              <b>{panel === "list" ? `Episodes (${chapters.length})` : "Reading settings"}</b>
              <button className="tr-ib" onClick={() => setPanel("")} aria-label="Close">
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            {panel === "list" ? (
              <ol className="tr-list" ref={listRef}>
                {chapters.map((c, i) => (
                  <li key={c.id}>
                    <button className={i === idx ? "on" : ""} onClick={() => go(i)}>
                      <span className="tr-n">{done.includes(c.id) ? <i className="fa-solid fa-check"></i> : i + 1}</span>
                      <span className="tr-lt" dir="auto">
                        {c.title}
                      </span>
                      <small>{i === idx ? "Reading" : c.words ? `${readMinutes(c.words)} min` : ""}</small>
                    </button>
                  </li>
                ))}
                {upcoming ? (
                  <li className="tr-list-soon">
                    <span className="tr-n">
                      <i className="fa-regular fa-clock"></i>
                    </span>
                    <span className="tr-lt">
                      Episode {upcoming.n} comes out {releaseText(upcoming.at, clock).replace(/^(Today|Tomorrow)/, (w) => w.toLowerCase())}
                      <small>{countdown(+new Date(upcoming.at) - clock)}</small>
                    </span>
                  </li>
                ) : null}
              </ol>
            ) : (
              <div className="tr-set">
                <div className="tr-set-row tr-set-col">
                  <div className="tr-themes" role="group" aria-label="Page colour">
                    {THEMES.map((t) => (
                      <button key={t.k} className={`tr-sw tr-sw-${t.k}${prefs.theme === t.k ? " on" : ""}`} onClick={() => update({ theme: t.k })} aria-pressed={prefs.theme === t.k} aria-label={`${t.label} page`}>
                        <span>Aa</span>
                        <small>{t.label}</small>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="tr-set-row tr-set-col">
                  <div className="tr-size">
                    <button className="tr-ib tr-a-sm" onClick={() => update({ size: Math.max(16, prefs.size - 2) })} aria-label="Smaller text" disabled={prefs.size <= 16}>
                      A
                    </button>
                    <input type="range" min={16} max={40} step={1} value={prefs.size} onChange={(e) => update({ size: +e.target.value })} aria-label="Text size" />
                    <button className="tr-ib tr-a-lg" onClick={() => update({ size: Math.min(40, prefs.size + 2) })} aria-label="Bigger text" disabled={prefs.size >= 40}>
                      A
                    </button>
                  </div>
                </div>
                <div className="tr-set-row">
                  <span>Line spacing</span>
                  <div className="tr-seg">
                    {SPACING.map((s) => (
                      <button key={s.v} className={prefs.lh === s.v ? "on" : ""} onClick={() => update({ lh: s.v })}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="tr-set-row">
                  <span>Font</span>
                  <div className="tr-seg">
                    <button className={prefs.font === "nq" ? "on" : ""} onClick={() => update({ font: "nq" })}>
                      Nastaleeq
                    </button>
                    <button className={prefs.font === "nk" ? "on" : ""} onClick={() => update({ font: "nk" })}>
                      Naskh (light)
                    </button>
                  </div>
                </div>
                <div className="tr-set-row">
                  <span>Alignment</span>
                  <div className="tr-seg">
                    <button className={prefs.align === "justify" ? "on" : ""} onClick={() => update({ align: "justify" })}>
                      Justify
                    </button>
                    <button className={prefs.align === "start" ? "on" : ""} onClick={() => update({ align: "start" })}>
                      Right
                    </button>
                  </div>
                </div>
                <p className="tr-preview" lang="ur" dir="rtl" style={{ fontSize: `${Math.min(prefs.size, 28)}px`, lineHeight: prefs.lh }}>
                  <span className={font}>اردو ناول پڑھنے کا مزہ</span>
                </p>
              </div>
            )}
          </div>
        </>
      ) : null}

      {shield ? (
        <div className="tr-shield" onClick={() => setShield(false)}>
          <b>{site}</b>
          <span>Reading paused. Tap to continue.</span>
        </div>
      ) : null}
      {ready && prefs.font === "nq" && !fontOk && fontPct > 0 ? <div className="tr-pill">Loading Nastaleeq font… {fontPct}%</div> : null}
      {toast ? <div className="tr-toast">{toast}</div> : null}
    </div>
  );
}
