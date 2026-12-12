"use client";
import { useState } from "react";

type C = { id: number; name: string; when: string; message: string; novel: string; link: string; liked: boolean; reported: boolean; replies: string[] };

async function call(body: Record<string, unknown>) {
  try {
    return await (await fetch("/api/studio/comments/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  } catch {
    return { ok: false, error: "No internet connection. Try again." };
  }
}

export default function CommentCard({ c }: { c: C }) {
  const [liked, setLiked] = useState(c.liked);
  const [reported, setReported] = useState(c.reported);
  const [replies, setReplies] = useState(c.replies);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  return (
    <article className="st-cm" id={`c-${c.id}`}>
      <div className="st-cm-h">
        <b>{c.name}</b>
        <span>· {c.when}</span>
      </div>
      {c.link ? (
        <a className="st-cm-on st-ur" href={c.link} target="_blank" rel="noreferrer">
          on {c.novel}
        </a>
      ) : null}
      <p className="st-cm-msg">{c.message}</p>
      {replies.map((r, i) => (
        <div className="st-cm-reply" key={i}>
          <b>
            <i className="fa-solid fa-feather-pointed"></i> Your reply
          </b>
          <p className="st-cm-msg">{r}</p>
        </div>
      ))}
      <div className="st-cm-act">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
          <i className="fa-solid fa-reply"></i> Reply
        </button>
        <button
          type="button"
          className={liked ? "on" : ""}
          aria-pressed={liked}
          onClick={async () => {
            setLiked(!liked);
            const r = await call({ op: "like", id: c.id, on: !liked });
            if (!r.ok) setLiked(liked);
          }}
        >
          <i className={liked ? "fa-solid fa-heart" : "fa-regular fa-heart"}></i> {liked ? "Liked" : "Like"}
        </button>
        <button
          type="button"
          disabled={reported}
          onClick={async () => {
            if (!confirm("Report this comment to Kitab Nagri? They will check it.")) return;
            const r = await call({ op: "report", id: c.id });
            if (r.ok) setReported(true);
          }}
        >
          <i className="fa-regular fa-flag"></i> {reported ? "Reported" : "Report"}
        </button>
      </div>
      {open ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr("");
            const r = await call({ op: "reply", id: c.id, message: text });
            setBusy(false);
            if (!r.ok) return setErr(r.error || "Couldn't post.");
            setReplies([...replies, text.trim()]);
            setText("");
            setOpen(false);
          }}
        >
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={`Reply to ${c.name}`} maxLength={2000} required dir="auto" autoFocus />
          <div className="st-row" style={{ marginTop: 8 }}>
            <button className="st-btn p sm" disabled={busy || text.trim().length < 2}>
              {busy ? "Posting…" : "Post reply"}
            </button>
            <button type="button" className="st-btn g sm" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          {err ? <p className="st-msg err">{err}</p> : null}
        </form>
      ) : null}
    </article>
  );
}
