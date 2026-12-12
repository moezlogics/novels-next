"use client";
import { useState } from "react";

export default function LoginForm() {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setErr("");
        try {
          const r = await fetch("/api/studio/login/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: f.get("email"), password: f.get("password") }) });
          const j = await r.json();
          if (j.ok) return location.assign(j.next || "/studio/");
          setErr(j.error || "Couldn't log in.");
        } catch {
          setErr("No internet connection. Try again.");
        }
        setBusy(false);
      }}
    >
      <div className="st-field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="username" required inputMode="email" />
      </div>
      <div className="st-field">
        <label htmlFor="password">Password</label>
        <div className="st-pw">
          <input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required />
          <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>
            <i className={show ? "fa-solid fa-eye-slash" : "fa-solid fa-eye"}></i>
          </button>
        </div>
      </div>
      <button className="st-btn p block" disabled={busy}>
        {busy ? "Logging in…" : "Log in"}
      </button>
      {err ? (
        <p className="st-msg err" role="alert">
          {err}
        </p>
      ) : null}
    </form>
  );
}
