"use client";
import "@/styles/drive-reader.css";
import { useEffect, useRef, useState } from "react";
import { getPrefs, savePrefs, type ReaderPrefs } from "@/lib/readerStore";
import { drivePreviewUrl } from "@/lib/pdfConst";
import { loadNote, saveNote } from "@/lib/notesStore";

/**
 * Reader = Google Drive's own PDF viewer inside our reader screen.
 * Google renders the pages on its own servers (same as the Kitab Nagri app),
 * so it is fast for millions of readers and costs our server nothing.
 * It is Google's official embed. Google's "open in new window" button is covered and
 * links inside the PDF are blocked, so readers stay on our site.
 * It is mounted invisibly before the reader taps "Read", so it opens instantly.
 * Very big novels are split into parts (Google's viewer fails on huge PDFs);
 * the reader shows Part 1 / Part 2 … buttons for them.
 */

interface Props {
  pid: number;
  items: { label: string; driveId: string }[]; // the novel, or its episodes
  /** Open at this item (changes every time "Read" is pressed on an episode). */
  requested?: { i: number; n: number } | null;
  title: string;
  cover: string;
  totalPages: number;
  /** PDF size in bytes (0 = not known): big novels get a loading note and a Download bar */
  size?: number;
  visible: boolean;
  onClose: () => void;
  onDownload?: (driveId: string) => void;
}

const THEMES: { k: ReaderPrefs["theme"]; label: string; cls: string; sw: string }[] = [
  { k: "classic", label: "Classic", cls: "classic", sw: "#ffffff" },
  { k: "sepia", label: "Sepia", cls: "sepia", sw: "#f4ecd8" },
  { k: "dark", label: "Night", cls: "night", sw: "#111827" },
];

export default function DriveReader({ pid, items, requested, title, cover, totalPages, size = 0, visible, onClose, onDownload }: Props) {
  const [prefs, setPrefs] = useState<ReaderPrefs>(() => getPrefs());
  const [nonce, setNonce] = useState(0);
  const [focus, setFocus] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [part, setPart] = useState(0);
  // my notes for this novel
  const [notes, setNotes] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [notePage, setNotePage] = useState("");
  const [noteState, setNoteState] = useState<"" | "saving" | "saved" | "offline">("");
  const [toast, setToast] = useState("");
  // Google's viewer shows a blank page while it prepares the file (big novels: up to ~30 s)
  const [loadedNonce, setLoadedNonce] = useState(-1);
  const [slow, setSlow] = useState(false);
  const [bigBar, setBigBar] = useState(true);
  const [helpChip, setHelpChip] = useState(false);
  const [help, setHelp] = useState(false);
  const big = size > 25 * 1048576 || totalPages > 900;
  const mb = size ? Math.round(size / 1048576) : 0;
  const panelOpen = useRef(false);
  panelOpen.current = sheet || notes || help;
  const noteTimer = useRef(0);
  const dirty = useRef(false);
  const driveId = (items[part] || items[0]).driveId;
  const multi = items.length > 1;
  // "Read" on Episode 3 → show Episode 3 (keeps the same frame when it is already showing)
  useEffect(() => {
    if (!requested) return;
    const i = Math.min(Math.max(0, requested.i), items.length - 1);
    setPart((cur) => {
      if (cur !== i) setNonce((n) => n + 1);
      return i;
    });
  }, [requested, items.length]);


  useEffect(() => {
    if (!visible) return;
    let alive = true;
    loadNote(pid).then((n) => {
      if (!alive) return;
      setNoteText(n.text);
      setNotePage(n.page ? String(n.page) : "");
      if (n.page) setToast(`Last time you were on page ${n.page}. Tap the page number at the bottom to jump there.`);
    });
    return () => {
      alive = false;
    };
  }, [visible, pid]);
  // a few seconds after opening, offer help in case Google shows a cookies / sign-in page instead of the novel
  useEffect(() => {
    if (!visible) {
      setHelpChip(false);
      return;
    }
    const t = setTimeout(() => setHelpChip(true), 7000);
    return () => clearTimeout(t);
  }, [visible, nonce]);

  useEffect(() => {
    if (!visible) return;
    setSlow(false);
    const t = setTimeout(() => setSlow(true), 35000);
    return () => clearTimeout(t);
  }, [visible, nonce]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(t);
  }, [toast]);

  const flushNote = (text = noteText, page = notePage) => {
    clearTimeout(noteTimer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setNoteState("saving");
    saveNote(pid, text, parseInt(page, 10) || 0).then((ok) => setNoteState(ok ? "saved" : "offline"));
  };
  const editNote = (text: string, page: string) => {
    setNoteText(text);
    setNotePage(page);
    dirty.current = true;
    setNoteState("");
    clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => flushNote(text, page), 700);
  };
  const closeNotes = () => {
    flushNote();
    setNotes(false);
  };

  const close = () => {
    flushNote();
    if (location.hash === "#read") history.back();
    else onClose();
  };

  // open / close: phone back button, Esc, keep the screen awake
  useEffect(() => {
    if (!visible) return;
    document.body.classList.add("reader-open");
    if (location.hash !== "#read") history.pushState(history.state, "", `${location.pathname}${location.search}#read`);
    fetch("/api/track/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: pid, ev: "read" }), keepalive: true }).catch(() => {});
    const onPop = () => {
      if (location.hash === "#read") return;
      setSheet(false);
      setNotes(false);
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (panelOpen.current) {
        setSheet(false);
        setNotes(false);
        setHelp(false);
        return;
      }
      if (location.hash === "#read") history.back();
      else onClose();
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);

    type WL = { release: () => Promise<void> };
    let lock: WL | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WL> } };
    const wake = () => nav.wakeLock && document.visibilityState === "visible" && nav.wakeLock.request("screen").then((l) => (lock = l)).catch(() => {});
    wake();
    document.addEventListener("visibilitychange", wake);
    return () => {
      document.body.classList.remove("reader-open");
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", wake);
      lock?.release().catch(() => {});
    };
  }, [visible, pid, onClose]);

  const update = (p: Partial<ReaderPrefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    savePrefs(next);
  };

  const openPart = (i: number) => {
    if (i === part) return;
    setPart(i);
    setNonce((n) => n + 1);
  };

  const theme = THEMES.find((t) => t.k === prefs.theme)?.cls || "classic";

  return (
    <div className={`dr dr-theme-${theme}${focus ? " dr-focus" : ""}${visible ? "" : " dr-hidden"}`} role="dialog" aria-label={`Reading ${title}`} aria-hidden={!visible} inert={!visible}>
      <header className="dr-top">
        <button className="dr-btn" onClick={close} aria-label="Close reader" title="Close (Esc)">
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <div className="dr-title">
          <b>{title}</b>
          <small>{multi ? `${items[part]?.label} · ${part + 1} of ${items.length}` : totalPages ? `${totalPages} pages` : "Read online"}</small>
        </div>
        <button className="dr-btn" onClick={() => setFocus(true)} title="Focus mode: hide this bar" aria-label="Focus mode">
          <i className="fa-solid fa-eye-slash"></i>
          <span className="dr-hide-sm">Focus</span>
        </button>
        <button className={`dr-btn dr-notes-btn${noteText.trim() || notePage ? " has" : ""}`} onClick={() => (setSheet(false), setNotes(true))} title="My notes for this novel" aria-label="My notes">
          <i className="fa-solid fa-pen-to-square"></i>
          <span className="dr-hide-sm">Notes</span>
        </button>
        <button className="dr-btn" onClick={() => (closeNotes(), setSheet(true))} title="Reading settings" aria-label="Reading settings">
          <i className="fa-solid fa-sliders"></i>
        </button>
      </header>
      {multi ? (
        <nav className="dr-parts" aria-label="Episodes">
          {items.map((it, i) => (
            <button key={i} className={i === part ? "on" : ""} aria-current={i === part ? "true" : undefined} onClick={() => openPart(i)}>
              {it.label}
            </button>
          ))}
        </nav>
      ) : null}

      <div className="dr-stage">
        {/* Google's official embed, exactly as on any site: fastest for every size of PDF */}
        {/* sandbox without "allow-popups": links inside the PDF cannot open new tabs or other sites.
            "storage-access": when the browser blocks third-party cookies, Google shows an
            "Allow cookies" button; this lets that button ask the browser for permission. */}
        <iframe
          key={nonce}
          className="dr-frame"
          src={drivePreviewUrl(driveId)}
          title={title}
          allow="autoplay; fullscreen; storage-access"
          sandbox="allow-scripts allow-same-origin allow-downloads allow-storage-access-by-user-activation"
          onLoad={() => {
            const n = nonce;
            setTimeout(() => setLoadedNonce(n), big ? 6000 : 2500);
          }}
        />
        {/* covers Google's "open in new window" button, so readers stay on our site */}
        <div className="dr-shield" aria-hidden="true" />
        {prefs.brightness < 1 ? <div className="dr-dim" style={{ opacity: 1 - prefs.brightness }} /> : null}
        {visible && loadedNonce !== nonce && !slow ? (
          <div className="dr-loading" role="status" aria-live="polite">
            <span className="dr-spin" aria-hidden="true" />
            {big ? `Loading big novel${mb ? ` (${mb} MB)` : ""}… up to 30s` : "Loading pages…"}
          </div>
        ) : null}
        {visible && big && bigBar && onDownload ? (
          <div className="dr-bigbar">
            <span>
              Big novel{mb ? ` (${mb} MB)` : ""}. If Google says it can&apos;t show it, download it instead.
            </span>
            <button
              className="dr-bigbar-dl"
              onClick={() => {
                onDownload(driveId);
                setToast("Preparing your download… it starts by itself (big novels: up to 30 seconds).");
              }}
            >
              <i className="fa-solid fa-download"></i> Download
            </button>
            <button className="dr-bigbar-x" onClick={() => setBigBar(false)} aria-label="Hide this note">
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        ) : null}
        {visible && helpChip && !(big && bigBar) ? (
          <button className="dr-helpchip" onClick={() => setHelp(true)}>
            <i className="fa-solid fa-circle-info"></i> Not opening?
          </button>
        ) : null}
        <button className="dr-pill" onClick={() => setFocus(false)} aria-label="Show controls" title="Show controls">
          <i className="fa-solid fa-eye"></i>
        </button>
      </div>

      {help ? (
        <>
          <div className="dr-sheet-bg" onClick={() => setHelp(false)} />
          <div className="dr-sheet" role="dialog" aria-label="Novel not opening">
            <div className="dr-notes-head">
              <h3>Novel not opening?</h3>
              <button className="dr-btn" onClick={() => setHelp(false)} aria-label="Close">
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <p className="dr-note">
              If Google asks for cookies, tap <b>Allow cookies</b> on that page. If it still says it can&apos;t open (private/incognito mode or strict privacy settings), use one of these:
            </p>
            <div className="dr-help-actions">
              <a className="dr-help-btn" href={`https://drive.google.com/file/d/${encodeURIComponent(driveId)}/view`} target="_blank" rel="noopener noreferrer" onClick={() => setHelp(false)}>
                <i className="fa-solid fa-arrow-up-right-from-square"></i> Open in Google Drive
              </a>
              {onDownload ? (
                <button
                  className="dr-help-btn alt"
                  onClick={() => {
                    onDownload(driveId);
                    setHelp(false);
                    setToast("Preparing your download… it starts by itself in a few seconds.");
                  }}
                >
                  <i className="fa-solid fa-download"></i> Download PDF
                </button>
              ) : null}
            </div>
            <p className="dr-note">After opening it once in Google Drive, the reader here usually works again for every novel.</p>
          </div>
        </>
      ) : null}

      {notes ? (
        <>
          <div className="dr-sheet-bg" onClick={closeNotes} />
          <div className="dr-sheet dr-notes" role="dialog" aria-label="My notes">
            <div className="dr-notes-head">
              <h3>My notes</h3>
              <button className="dr-btn" onClick={closeNotes} aria-label="Close notes">
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
            <label className="dr-notes-page">
              <span>I&apos;m on page</span>
              <input type="number" inputMode="numeric" min={1} max={totalPages || undefined} placeholder="—" value={notePage} onChange={(e) => editNote(noteText, e.target.value.replace(/\D/g, "").slice(0, 5))} />
              {totalPages ? <small>of {totalPages}</small> : null}
            </label>
            <textarea value={noteText} onChange={(e) => editNote(e.target.value, notePage)} maxLength={5000} dir="auto" rows={7} placeholder="Write anything: where you stopped, a favourite line, a character's name…" aria-label="Note" />
            <p className="dr-note">
              {noteState === "saving" ? "Saving…" : noteState === "saved" ? "Saved ✓ — it stays with this novel." : noteState === "offline" ? "Saved on this phone. It will reach your account when you are online." : "Saved automatically, only you can see it."}
            </p>
          </div>
        </>
      ) : null}
      {toast && visible ? (
        <div className="dr-toast" role="status" onClick={() => setToast("")}>
          {toast}
        </div>
      ) : null}

      {sheet ? (
        <>
          <div className="dr-sheet-bg" onClick={() => setSheet(false)} />
          <div className="dr-sheet" role="dialog" aria-label="Reading settings">
            <h4>Theme</h4>
            <div className="dr-row">
              {THEMES.map((t) => (
                <button key={t.k} className={`dr-chip${prefs.theme === t.k ? " is-on" : ""}`} onClick={() => update({ theme: t.k })}>
                  <span className="dr-sw" style={{ background: t.sw }} />
                  {t.label}
                </button>
              ))}
            </div>
            <h4>Brightness</h4>
            <div className="dr-range">
              <i className="fa-regular fa-sun"></i>
              <input type="range" min={0.4} max={1} step={0.05} value={prefs.brightness} onChange={(e) => update({ brightness: +e.target.value })} aria-label="Brightness" />
              <i className="fa-solid fa-sun"></i>
            </div>
            <div className="dr-row">
              {onDownload ? (
                <button
                  className="dr-chip"
                  onClick={() => {
                    onDownload(driveId);
                    setSheet(false);
                    setToast("Preparing your download… it starts by itself in a few seconds.");
                  }}
                >
                  <i className="fa-solid fa-download"></i>
                  {multi ? `Download ${items[part]?.label}` : "Download PDF"}
                </button>
              ) : null}
            </div>
            <h4>Tips</h4>
            <ul className="dr-tips">
              <li>Jump to a page: tap the page number at the bottom of the novel and type the page.</li>
              <li>Zoom: pinch with two fingers, or use + / − at the bottom.</li>
              <li>Tap the eye button to hide this bar while reading.</li>
            </ul>
          </div>
        </>
      ) : null}
    </div>
  );
}
