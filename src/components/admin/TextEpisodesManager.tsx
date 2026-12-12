"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ChapterRow, ChapterStatus } from "@/lib/chapters";
import { countWords } from "@/lib/textBlocks";

type Draft = { id: number; title: string; body: string; status: ChapterStatus; at: string };
type Res<T> = T & { ok: boolean; error?: string };

/** Text episodes API (not a server action: saving never resets the novel form). Admin or Writer Studio. */
async function api<T>(endpoint: string, op: string, data: Record<string, unknown>): Promise<Res<T>> {
  try {
    const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...data }) });
    return await r.json();
  } catch {
    return { ok: false, error: "Network error — nothing was saved. Try again." } as Res<T>;
  }
}

const URDU_FONT = '"Jameel Noori Nastaleeq","JameelNooriNastaleeq","Noto Nastaliq Urdu","Noto Naskh Arabic",serif';
const DAY = 86_400_000;
const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// ── time helpers (the admin's own time zone) ──
const pad = (n: number) => String(n).padStart(2, "0");
/** Date → value for <input type="datetime-local"> */
const toInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const fromInput = (v: string) => (v ? new Date(v) : null);
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

/** A good default for the next release: after the last scheduled one (same gap), else tomorrow 8 PM. */
function suggestNext(rows: ChapterRow[]): Date {
  const t = rows.filter((r) => r.status === "scheduled" && r.at).map((r) => +new Date(r.at!)).sort((a, b) => a - b);
  if (t.length) {
    const gap = t.length > 1 ? Math.max(3_600_000, t[t.length - 1] - t[t.length - 2]) : DAY;
    return new Date(t[t.length - 1] + gap);
  }
  const d = new Date(Date.now() + DAY);
  d.setHours(20, 0, 0, 0);
  return d;
}

interface Plan {
  start: string; // datetime-local
  mode: "every" | "days";
  every: number; // days
  days: number[]; // 0..6 for mode "days"
}
const planFor = (rows: ChapterRow[]): Plan => {
  const s = suggestNext(rows);
  return { start: toInput(s), mode: "every", every: 1, days: [s.getDay()] };
};

/** Release times for `n` episodes following the plan. */
function planTimes(p: Plan, n: number): Date[] {
  const first = fromInput(p.start);
  if (!first || isNaN(+first)) return [];
  const out: Date[] = [];
  if (p.mode === "every") {
    for (let i = 0; i < n; i++) out.push(new Date(+first + i * Math.max(1, p.every) * DAY));
  } else {
    const days = p.days.length ? p.days : [first.getDay()];
    const d = new Date(first);
    for (let guard = 0; out.length < n && guard < n * 8 + 14; guard++) {
      if (days.includes(d.getDay()) && +d >= +first) out.push(new Date(d));
      d.setDate(d.getDate() + 1);
    }
  }
  return out;
}

function SchedulePicker({ plan, setPlan, count }: { plan: Plan; setPlan: (p: Plan) => void; count: number }) {
  const times = planTimes(plan, count);
  const past = times.length && +times[0] < Date.now();
  return (
    <div className="te-plan">
      <div className="te-plan-grid">
        <label>
          <span>First one goes live</span>
          <input type="datetime-local" value={plan.start} onChange={(e) => setPlan({ ...plan, start: e.target.value })} />
        </label>
        <label>
          <span>Then</span>
          <select value={plan.mode === "days" ? "days" : String(plan.every)} onChange={(e) => (e.target.value === "days" ? setPlan({ ...plan, mode: "days" }) : setPlan({ ...plan, mode: "every", every: +e.target.value }))}>
            <option value="1">One every day</option>
            <option value="2">One every 2 days</option>
            <option value="3">One every 3 days</option>
            <option value="7">One every week</option>
            <option value="days">On the days I pick</option>
          </select>
        </label>
      </div>
      {plan.mode === "days" ? (
        <div className="te-days" role="group" aria-label="Release days">
          {WEEK.map((d, i) => (
            <button key={d} type="button" className={plan.days.includes(i) ? "on" : ""} aria-pressed={plan.days.includes(i)} onClick={() => setPlan({ ...plan, days: plan.days.includes(i) ? plan.days.filter((x) => x !== i) : [...plan.days, i].sort() })}>
              {d}
            </button>
          ))}
        </div>
      ) : null}
      {past ? <p className="te-warn">The first time is in the past, so those episodes will go live straight away.</p> : null}
      {times.length ? (
        <ol className="te-times">
          {times.slice(0, 5).map((t, i) => (
            <li key={i}>{when(t.toISOString())}</li>
          ))}
          {times.length > 5 ? <li className="a-muted">…last one {when(times[times.length - 1].toISOString())}</li> : null}
        </ol>
      ) : null}
    </div>
  );
}

// ── "Add many": split pasted text into episodes ──
const NUM = "[0-9۰-۹٠-٩]+";
const HEAD = new RegExp(`^\\s*#{0,3}\\s*(?:قسط|ایپی\\s?سوڈ|episode|ep\\.?|part|chapter|باب)\\s*(?:نمبر|no\\.?|#)?\\s*[:\\-–]?\\s*${NUM}(?![0-9۰-۹٠-٩]).{0,50}$`, "i");
const SEP = /^\s*(?:={3,}|-{5,}|_{5,})\s*$/;

function splitEpisodes(text: string): { title: string; body: string }[] {
  const out: { title: string; body: string }[] = [];
  let cur: { title: string; lines: string[] } = { title: "", lines: [] };
  const push = () => {
    const body = cur.lines.join("\n").trim();
    if (body && countWords(body) > 3) out.push({ title: cur.title, body });
  };
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (line.length < 70 && (HEAD.test(line) || SEP.test(line))) {
      push();
      cur = { title: SEP.test(line) ? "" : line.replace(/^\s*#+\s*/, "").trim(), lines: [] };
    } else cur.lines.push(line);
  }
  push();
  return out;
}

type Item = { title: string; body: string; words: number };

/**
 * Text episodes of a novel in "Online reader" mode. Each episode is saved on its own
 * (no need to press Update on the novel). Episodes can be live, drafts, or scheduled:
 * a scheduled episode goes live by itself at its time.
 */
export default function TextEpisodesManager({
  postId,
  initial,
  endpoint = "/api/admin/chapters/",
  writer = false,
}: {
  postId: number;
  initial: ChapterRow[];
  endpoint?: string;
  /** Writer Studio: episodes that were ever live can't be deleted (only moved to draft). */
  writer?: boolean;
}) {
  const call = <T,>(op: string, data: Record<string, unknown>) => api<T>(endpoint, op, data);
  const [rows, setRows] = useState(initial);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [many, setMany] = useState<{ text: string; items: Item[]; status: "published" | "draft" | "scheduled"; plan: Plan } | null>(null);
  const [bulk, setBulk] = useState<Plan | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [note, setNote] = useState("");
  const [mounted, setMounted] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setMounted(true), []);

  const live = rows.filter((r) => r.status === "published").length;
  const sched = rows.filter((r) => r.status === "scheduled").sort((a, b) => +new Date(a.at!) - +new Date(b.at!));
  const drafts = rows.length - live - sched.length;
  const nextUp = sched[0];
  const numOf = useMemo(() => new Map(rows.map((r, i) => [r.id, i + 1])), [rows]);

  const done = (r: Res<{ rows?: ChapterRow[] }>, ok?: string) => {
    if (!r.ok) {
      alert(r.error || "Not saved.");
      return false;
    }
    if (r.rows) setRows(r.rows);
    if (ok) {
      setNote(ok);
      window.setTimeout(() => setNote((n) => (n === ok ? "" : n)), 4000);
    }
    return true;
  };

  const open = async (r?: ChapterRow) => {
    setMsg("");
    if (!r) return setEdit({ id: 0, title: `Episode ${rows.length + 1}`, body: "", status: "published", at: toInput(suggestNext(rows)) });
    setBusy(true);
    const res = await call<{ chapter: { title: string; body: string; status: ChapterStatus; at: string | null } | null }>("get", { id: r.id }).finally(() => setBusy(false));
    if (res.chapter) setEdit({ id: r.id, ...res.chapter, at: res.chapter.at ? toInput(new Date(res.chapter.at)) : toInput(suggestNext(rows)) });
    else alert(res.error || "Could not open this episode.");
  };

  const save = async (next: boolean) => {
    if (!edit) return;
    const at = edit.status === "scheduled" ? fromInput(edit.at) : null;
    if (edit.status === "scheduled" && (!at || isNaN(+at))) return setMsg("Pick the date and time it should go live.");
    setBusy(true);
    setMsg("");
    const res = await call<{ rows: ChapterRow[] }>("save", { ...edit, at: at?.toISOString(), postId }).finally(() => setBusy(false));
    if (!res.ok) return setMsg(res.error || "Not saved.");
    setRows(res.rows);
    if (next) {
      // the next one follows the same pattern: scheduled after this one, or live/draft like this one
      const nextAt = edit.status === "scheduled" ? toInput(suggestNext(res.rows)) : edit.at;
      setEdit({ id: 0, title: `Episode ${res.rows.length + 1}`, body: "", status: edit.status, at: nextAt });
    } else setEdit(null);
  };

  const move = async (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const ids = rows.map((r) => r.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    done(await call<{ rows: ChapterRow[] }>("order", { postId, ids }));
  };

  const runBulk = async (action: "publish" | "draft" | "delete" | "schedule", times?: Date[]) => {
    const ids = rows.filter((r) => sel.includes(r.id)).map((r) => r.id); // top-to-bottom order
    if (!ids.length) return;
    if (action === "delete" && !confirm(`Delete ${ids.length} episode(s) for ever? This cannot be undone.`)) return;
    setBusy(true);
    const res = await call<{ rows: ChapterRow[] }>("bulk", { postId, action, ids, times: times?.map((t) => t.toISOString()) }).finally(() => setBusy(false));
    const label = { publish: "are live now", draft: "are drafts now", delete: "were deleted", schedule: "are scheduled" }[action];
    if (done(res, `${ids.length} episode(s) ${label}.`)) {
      setSel([]);
      setBulk(null);
    }
  };

  // ── add many ──
  const startMany = () => setMany({ text: "", items: [], status: "published", plan: planFor(rows) });
  const readFiles = async (files: FileList | null) => {
    if (!files?.length || !many) return;
    const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const items: Item[] = [];
    for (const f of list) {
      const body = (await f.text()).replace(/^﻿/, "").trim();
      if (body) items.push({ title: f.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim(), body, words: countWords(body) });
    }
    setMany({ ...many, items: [...many.items, ...items] });
    if (fileRef.current) fileRef.current.value = "";
  };
  const splitPasted = () => {
    if (!many) return;
    const parts = splitEpisodes(many.text).map((p) => ({ ...p, words: countWords(p.body) }));
    setMany({ ...many, items: [...many.items, ...parts], text: "" });
  };
  const saveMany = async () => {
    if (!many?.items.length) return;
    const times = many.status === "scheduled" ? planTimes(many.plan, many.items.length) : [];
    if (many.status === "scheduled" && times.length < many.items.length) return alert("Pick when the first episode should go live.");
    const base = rows.length;
    const items = many.items.map((it, i) => ({ title: it.title || `Episode ${base + i + 1}`, body: it.body, status: many.status, at: times[i]?.toISOString() }));
    setBusy(true);
    const res = await call<{ rows: ChapterRow[]; added: number }>("add-many", { postId, items }).finally(() => setBusy(false));
    if (done(res, `${res.added} episode(s) added.`)) setMany(null);
  };

  const words = edit ? countWords(edit.body) : 0;
  const stop = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault();
  };
  const allOn = rows.length > 0 && sel.length === rows.length;
  const portal = (el: React.ReactNode) => (mounted ? createPortal(el, document.querySelector(".adm") || document.body) : null);

  return (
    <div className="a-field te">
      <div className="te-top">
        <label>Text episodes ({rows.length})</label>
        <span className="te-sum">
          {live} live{sched.length ? `, ${sched.length} scheduled` : ""}
          {drafts ? `, ${drafts} draft${drafts > 1 ? "s" : ""}` : ""}
        </span>
      </div>
      {nextUp ? (
        <p className="te-next">
          <i className="fa-regular fa-clock"></i> Next to go live: <b>episode {numOf.get(nextUp.id)}</b> on {when(nextUp.at!)}. It goes live by itself — nothing else to do.
        </p>
      ) : null}

      <div className="te-actions">
        <button type="button" className="a-btn a-btn-p a-btn-sm" onClick={() => open()}>
          <i className="fa-solid fa-plus"></i> Add episode
        </button>
        <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={startMany}>
          <i className="fa-solid fa-layer-group"></i> Add many at once
        </button>
        {note ? <span className="te-ok">{note}</span> : null}
      </div>

      {rows.length ? (
        <>
          {sel.length ? (
            <div className="te-bulk" role="toolbar" aria-label="Selected episodes">
              <b>{sel.length} selected</b>
              <button type="button" className="a-btn a-btn-g a-btn-xs" disabled={busy} onClick={() => setBulk(planFor(rows))}>
                <i className="fa-regular fa-clock"></i> Schedule
              </button>
              <button type="button" className="a-btn a-btn-g a-btn-xs" disabled={busy} onClick={() => runBulk("publish")}>
                <i className="fa-solid fa-bolt"></i> Live now
              </button>
              <button type="button" className="a-btn a-btn-g a-btn-xs" disabled={busy} onClick={() => runBulk("draft")}>
                <i className="fa-solid fa-eye-slash"></i> Draft
              </button>
              {!writer || sel.every((id) => !rows.find((r) => r.id === id)?.live) ? (
                <button type="button" className="a-btn a-btn-d a-btn-xs" disabled={busy} onClick={() => runBulk("delete")}>
                  <i className="fa-solid fa-trash-can"></i> Delete
                </button>
              ) : null}
              <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => setSel([])}>
                Clear
              </button>
            </div>
          ) : null}
          <div className="a-table-wrap te-table">
            <table className="a-table">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>
                    <input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? [] : rows.map((r) => r.id))} aria-label="Select all episodes" />
                  </th>
                  <th style={{ width: 30 }}>#</th>
                  <th>Episode</th>
                  <th style={{ textAlign: "right" }}>Order / edit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} className={sel.includes(r.id) ? "te-sel" : ""}>
                    <td>
                      <input type="checkbox" checked={sel.includes(r.id)} onChange={() => setSel((s) => (s.includes(r.id) ? s.filter((x) => x !== r.id) : [...s, r.id]))} aria-label={`Select episode ${i + 1}`} />
                    </td>
                    <td>
                      <b>{i + 1}</b>
                    </td>
                    <td>
                      <button type="button" className="te-name" onClick={() => open(r)} disabled={busy} dir="auto">
                        {r.title || `Episode ${i + 1}`}
                      </button>
                      <div className="te-meta">
                        {r.status === "published" ? (
                          <span className="a-pill ok">Live</span>
                        ) : r.status === "scheduled" ? (
                          <span className="a-pill info">
                            <i className="fa-regular fa-clock"></i> {r.at ? when(r.at) : "Scheduled"}
                          </span>
                        ) : (
                          <span className="a-pill warn">Draft</span>
                        )}
                        <span>{r.words.toLocaleString()} words</span>
                      </div>
                    </td>
                    <td className="te-btns">
                      <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => move(i, -1)} disabled={i === 0} title="Move up" aria-label="Move up">
                        <i className="fa-solid fa-arrow-up"></i>
                      </button>
                      <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => move(i, 1)} disabled={i === rows.length - 1} title="Move down" aria-label="Move down">
                        <i className="fa-solid fa-arrow-down"></i>
                      </button>
                      <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => open(r)} disabled={busy} title="Edit" aria-label="Edit">
                        <i className="fa-solid fa-pen-to-square"></i>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small className="a-muted te-tip">Tick episodes to schedule, publish, hide or delete many at once.</small>
        </>
      ) : (
        <p className="a-muted" style={{ fontSize: ".85rem", margin: "10px 0 0" }}>
          No episodes yet. Add them one by one, or paste a whole set with “Add many at once”.
        </p>
      )}

      {/* ── one episode ── */}
      {edit
        ? portal(
            <div className="a-modal-bg" onKeyDown={stop}>
              <div className="a-modal te-modal">
                <div className="a-modal-head">
                  <b>{edit.id ? `Edit episode ${numOf.get(edit.id) ?? ""}` : `New episode (${rows.length + 1})`}</b>
                  <span className="a-sp" />
                  <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={() => (edit.body && !confirm("Close without saving?") ? null : setEdit(null))} aria-label="Close">
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
                <div className="a-modal-body te-body">
                  <div className="te-line">
                    <input type="text" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="Episode 1 / قسط نمبر 1" maxLength={140} aria-label="Episode title" />
                    <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as ChapterStatus })} aria-label="When readers see it">
                      <option value="published">Live now</option>
                      <option value="scheduled">Schedule for later</option>
                      <option value="draft">Draft (hidden)</option>
                    </select>
                    {edit.status === "scheduled" ? <input type="datetime-local" value={edit.at} onChange={(e) => setEdit({ ...edit, at: e.target.value })} aria-label="Goes live at" /> : null}
                  </div>
                  <textarea
                    value={edit.body}
                    onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                    dir="rtl"
                    lang="ur"
                    placeholder="یہاں قسط کا متن پیسٹ کریں…"
                    style={{ fontFamily: URDU_FONT }}
                    aria-label="Episode text"
                  />
                  <small className="a-muted">
                    {words.toLocaleString()} words. Each line is a paragraph. A line with only <b>***</b> is a scene break; <b>## text</b> is a heading.
                  </small>
                  {msg ? <p style={{ color: "var(--a-red)", margin: 0 }}>{msg}</p> : null}
                  <div className="a-row" style={{ gap: 8 }}>
                    <button type="button" className="a-btn a-btn-p" disabled={busy} onClick={() => save(false)}>
                      <i className="fa-solid fa-floppy-disk"></i> {busy ? "Saving…" : edit.status === "scheduled" ? "Save and schedule" : "Save episode"}
                    </button>
                    {!edit.id ? (
                      <button type="button" className="a-btn a-btn-g" disabled={busy} onClick={() => save(true)}>
                        <i className="fa-solid fa-plus"></i> Save and add next
                      </button>
                    ) : writer && rows.find((r) => r.id === edit.id)?.live ? (
                      <small className="a-muted te-del">Live episodes can&apos;t be deleted. Choose Draft to hide it.</small>
                    ) : (
                      <button
                        type="button"
                        className="a-btn a-btn-d te-del"
                        disabled={busy}
                        onClick={async () => {
                          if (!confirm(`Delete “${edit.title}” for ever? This cannot be undone.`)) return;
                          const res = await call<{ rows: ChapterRow[] }>("delete", { id: edit.id, postId });
                          if (done(res, "Episode deleted.")) setEdit(null);
                        }}
                      >
                        <i className="fa-solid fa-trash-can"></i> Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>,
          )
        : null}

      {/* ── add many ── */}
      {many
        ? portal(
            <div className="a-modal-bg" onKeyDown={stop}>
              <div className="a-modal te-modal">
                <div className="a-modal-head">
                  <b>Add many episodes</b>
                  <span className="a-sp" />
                  <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={() => ((many.items.length || many.text) && !confirm("Close without adding?") ? null : setMany(null))} aria-label="Close">
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
                <div className="a-modal-body te-body">
                  <p className="a-muted te-help">
                    Paste several episodes together. A new episode starts at a heading line such as <b>قسط نمبر 5</b>, <b>Episode 5</b> or <b>Part 5</b>, or at a line of <b>===</b>. Or pick .txt files (one file = one episode).
                  </p>
                  <textarea
                    className="te-paste"
                    value={many.text}
                    onChange={(e) => setMany({ ...many, text: e.target.value })}
                    dir="rtl"
                    lang="ur"
                    placeholder={"قسط نمبر 1\n…متن…\n\nقسط نمبر 2\n…متن…"}
                    style={{ fontFamily: URDU_FONT }}
                    aria-label="Pasted episodes"
                  />
                  <div className="a-row" style={{ gap: 8 }}>
                    <button type="button" className="a-btn a-btn-p a-btn-sm" disabled={!many.text.trim()} onClick={splitPasted}>
                      <i className="fa-solid fa-scissors"></i> Split into episodes
                    </button>
                    <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={() => fileRef.current?.click()}>
                      <i className="fa-solid fa-file-lines"></i> Pick .txt files
                    </button>
                    <input ref={fileRef} type="file" accept=".txt,text/plain" multiple hidden onChange={(e) => readFiles(e.target.files)} />
                  </div>

                  {many.items.length ? (
                    <>
                      <ol className="te-items">
                        {many.items.map((it, i) => (
                          <li key={i}>
                            <span className="te-n">{rows.length + i + 1}</span>
                            <input
                              type="text"
                              value={it.title}
                              placeholder={`Episode ${rows.length + i + 1}`}
                              dir="auto"
                              maxLength={140}
                              onChange={(e) => setMany({ ...many, items: many.items.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })}
                              aria-label={`Title of episode ${rows.length + i + 1}`}
                            />
                            <small>{it.words.toLocaleString()} words</small>
                            <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => setMany({ ...many, items: many.items.filter((_, j) => j !== i) })} aria-label="Remove">
                              <i className="fa-solid fa-xmark"></i>
                            </button>
                          </li>
                        ))}
                      </ol>
                      <div className="te-when" role="radiogroup" aria-label="When readers see them">
                        {(
                          [
                            ["published", "Live now"],
                            ["scheduled", "Schedule"],
                            ["draft", "Save as drafts"],
                          ] as const
                        ).map(([k, l]) => (
                          <label key={k} className={many.status === k ? "on" : ""}>
                            <input type="radio" name="te-when" checked={many.status === k} onChange={() => setMany({ ...many, status: k })} /> {l}
                          </label>
                        ))}
                      </div>
                      {many.status === "scheduled" ? <SchedulePicker plan={many.plan} setPlan={(p) => setMany({ ...many, plan: p })} count={many.items.length} /> : null}
                      <div className="a-row" style={{ gap: 8 }}>
                        <button type="button" className="a-btn a-btn-p" disabled={busy} onClick={saveMany}>
                          <i className="fa-solid fa-floppy-disk"></i> {busy ? "Adding…" : `Add ${many.items.length} episode${many.items.length > 1 ? "s" : ""}`}
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            </div>,
          )
        : null}

      {/* ── schedule the ticked episodes ── */}
      {bulk
        ? portal(
            <div className="a-modal-bg" onKeyDown={stop}>
              <div className="a-modal te-modal te-modal-sm">
                <div className="a-modal-head">
                  <b>Schedule {sel.length} episode(s)</b>
                  <span className="a-sp" />
                  <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={() => setBulk(null)} aria-label="Close">
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
                <div className="a-modal-body te-body">
                  <p className="a-muted te-help">They go live one after another in list order, by themselves.</p>
                  <SchedulePicker plan={bulk} setPlan={setBulk} count={sel.length} />
                  <div className="a-row" style={{ gap: 8 }}>
                    <button type="button" className="a-btn a-btn-p" disabled={busy} onClick={() => runBulk("schedule", planTimes(bulk, sel.length))}>
                      <i className="fa-regular fa-clock"></i> {busy ? "Saving…" : "Schedule"}
                    </button>
                  </div>
                </div>
              </div>
            </div>,
          )
        : null}
    </div>
  );
}
