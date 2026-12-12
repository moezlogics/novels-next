"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ChapterRow } from "@/lib/chapters";
import { countWords } from "@/lib/textBlocks";

type Draft = { id: number; title: string; body: string; status: "published" | "draft" };

/** Admin API for text episodes (not a server action: saving never resets the novel form). */
async function api<T>(op: string, data: Record<string, unknown>): Promise<T & { ok: boolean; error?: string }> {
  try {
    const r = await fetch("/api/admin/chapters/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, ...data }) });
    return await r.json();
  } catch {
    return { ok: false, error: "Network error — the episode was NOT saved. Try again." } as T & { ok: boolean; error?: string };
  }
}

const URDU_FONT = '"Jameel Noori Nastaleeq","JameelNooriNastaleeq","Noto Nastaliq Urdu","Noto Naskh Arabic",serif';

/**
 * Text episodes of a novel in "Online reader" mode. Each episode is saved on its own
 * (no need to press Update on the novel), so long texts never get lost.
 */
export default function TextEpisodesManager({ postId, initial }: { postId: number; initial: ChapterRow[] }) {
  const [rows, setRows] = useState(initial);
  const [edit, setEdit] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const open = async (r?: ChapterRow) => {
    if (!r) return setEdit({ id: 0, title: `Episode ${rows.length + 1}`, body: "", status: "published" });
    setBusy(true);
    const res = await api<{ chapter: Omit<Draft, "id"> | null }>("get", { id: r.id }).finally(() => setBusy(false));
    if (res.chapter) setEdit({ id: r.id, ...res.chapter });
    else alert(res.error || "Could not open this episode.");
  };

  const save = async (next: boolean) => {
    if (!edit) return;
    setBusy(true);
    setMsg("");
    const res = await api<{ rows: ChapterRow[] }>("save", { ...edit, postId }).finally(() => setBusy(false));
    if (!res.ok) return setMsg(res.error || "Not saved.");
    setRows(res.rows);
    if (next) setEdit({ id: 0, title: `Episode ${res.rows.length + 1}`, body: "", status: "published" });
    else setEdit(null);
  };

  const move = async (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const ids = rows.map((r) => r.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const res = await api<{ rows: ChapterRow[] }>("order", { postId, ids });
    if (res.ok) setRows(res.rows);
  };

  const words = edit ? countWords(edit.body) : 0;
  const stop = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault();
  };

  return (
    <div className="a-field">
      <label>Text episodes ({rows.length})</label>
      <small style={{ display: "block", marginBottom: 10 }}>
        Each episode is saved on its own with its own Save button. Readers open it in the site&apos;s reader (Jameel Noori Nastaleeq). Copying and right-click are blocked there. There is no download.
      </small>
      {rows.length ? (
        <div className="a-table-wrap" style={{ marginBottom: 10 }}>
          <table className="a-table">
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id}>
                  <td style={{ width: 34 }}>
                    <b>{i + 1}</b>
                  </td>
                  <td>
                    <b>{r.title || `Episode ${i + 1}`}</b>
                    <div className="a-muted" style={{ fontSize: ".75rem" }}>
                      {r.words.toLocaleString()} words · {new Date(r.updated).toLocaleDateString()}
                    </div>
                  </td>
                  <td style={{ width: 90 }}>
                    <span className={`a-pill ${r.status === "published" ? "ok" : "warn"}`}>{r.status === "published" ? "Live" : "Draft"}</span>
                  </td>
                  <td style={{ width: 170, whiteSpace: "nowrap", textAlign: "right" }}>
                    <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => move(i, -1)} disabled={i === 0} title="Move up" aria-label="Move up">
                      <i className="fa-solid fa-arrow-up"></i>
                    </button>{" "}
                    <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => move(i, 1)} disabled={i === rows.length - 1} title="Move down" aria-label="Move down">
                      <i className="fa-solid fa-arrow-down"></i>
                    </button>{" "}
                    <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => open(r)} disabled={busy} title="Edit" aria-label="Edit">
                      <i className="fa-solid fa-pen-to-square"></i>
                    </button>{" "}
                    <button
                      type="button"
                      className="a-btn a-btn-d a-btn-xs"
                      title="Delete"
                      aria-label="Delete"
                      onClick={async () => {
                        if (!confirm(`Delete “${r.title}” for ever?`)) return;
                        const res = await api<{ rows: ChapterRow[] }>("delete", { id: r.id, postId });
                        if (res.ok) setRows(res.rows);
                      }}
                    >
                      <i className="fa-solid fa-trash-can"></i>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="a-muted" style={{ fontSize: ".85rem" }}>
          No episodes yet.
        </p>
      )}
      <button type="button" className="a-btn a-btn-p a-btn-sm" onClick={() => open()}>
        <i className="fa-solid fa-plus"></i> Add episode
      </button>

      {edit && mounted
        ? createPortal(
            <div className="a-modal-bg" onKeyDown={stop}>
              <div className="a-modal" style={{ maxWidth: 900, height: "92vh", maxHeight: "92vh" }}>
                <div className="a-modal-head">
                  <b>{edit.id ? "Edit episode" : `New episode (${rows.length + 1})`}</b>
                  <span className="a-sp" />
                  <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={() => (edit.body && !confirm("Close without saving?") ? null : setEdit(null))} aria-label="Close">
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
                <div className="a-modal-body" style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 }}>
                  <div className="a-row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <input type="text" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder="Episode 1 / قسط نمبر 1" maxLength={140} style={{ flex: "1 1 260px" }} aria-label="Episode title" />
                    <select value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Draft["status"] })} style={{ width: 150 }} aria-label="Status">
                      <option value="published">Live</option>
                      <option value="draft">Draft (hidden)</option>
                    </select>
                  </div>
                  <textarea
                    value={edit.body}
                    onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                    dir="rtl"
                    lang="ur"
                    placeholder="یہاں قسط کا متن پیسٹ کریں…"
                    style={{ flex: 1, minHeight: 260, resize: "none", fontFamily: URDU_FONT, fontSize: "1.25rem", lineHeight: 2.1, padding: "12px 16px" }}
                    aria-label="Episode text"
                  />
                  <small className="a-muted">
                    {words.toLocaleString()} words. Each line is a paragraph. A line with only <b>***</b> is a scene break; <b>## text</b> is a heading.
                  </small>
                  {msg ? <p style={{ color: "var(--a-red)", margin: 0 }}>{msg}</p> : null}
                  <div className="a-row" style={{ gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className="a-btn a-btn-p" disabled={busy} onClick={() => save(false)}>
                      <i className="fa-solid fa-floppy-disk"></i> {busy ? "Saving…" : "Save episode"}
                    </button>
                    {!edit.id ? (
                      <button type="button" className="a-btn a-btn-g" disabled={busy} onClick={() => save(true)}>
                        <i className="fa-solid fa-plus"></i> Save &amp; add next
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>,
            // inside the admin shell (its input styles) but outside the novel <form>
            document.querySelector(".adm") || document.body,
          )
        : null}
    </div>
  );
}
