"use client";
import { useActionState, useState } from "react";
import { writerLoginAction, type LoginState } from "@/app/newlogin/(panel)/writers/login-actions";
import RevealPassword from "./RevealPassword";

export type WriterAccount = { email: string; status: "active" | "suspended"; mustChange: boolean; lastLogin: string | null; created: string; pwSaved: boolean } | null;
export type WriterLogRow = { action: string; detail: string; at: string; device: string };

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }) : "Never";

/** Writer Studio login for one writer (admin only). The password is shown once, right after it is made. */
export default function WriterLoginCard({ writerId, writerName, site, account, logs }: { writerId: number; writerName: string; site: string; account: WriterAccount; logs: WriterLogRow[] }) {
  const [state, act, busy] = useActionState<LoginState, FormData>(writerLoginAction, null);
  const [copied, setCopied] = useState(false);
  const [editEmail, setEditEmail] = useState(false);
  const [setPw, setSetPw] = useState(false);

  const message = state?.password
    ? `Assalam o Alaikum ${writerName}!\n\nYour Kitab Nagri Writer Studio login is ready.\n\nOpen: ${site}/studio/login/\nEmail: ${state.email}\nPassword: ${state.password}${state.must === false ? "" : "\n\nWhen you log in the first time, please set your own new password."}`
    : "";

  const Btn = ({ op, children, cls = "a-btn a-btn-g a-btn-sm", ask }: { op: string; children: React.ReactNode; cls?: string; ask?: string }) => (
    <button className={cls} name="op" value={op} disabled={busy} onClick={(e) => ask && !confirm(ask) && e.preventDefault()}>
      {children}
    </button>
  );

  return (
    <div className="a-card" id="writer-login">
      <h3>
        <i className="fa-solid fa-key"></i> Writer Studio login
      </h3>
      <p className="a-muted" style={{ fontSize: ".8rem", marginTop: 0 }}>
        Writers can&apos;t sign up by themselves. Make a login here and send it to the writer. With it they can add and schedule episodes, change their photo, bio and social links, reply to comments and see their views. They can&apos;t delete novels or touch any SEO settings.
      </p>

      {state?.err ? <div className="a-alert err">{state.err}</div> : null}
      {state?.ok ? <div className="a-alert ok">{state.ok}</div> : null}

      {state?.password ? (
        <div className="a-alert info" style={{ whiteSpace: "pre-wrap", fontFamily: "ui-monospace,Consolas,monospace", fontSize: ".82rem" }}>
          {message}
          <div className="a-row" style={{ marginTop: 10, fontFamily: "inherit" }}>
            <button
              type="button"
              className="a-btn a-btn-p a-btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(message).then(() => setCopied(true));
              }}
            >
              <i className={copied ? "fa-solid fa-check" : "fa-brands fa-whatsapp"}></i> {copied ? "Copied" : "Copy for WhatsApp"}
            </button>
            <span className="a-muted" style={{ fontSize: ".75rem" }}>
              You can see it again later with Show (main admin).
            </span>
          </div>
        </div>
      ) : null}

      {account ? (
        <form action="/api/studio/as/" method="post" target="_blank" className="a-row" style={{ marginBottom: 14 }}>
          <input type="hidden" name="writer_id" value={writerId} />
          <button className="a-btn a-btn-p a-btn-sm">
            <i className="fa-solid fa-arrow-up-right-from-square"></i> Open Writer Studio as {writerName}
          </button>
          <span className="a-muted" style={{ fontSize: ".75rem", flex: "1 1 220px" }}>
            Opens their Studio in a new tab without their password. You can do everything they can there.
          </span>
        </form>
      ) : null}

      <form action={act}>
        <input type="hidden" name="writer_id" value={writerId} />
        {!account ? (
          <>
            <div className="a-field">
              <label>Writer&apos;s email (they log in with this)</label>
              <input type="email" name="email" required maxLength={160} placeholder="writer@example.com" autoComplete="off" />
            </div>
            <Btn op="create" cls="a-btn a-btn-p">
              <i className="fa-solid fa-user-plus"></i> {busy ? "Creating…" : "Create login"}
            </Btn>
          </>
        ) : (
          <>
            <div className="a-grid a-g2" style={{ fontSize: ".86rem", marginBottom: 12 }}>
              <div>
                <div className="a-muted" style={{ fontSize: ".75rem" }}>
                  Email
                </div>
                {editEmail ? (
                  <div className="a-row" style={{ marginTop: 4 }}>
                    <input type="email" name="email" defaultValue={account.email} maxLength={160} style={{ flex: 1, minWidth: 160 }} />
                    <Btn op="email" cls="a-btn a-btn-p a-btn-sm">
                      Save
                    </Btn>
                  </div>
                ) : (
                  <div>
                    <b>{account.email}</b>{" "}
                    <button type="button" className="a-btn a-btn-g a-btn-xs" onClick={() => setEditEmail(true)}>
                      Change
                    </button>
                  </div>
                )}
              </div>
              <div>
                <div className="a-muted" style={{ fontSize: ".75rem" }}>
                  Password
                </div>
                <RevealPassword key={state?.at || 0} writerId={writerId} saved={account.pwSaved || !!state?.password} />
              </div>
              <div>
                <div className="a-muted" style={{ fontSize: ".75rem" }}>
                  Status
                </div>
                {account.status === "suspended" ? <span className="a-pill bad">Paused</span> : account.mustChange ? <span className="a-pill warn">Waiting for first login</span> : <span className="a-pill ok">Active</span>}
              </div>
              <div>
                <div className="a-muted" style={{ fontSize: ".75rem" }}>
                  Last login
                </div>
                {when(account.lastLogin)}
              </div>
              <div>
                <div className="a-muted" style={{ fontSize: ".75rem" }}>
                  Login page
                </div>
                <a href={`${site}/studio/login/`} target="_blank" rel="noreferrer">
                  /studio/login/
                </a>
              </div>
            </div>
            <div className="a-row">
              <Btn op="reset" ask="Make a new password? The writer will be logged out everywhere.">
                <i className="fa-solid fa-rotate"></i> New password
              </Btn>
              <button type="button" className="a-btn a-btn-g a-btn-sm" onClick={() => setSetPw((v) => !v)} aria-expanded={setPw}>
                <i className="fa-solid fa-key"></i> Set password
              </button>
              <Btn op="logout" ask="Log this writer out on every device?">
                <i className="fa-solid fa-right-from-bracket"></i> Log out everywhere
              </Btn>
              {account.status === "suspended" ? (
                <Btn op="resume">
                  <i className="fa-solid fa-play"></i> Turn on
                </Btn>
              ) : (
                <Btn op="pause" ask="Pause this login? The writer won't be able to open Writer Studio.">
                  <i className="fa-solid fa-pause"></i> Pause
                </Btn>
              )}
              <Btn op="remove" cls="a-btn a-btn-d a-btn-sm" ask={`Delete ${writerName}'s login (${account.email})? They won't be able to open Writer Studio. The writer profile and novels stay as they are. This can't be undone, but you can make a new login later.`}>
                <i className="fa-solid fa-trash"></i> Delete login
              </Btn>
            </div>
            {setPw ? (
              <div className="a-field" style={{ marginTop: 12 }}>
                <label>New password for {writerName}</label>
                <div className="a-row">
                  <input type="text" name="new_password" minLength={8} maxLength={128} autoComplete="off" spellCheck={false} placeholder="At least 8 characters" style={{ flex: "1 1 200px" }} />
                  <Btn op="setpw" cls="a-btn a-btn-p a-btn-sm" ask="Set this password? The writer will be logged out everywhere.">
                    Save password
                  </Btn>
                </div>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 400, marginTop: 8 }}>
                  <input type="checkbox" name="must_change" value="1" /> Ask the writer to choose their own password after logging in
                </label>
              </div>
            ) : null}
          </>
        )}
      </form>

      {account && logs.length ? (
        <>
          <h3 style={{ marginTop: 18, fontSize: ".9rem" }}>
            <i className="fa-solid fa-clock-rotate-left"></i> Recent activity
          </h3>
          <div className="a-table-wrap">
            <table className="a-table">
              <tbody>
                {logs.map((l, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: "nowrap" }} className="a-muted">
                      {when(l.at)}
                    </td>
                    <td>
                      {l.action}
                      {l.detail ? <span className="a-muted"> · {l.detail}</span> : null}
                    </td>
                    <td className="a-muted" style={{ whiteSpace: "nowrap" }}>
                      {l.device}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
