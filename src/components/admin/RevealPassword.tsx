"use client";
import { useState } from "react";
import { revealWriterPassword } from "@/app/newlogin/(panel)/writers/login-actions";

/** A writer's password, hidden until the admin asks for it (it is never part of the page itself). */
export default function RevealPassword({ writerId, saved }: { writerId: number; saved: boolean }) {
  const [pw, setPw] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!saved && !pw)
    return (
      <span className="a-muted" style={{ fontSize: ".78rem" }} title="It shows here after the writer's next login or password change.">
        Not saved yet
      </span>
    );

  if (pw)
    return (
      <span className="a-row" style={{ gap: 6, flexWrap: "nowrap" }}>
        <code style={{ fontSize: ".85rem", userSelect: "all" }}>{pw}</code>
        <button
          type="button"
          className="a-btn a-btn-g a-btn-xs"
          onClick={() => navigator.clipboard?.writeText(pw).then(() => setCopied(true))}
          title="Copy password"
          aria-label="Copy password"
        >
          <i className={copied ? "fa-solid fa-check" : "fa-regular fa-copy"}></i>
        </button>
        <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => (setPw(null), setCopied(false))}>
          Hide
        </button>
      </span>
    );

  return (
    <span className="a-row" style={{ gap: 6 }}>
      <span style={{ letterSpacing: ".15em" }}>••••••••</span>
      <button
        type="button"
        className="a-btn a-btn-g a-btn-xs"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setErr("");
          const r = await revealWriterPassword(writerId).catch(() => ({ err: "Could not load. Try again." }) as { password?: string; err?: string });
          setBusy(false);
          if (r.password) setPw(r.password);
          else setErr(r.err || "Could not load.");
        }}
      >
        <i className="fa-regular fa-eye"></i> {busy ? "…" : "Show"}
      </button>
      {err ? (
        <span className="a-muted" style={{ fontSize: ".75rem", flexBasis: "100%" }}>
          {err}
        </span>
      ) : null}
    </span>
  );
}
