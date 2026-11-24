"use client";
import { useEffect, useRef, useState } from "react";

type N = { id: number; title: string; img: string; live?: boolean };
const MAX = 4;

/**
 * Novel editor: choose up to 4 "Related Novels" by hand (search published novels).
 * Empty = chosen automatically. Fewer than 4 = the rest is filled automatically.
 */
export default function RelatedPicker({ selected, currentId }: { selected: number[]; currentId?: number }) {
  const [sel, setSel] = useState<N[]>([]);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<N[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // show the saved picks with their titles (once)
  const initial = selected.join(",");
  useEffect(() => {
    if (!initial) return;
    const ids = initial.split(",").map(Number);
    fetch(`/api/admin/novels/?ids=${initial}`)
      .then((r) => r.json())
      .then((d: { items: N[] }) => {
        const by = new Map(d.items.map((x) => [x.id, x]));
        setSel(ids.map((id) => by.get(id)).filter(Boolean) as N[]);
      })
      .catch(() => {});
  }, [initial]);

  // search as you type
  useEffect(() => {
    if (!open) return;
    setBusy(true);
    const t = setTimeout(() => {
      fetch(`/api/admin/novels/?q=${encodeURIComponent(q)}&not=${currentId || 0}`)
        .then((r) => r.json())
        .then((d: { items: N[] }) => setRes(d.items || []))
        .catch(() => setRes([]))
        .finally(() => setBusy(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, open, currentId]);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const add = (n: N) => {
    setSel((s) => (s.length >= MAX || s.some((x) => x.id === n.id) ? s : [...s, n]));
    setQ("");
  };
  const move = (i: number, d: number) =>
    setSel((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const n = [...s];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const list = res.filter((r) => !sel.some((x) => x.id === r.id));

  return (
    <div className="a-field rel-pick" ref={box}>
      <label>
        Related Novels <span className="a-muted">({sel.length}/{MAX})</span>
      </label>
      <input type="hidden" name="related_ids" value={sel.map((x) => x.id).join(",")} />
      {sel.length ? (
        <div className="rel-pick-sel">
          {sel.map((n, i) => (
            <div key={n.id} className="rel-pick-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {n.img ? <img src={n.img} alt="" /> : <span className="rel-pick-ph" />}
              <span className="rel-pick-t">
                {n.title}
                {n.live === false ? <em> (not published — will be skipped)</em> : null}
              </span>
              <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                ↑
              </button>
              <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => move(i, 1)} disabled={i === sel.length - 1} aria-label="Move down">
                ↓
              </button>
              <button type="button" className="a-btn a-btn-d a-btn-xs" onClick={() => setSel((s) => s.filter((x) => x.id !== n.id))} aria-label="Remove">
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {sel.length < MAX ? (
        <div className="rel-pick-search">
          <input type="search" placeholder="Search a published novel to add…" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setOpen(true)} />
          {open ? (
            <div className="rel-pick-drop">
              {busy && !list.length ? (
                <div className="rel-pick-empty">Searching…</div>
              ) : list.length ? (
                list.map((n) => (
                  <button type="button" key={n.id} onClick={() => add(n)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {n.img ? <img src={n.img} alt="" /> : <span className="rel-pick-ph" />}
                    <span>{n.title}</span>
                    <i className="fa-solid fa-plus"></i>
                  </button>
                ))
              ) : (
                <div className="rel-pick-empty">No published novel found.</div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
      <small>Leave empty and the site picks related novels by itself. Pick fewer than 4 and the rest is filled automatically.</small>
    </div>
  );
}
