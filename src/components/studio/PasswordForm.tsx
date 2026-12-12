"use client";
import { useState } from "react";

export default function PasswordForm({ first }: { first: boolean }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        if (f.get("next") !== f.get("again")) return setErr("The two new passwords are not the same.");
        setBusy(true);
        setErr("");
        try {
          const r = await fetch("/api/studio/password/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ current: f.get("current") || "", next: f.get("next") }) });
          const j = await r.json();
          if (j.ok) return location.assign(first ? "/studio/" : "/studio/profile/?pw=1");
          setErr(j.error || "Couldn't save the password.");
        } catch {
          setErr("No internet connection. Try again.");
        }
        setBusy(false);
      }}
    >
      {!first ? (
        <div className="st-field">
          <label htmlFor="current">Current password</label>
          <input id="current" name="current" type={show ? "text" : "password"} autoComplete="current-password" required />
        </div>
      ) : null}
      <div className="st-field">
        <label htmlFor="next">New password</label>
        <div className="st-pw">
          <input id="next" name="next" type={show ? "text" : "password"} autoComplete="new-password" minLength={8} required />
          <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>
            <i className={show ? "fa-solid fa-eye-slash" : "fa-solid fa-eye"}></i>
          </button>
        </div>
        <small>At least 8 characters.</small>
      </div>
      <div className="st-field">
        <label htmlFor="again">New password again</label>
        <input id="again" name="again" type={show ? "text" : "password"} autoComplete="new-password" minLength={8} required />
      </div>
      <button className="st-btn p block" disabled={busy}>
        {busy ? "Saving…" : "Save password"}
      </button>
      {err ? (
        <p className="st-msg err" role="alert">
          {err}
        </p>
      ) : null}
    </form>
  );
}
