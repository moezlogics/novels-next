"use client";
import { useState } from "react";

/** /publish-your-novel/ form: a writer sends a publishing request (pen name, WhatsApp or email, novel, way). */
export default function PublishForm() {
  const [msg, setMsg] = useState<{ type: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      {msg ? (
        <div className={`static-alert static-alert--${msg.type}`} role="status">
          <i className={`fa-solid ${msg.type === "ok" ? "fa-circle-check" : msg.type === "warn" ? "fa-circle-exclamation" : "fa-triangle-exclamation"}`}></i> {msg.text}
        </div>
      ) : null}
      <form
        className="contact-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          setBusy(true);
          try {
            const r = await fetch("/api/contact/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), kind: "publish" }) });
            const d = await r.json();
            setMsg({ type: d.type || (r.ok ? "ok" : "err"), text: d.message || d.error });
            if (r.ok && d.type === "ok") form.reset();
          } catch {
            setMsg({ type: "err", text: "Something went wrong. Please try again later." });
          }
          setBusy(false);
        }}
      >
        <div className="contact-form-grid">
          <div>
            <label htmlFor="pName">Your pen name</label>
            <input type="text" id="pName" name="name" required maxLength={120} placeholder="The name readers know you by" />
          </div>
          <div>
            <label htmlFor="pContact">WhatsApp number or email</label>
            <input type="text" id="pContact" name="contact" required maxLength={160} placeholder="03xx xxxxxxx or you@example.com" autoComplete="email" />
          </div>
        </div>
        <div className="contact-form-grid">
          <div>
            <label htmlFor="pNovel">Novel or afsana name</label>
            <input type="text" id="pNovel" name="novel" required maxLength={140} dir="auto" />
          </div>
          <div>
            <label htmlFor="pWay">How do you want to publish?</label>
            <select id="pWay" name="way" required defaultValue="">
              <option value="" disabled>
                Choose
              </option>
              <option>Episode wise</option>
              <option>Complete novel or afsana</option>
            </select>
          </div>
        </div>
        <div className="contact-form-field">
          <label htmlFor="pSample">
            Anything else? <span style={{ fontWeight: 400, color: "#94a3b8" }}>(optional)</span>
          </label>
          <textarea id="pSample" name="sample" rows={4} maxLength={6000} dir="auto" placeholder="A few lines or the first episode. For a complete novel, send the file on WhatsApp after this."></textarea>
        </div>
        <input type="text" name="website" tabIndex={-1} autoComplete="off" style={{ position: "absolute", left: -9999 }} aria-hidden="true" />
        <button type="submit" className="btn-brand contact-submit" disabled={busy}>
          <i className="fa-solid fa-feather-pointed"></i> {busy ? "Sending…" : "Send"}
        </button>
      </form>
    </>
  );
}
