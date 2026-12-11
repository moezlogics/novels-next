"use client";
import { useEffect, useRef, useState } from "react";

type Stats = { writers: { total: number; done: number }; novels: { total: number; done: number }; ready: boolean };
type Row = { id: number; name: string; found: string[]; error: string };

const LABEL: Record<string, string> = {
  alternateName: "other names",
  gender: "gender",
  birthDate: "birth date",
  birthPlace: "birth place",
  nationality: "nationality",
  homeLocation: "city",
  alumniOf: "education",
  award: "awards",
  knowsLanguage: "languages",
  jobTitle: "job title",
  sameAs: "social links",
  characters: "characters",
  setting: "places",
  keywords: "themes",
  audience: "audience",
};

/** Reads facts from writer bios and novel descriptions for schema.org, in small batches. */
export default function FactsTool() {
  const [st, setSt] = useState<Stats | null>(null);
  const [run, setRun] = useState("");
  const [log, setLog] = useState<Row[]>([]);
  const [msg, setMsg] = useState("");
  const stop = useRef(false);

  const load = () =>
    fetch("/api/admin/facts/", { cache: "no-store" })
      .then((r) => r.json())
      .then(setSt)
      .catch(() => {});
  useEffect(() => {
    void load();
  }, []);

  const start = async (kind: "writers" | "novels", mode: "missing" | "all") => {
    if (mode === "all" && !confirm(`Read the facts again for ALL ${kind}?`)) return;
    stop.current = false;
    setRun(`${kind}-${mode}`);
    setLog([]);
    setMsg("");
    let after = 0;
    for (;;) {
      if (stop.current) {
        setMsg("Stopped.");
        break;
      }
      const d = await fetch("/api/admin/facts/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, mode, after, size: 4 }) })
        .then((r) => r.json())
        .catch(() => null);
      if (!d || d.error) {
        setMsg(d?.error || "Connection problem. Try again.");
        break;
      }
      after = d.next;
      setSt(d.stats);
      setLog((l) => [...d.results, ...l].slice(0, 80));
      if (d.done) {
        setMsg("All done ✓");
        break;
      }
    }
    setRun("");
  };

  const box = (kind: "writers" | "novels", title: string, help: string) => {
    const t = st?.[kind];
    const missing = t ? t.total - t.done : 0;
    return (
      <div className="a-card">
        <h3>{title}</h3>
        <p className="a-muted" style={{ marginTop: 0, fontSize: ".85rem" }}>
          {help}
        </p>
        <p style={{ fontWeight: 600 }}>{t ? `${t.done} of ${t.total} done · ${missing} left` : "Loading…"}</p>
        <div className="a-row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="a-btn a-btn-p" disabled={!!run || !st?.ready || !missing} onClick={() => start(kind, "missing")}>
            <i className="fa-solid fa-wand-magic-sparkles"></i> Read missing ({missing})
          </button>
          <button type="button" className="a-btn a-btn-g" disabled={!!run || !st?.ready || !t?.total} onClick={() => start(kind, "all")}>
            Read all again
          </button>
          {run.startsWith(kind) ? (
            <button type="button" className="a-btn a-btn-d" onClick={() => (stop.current = true)}>
              Stop
            </button>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="a-card">
        <h3>
          <i className="fa-solid fa-code"></i> Schema data (AI)
        </h3>
        <p className="a-muted" style={{ marginTop: 0 }}>
          Google understands writers and novels better with structured data (schema.org). The site builds it automatically from what you write: a writer&apos;s bio gives birth date, city, education, awards and social links; a novel&apos;s description gives its main characters, places and themes. The AI only copies facts that are written there; it never guesses. Saving a writer or novel does this by itself. Use this page for the ones saved before.
        </p>
        {st && !st.ready ? <div className="iseo-warn">OPENAI_API_KEY is not set, so only social links are read.</div> : null}
      </div>
      <div className="a-grid a-g2">
        {box("writers", "Writers (Person)", "From the full biography and short bio.")}
        {box("novels", "Novels (Book)", "From the novel description.")}
      </div>
      {run ? (
        <p>
          <i className="fa-solid fa-spinner fa-spin"></i> Working…
        </p>
      ) : null}
      {msg ? <p style={{ fontWeight: 600 }}>{msg}</p> : null}
      {log.length ? (
        <div className="a-card iseo-log">
          {log.map((r) => (
            <div key={`${r.id}-${r.name}`} className={`iseo-row${r.error ? " err" : ""}`}>
              <div>
                <b>{r.name}</b>
                <small>{r.error ? `Failed: ${r.error}` : r.found.length ? `Found: ${r.found.map((k) => LABEL[k] || k).join(", ")}` : "No extra facts written in the text"}</small>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
