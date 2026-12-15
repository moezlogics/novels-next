import Link from "next/link";
import { col } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { deviceName } from "@/lib/writerAuth";
import { letterImage, thumbUrl } from "@/lib/utils";
import { ConfirmButton, Flash } from "@/components/admin/Fields";
import RevealPassword from "@/components/admin/RevealPassword";
import { deleteWriterLogin } from "./actions";

export const metadata = { title: "Writer accounts" };

const d = (x: Date | null | undefined) => (x ? new Date(x).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");

/** Every Writer Studio login in one place: who, which email, last login, and what the admin can do. */
export default async function WriterAccounts({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const logins = await (await col.members()).find({ writer_id: { $ne: null } }).sort({ created_at: -1 }).toArray();
  const wids = logins.map((m) => m.writer_id!);
  const [writers, counts, lastIn] = await Promise.all([
    (await col.writers()).find({ _id: { $in: wids } }, { projection: { name: 1, slug: 1, profile_pic: 1 } }).toArray(),
    (await col.posts()).aggregate<{ _id: number; n: number }>([{ $match: { writer_id: { $in: wids } } }, { $group: { _id: "$writer_id", n: { $sum: 1 } } }]).toArray(),
    (await col.writerLog())
      .aggregate<{ _id: number; at: Date; ua: string }>([{ $match: { writer_id: { $in: wids }, action: "Logged in" } }, { $sort: { at: -1 } }, { $group: { _id: "$member_id", at: { $first: "$at" }, ua: { $first: "$ua" } } }])
      .toArray(),
  ]);
  const W = new Map(writers.map((w) => [w._id, w]));
  const N = new Map(counts.map((c) => [c._id, c.n]));
  const L = new Map(lastIn.map((l) => [l._id, l]));

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <p className="a-muted" style={{ marginTop: 0 }}>
        Every Writer Studio login. <b>Open Studio</b> takes you into the writer&apos;s Studio without their password, and you can do everything they can there. To make a login, set a password or change the email, use <b>Manage</b>. <b>Show</b> reveals the writer&apos;s current password (main admin only); a password the writer set before this feature shows after their next login.
      </p>
      <div className="a-card">
        <h3>
          <i className="fa-solid fa-key"></i> Writer logins ({logins.length})
        </h3>
        {logins.length ? (
          <div className="a-table-wrap">
            <table className="a-table">
              <thead>
                <tr>
                  <th>Writer</th>
                  <th>Login email</th>
                  <th>Password</th>
                  <th>Status</th>
                  <th>Last login</th>
                  <th>Novels</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {logins.map((m) => {
                  const w = W.get(m.writer_id!);
                  const last = L.get(m._id);
                  const name = w?.name || m.name || "Writer";
                  return (
                    <tr key={m._id}>
                      <td>
                        <div className="a-row" style={{ flexWrap: "nowrap" }}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={w?.profile_pic ? thumbUrl(w.profile_pic, 200) : letterImage(name)} alt="" style={{ width: 36, height: 36, borderRadius: "50%", objectFit: "cover" }} />
                          <Link href={`/newlogin/writers/edit/${m.writer_id}/#writer-login`} style={{ fontWeight: 700, textDecoration: "none" }}>
                            {name}
                          </Link>
                        </div>
                      </td>
                      <td style={{ fontSize: ".85rem" }}>{m.email}</td>
                      <td>
                        <RevealPassword writerId={m.writer_id!} saved={!!m.pw_enc} />
                      </td>
                      <td>{m.status === "suspended" ? <span className="a-pill bad">Paused</span> : m.must_change_pw ? <span className="a-pill warn">Waiting for first login</span> : <span className="a-pill ok">Active</span>}</td>
                      <td className="a-muted" style={{ fontSize: ".8rem" }}>
                        {last ? (
                          <>
                            {d(last.at)}
                            <br />
                            {deviceName(last.ua)}
                          </>
                        ) : m.last_login ? (
                          d(m.last_login)
                        ) : (
                          "Never"
                        )}
                      </td>
                      <td>{N.get(m.writer_id!) || 0}</td>
                      <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                        <form action="/api/studio/as/" method="post" target="_blank" style={{ display: "inline" }}>
                          <input type="hidden" name="writer_id" value={m.writer_id!} />
                          <button className="a-btn a-btn-p a-btn-xs" title={`Open ${name}'s Writer Studio in a new tab`}>
                            <i className="fa-solid fa-arrow-up-right-from-square"></i> Open Studio
                          </button>
                        </form>{" "}
                        <Link href={`/newlogin/writers/edit/${m.writer_id}/#writer-login`} className="a-btn a-btn-g a-btn-xs">
                          <i className="fa-solid fa-gear"></i> Manage
                        </Link>{" "}
                        <form action={deleteWriterLogin} style={{ display: "inline" }}>
                          <input type="hidden" name="member_id" value={m._id} />
                          <ConfirmButton className="a-btn a-btn-d a-btn-xs" message={`Delete ${name}'s login (${m.email})? They won't be able to open Writer Studio. The writer profile and novels stay. You can make a new login later.`}>
                            <i className="fa-solid fa-trash"></i> Delete
                          </ConfirmButton>
                        </form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="a-muted">
            No writer logins yet. Open a writer from <Link href="/newlogin/writers/">Writers</Link> and use &quot;Writer Studio login&quot; to make one.
          </p>
        )}
      </div>
    </>
  );
}
