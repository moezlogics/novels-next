"use client";
import { useState } from "react";

/** Live novel: a new cover goes to Kitab Nagri for approval (never straight to the site). */
export default function CoverRequest({ postId, current, pending }: { postId: number; current: string; pending: boolean }) {
  const [preview, setPreview] = useState("");
  const [sent, setSent] = useState(pending);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="st-card">
      <b style={{ display: "block", marginBottom: 10 }}>Cover</b>
      <div className="st-row" style={{ alignItems: "flex-start" }}>
        {current ? <img className="st-cover lg" src={current} alt="Current cover" /> : <span className="st-cover lg" />}
        {preview ? (
          <>
            <i className="fa-solid fa-arrow-right" style={{ alignSelf: "center", color: "var(--ink3)" }}></i>
            <img className="st-cover lg" src={preview} alt="New cover" />
          </>
        ) : null}
      </div>
      {sent ? (
        <div className="st-note" style={{ marginTop: 12 }}>
          <i className="fa-solid fa-hourglass-half"></i>
          <span>Your new cover is waiting for approval. You&apos;ll get a notification.</span>
        </div>
      ) : (
        <form
          style={{ marginTop: 12 }}
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            fd.set("op", "cover");
            fd.set("id", String(postId));
            setBusy(true);
            setErr("");
            try {
              const j = await (await fetch("/api/studio/novel/", { method: "POST", body: fd })).json();
              if (j.ok) setSent(true);
              else setErr(j.error || "Couldn't send.");
            } catch {
              setErr("No internet connection. Try again.");
            }
            setBusy(false);
          }}
        >
          <div className="st-field">
            <label htmlFor="newcover">Ask for a new cover</label>
            <input
              id="newcover"
              name="cover"
              type="file"
              required
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                setPreview(f ? URL.createObjectURL(f) : "");
              }}
            />
            <small>Kitab Nagri approves it before it shows on the site.</small>
          </div>
          <button className="st-btn g block" disabled={busy || !preview}>
            {busy ? "Sending…" : "Send new cover"}
          </button>
          {err ? <p className="st-msg err">{err}</p> : null}
        </form>
      )}
    </div>
  );
}
