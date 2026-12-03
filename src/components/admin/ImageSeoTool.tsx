"use client";
import { useEffect, useRef, useState } from "react";

type Stats = { total: number; missing: number; done: number; failed: number; pending: number; ready?: boolean; model?: string };
type Row = { id: number; img: string; alt: string; caption: string; error: string };

/** Bulk AI text for older images: small batches in a loop, with progress and a Stop button. */
export default function ImageSeoTool() {
  const [st, setSt] = useState<Stats | null>(null);
  const [run, setRun] = useState<"" | "missing" | "all" | "failed">("");
  const [log, setLog] = useState<Row[]>([]);
  const [left, setLeft] = useState(0);
  const [doneNow, setDoneNow] = useState(0);
  const [msg, setMsg] = useState("");
  const stop = useRef(false);

  const load = () =>
    fetch("/api/admin/image-seo/", { cache: "no-store" })
      .then((r) => r.json())
      .then(setSt)
      .catch(() => {});
  useEffect(() => {
    void load();
  }, []);

  const start = async (mode: "missing" | "all" | "failed") => {
    if (mode === "all" && !confirm("Write new AI text for ALL images? This replaces the alt text, captions and descriptions they have now.")) return;
    stop.current = false;
    setRun(mode);
    setLog([]);
    setDoneNow(0);
    setMsg("");
    let after = 0;
    let fails = 0;
    for (;;) {
      if (stop.current) {
        setMsg("Stopped. Press the button again to continue where it stopped.");
        break;
      }
      const d = await fetch("/api/admin/image-seo/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, after, size: 3 }) })
        .then((r) => r.json())
        .catch(() => null);
      if (!d || d.error) {
        if (++fails >= 3) {
          setMsg(d?.error || "Connection problem. Try again.");
          break;
        }
        await new Promise((ok) => setTimeout(ok, 3000));
        continue;
      }
      fails = 0;
      after = d.next;
      setSt((s) => ({ ...s, ...d.stats }));
      setLog((l) => [...d.results, ...l].slice(0, 60));
      setDoneNow((n) => n + d.results.length);
      setLeft(d.remaining);
      if (!d.results.length || !d.remaining) {
        setMsg("All done ✓");
        break;
      }
    }
    setRun("");
    void load();
  };

  const pct = st && st.total ? Math.round((st.done / st.total) * 100) : 0;
  return (
    <div className="a-card">
      <h3>
        <i className="fa-solid fa-wand-magic-sparkles"></i> Image SEO (AI)
      </h3>
      <p className="a-muted" style={{ marginTop: 0 }}>
        OpenAI looks at each image and writes its alt text, title, caption and description, knowing which novel, writer or category it belongs to. New uploads get this automatically a few seconds after upload. Use this page for images uploaded before.
      </p>
      {st && !st.ready ? <div className="iseo-warn">OPENAI_API_KEY is not set in the server&apos;s .env file, so AI cannot run.</div> : null}
      {st ? (
        <>
          <div className="a-grid a-g4 iseo-stats" style={{ margin: "12px 0" }}>
            <div className="a-stat">
              <b>{st.total}</b>
              <span>Site images</span>
            </div>
            <div className="a-stat">
              <b>{st.done}</b>
              <span>Have AI text</span>
            </div>
            <div className="a-stat">
              <b>{st.missing}</b>
              <span>Missing</span>
            </div>
            <div className="a-stat">
              <b>{st.failed}</b>
              <span>Failed</span>
            </div>
          </div>
          <div className="iseo-bar" aria-label={`${pct}% done`}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <p className="a-muted" style={{ fontSize: ".8rem" }}>
            Model: {st.model} · about Rs 0.15 per image · 3 images at a time
          </p>
        </>
      ) : (
        <p className="a-muted">Loading…</p>
      )}

      <div className="a-row" style={{ gap: 8, flexWrap: "wrap" }}>
        {run ? (
          <button type="button" className="a-btn a-btn-d" onClick={() => (stop.current = true)}>
            <i className="fa-solid fa-stop"></i> Stop
          </button>
        ) : (
          <>
            <button type="button" className="a-btn a-btn-p" onClick={() => start("missing")} disabled={!st?.ready || !st?.missing}>
              <i className="fa-solid fa-wand-magic-sparkles"></i> Write for missing images ({st?.missing ?? 0})
            </button>
            <button type="button" className="a-btn a-btn-g" onClick={() => start("failed")} disabled={!st?.ready || !st?.failed}>
              <i className="fa-solid fa-rotate"></i> Retry failed ({st?.failed ?? 0})
            </button>
            <button type="button" className="a-btn a-btn-g" onClick={() => start("all")} disabled={!st?.ready || !st?.total}>
              Redo all images
            </button>
          </>
        )}
      </div>
      {run ? (
        <p style={{ marginTop: 10 }}>
          <i className="fa-solid fa-spinner fa-spin"></i> Working… {doneNow} done{left ? `, ${left} left` : ""}. You can leave this page open; it keeps going.
        </p>
      ) : null}
      {msg ? <p style={{ marginTop: 10, fontWeight: 600 }}>{msg}</p> : null}

      {log.length ? (
        <div className="iseo-log">
          {log.map((r) => (
            <div key={`${r.id}-${r.alt}`} className={`iseo-row${r.error ? " err" : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.img} alt="" />
              <div>
                <b>{r.error ? "Failed" : r.alt}</b>
                <small>{r.error || r.caption}</small>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
