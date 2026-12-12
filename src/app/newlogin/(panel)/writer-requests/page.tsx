import Link from "next/link";
import { col } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { siteUrl } from "@/lib/settings";
import { thumbUrl } from "@/lib/utils";
import { htmlToText } from "@/lib/writerText";
import { Flash, Submit } from "@/components/admin/Fields";
import { writerRequest } from "./actions";

export const metadata = { title: "Writer requests" };

const d = (x: Date | null | undefined) => (x ? new Date(x).toLocaleString("en-GB", { timeZone: "Asia/Karachi", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

export default async function WriterRequests({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [novels, covers, reported] = await Promise.all([
    (await col.posts()).find({ review: "pending" }).sort({ submitted_at: 1 }).toArray(),
    (await col.coverRequests()).find({ status: "pending" }).sort({ created_at: 1 }).toArray(),
    (await col.comments()).find({ reported: true }).sort({ _id: -1 }).limit(50).toArray(),
  ]);
  const pids = [...new Set([...covers.map((c) => c.post_id), ...reported.map((c) => c.post_id)])];
  const wids = [...new Set([...novels.map((n) => n.writer_id), ...covers.map((c) => c.writer_id)].filter((x): x is number => !!x))];
  const [posts, writers, cats] = await Promise.all([
    (await col.posts()).find({ _id: { $in: pids } }, { projection: { title: 1, slug: 1, image: 1 } }).toArray(),
    (await col.writers()).find({ _id: { $in: wids } }, { projection: { name: 1 } }).toArray(),
    (await col.categories()).find({}, { projection: { name: 1 } }).toArray(),
  ]);
  const P = new Map(posts.map((p) => [p._id, p]));
  const W = new Map(writers.map((w) => [w._id, w.name]));
  const C = new Map(cats.map((c) => [c._id, c.name]));
  const Hidden = ({ op, id }: { op: string; id: number }) => (
    <>
      <input type="hidden" name="op" value={op} />
      <input type="hidden" name="id" value={id} />
    </>
  );

  return (
    <>
      <Flash ok={sp.ok} err={sp.err} />
      <p className="a-muted" style={{ marginTop: 0 }}>
        What writers sent from Writer Studio. New novels stay hidden until you approve them; writers can&apos;t change a live novel&apos;s title, description, URL or SEO.
      </p>

      <div className="a-card">
        <h3>
          <i className="fa-solid fa-book"></i> New novels ({novels.length})
        </h3>
        {novels.length ? (
          novels.map((n) => (
            <div key={n._id} style={{ display: "flex", gap: 14, padding: "12px 0", borderTop: "1px solid var(--a-line)", flexWrap: "wrap" }}>
              {n.image ? <img className="a-thumb" src={thumbUrl(n.image, 200)} alt="" style={{ width: 70, height: 100 }} /> : null}
              <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                <b>{n.title}</b>
                <div className="a-muted" style={{ fontSize: ".8rem" }}>
                  by {W.get(n.writer_id || 0) || "?"} · {C.get(n.category_id || 0) || "No category"} · sent {d(n.submitted_at)}
                </div>
                <p style={{ fontSize: ".85rem", whiteSpace: "pre-line", maxHeight: 120, overflow: "auto", margin: "6px 0" }}>{htmlToText(n.description)}</p>
                <div className="a-row">
                  <form action={writerRequest}>
                    <Hidden op="approve" id={n._id} />
                    <Submit className="a-btn a-btn-p a-btn-sm" pendingText="Publishing…">
                      <i className="fa-solid fa-check"></i> Approve and publish
                    </Submit>
                  </form>
                  <Link href={`/newlogin/posts/edit/${n._id}/`} className="a-btn a-btn-g a-btn-sm">
                    <i className="fa-solid fa-pen"></i> Edit SEO first
                  </Link>
                  <form action={writerRequest} className="a-row">
                    <Hidden op="reject" id={n._id} />
                    <input type="text" name="note" placeholder="Reason (the writer sees it)" maxLength={300} style={{ minWidth: 200 }} />
                    <Submit className="a-btn a-btn-d a-btn-sm" pendingText="Sending…">
                      Not approve
                    </Submit>
                  </form>
                </div>
              </div>
            </div>
          ))
        ) : (
          <p className="a-muted">Nothing waiting.</p>
        )}
      </div>

      <div className="a-card">
        <h3>
          <i className="fa-regular fa-image"></i> New covers ({covers.length})
        </h3>
        {covers.length ? (
          covers.map((r) => {
            const p = P.get(r.post_id);
            return (
              <div key={r._id} style={{ display: "flex", gap: 14, alignItems: "center", padding: "12px 0", borderTop: "1px solid var(--a-line)", flexWrap: "wrap" }}>
                {p?.image ? <img className="a-thumb" src={thumbUrl(p.image, 200)} alt="Current" style={{ width: 70, height: 100 }} /> : null}
                <i className="fa-solid fa-arrow-right a-muted"></i>
                <img className="a-thumb" src={thumbUrl(r.image, 200)} alt="New" style={{ width: 70, height: 100 }} />
                <div style={{ flex: "1 1 240px" }}>
                  <b>{p?.title}</b>
                  <div className="a-muted" style={{ fontSize: ".8rem" }}>
                    by {W.get(r.writer_id) || "?"} · {d(r.created_at)}
                  </div>
                  <div className="a-row" style={{ marginTop: 8 }}>
                    <form action={writerRequest}>
                      <Hidden op="cover-ok" id={r._id} />
                      <Submit className="a-btn a-btn-p a-btn-sm" pendingText="Saving…">
                        <i className="fa-solid fa-check"></i> Use new cover
                      </Submit>
                    </form>
                    <form action={writerRequest} className="a-row">
                      <Hidden op="cover-no" id={r._id} />
                      <input type="text" name="note" placeholder="Reason (optional)" maxLength={300} />
                      <Submit className="a-btn a-btn-d a-btn-sm" pendingText="Sending…">
                        Decline
                      </Submit>
                    </form>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <p className="a-muted">Nothing waiting.</p>
        )}
      </div>

      <div className="a-card">
        <h3>
          <i className="fa-regular fa-flag"></i> Comments reported by writers ({reported.length})
        </h3>
        {reported.length ? (
          reported.map((c) => {
            const p = P.get(c.post_id);
            return (
              <div key={c._id} style={{ padding: "10px 0", borderTop: "1px solid var(--a-line)" }}>
                <b>{c.name}</b>{" "}
                <span className="a-muted" style={{ fontSize: ".8rem" }}>
                  on{" "}
                  <a href={p ? `${siteUrl()}/${p.slug}/#comment-${c._id}` : "#"} target="_blank" rel="noreferrer">
                    {p?.title}
                  </a>
                </span>
                <p style={{ margin: "4px 0 8px", whiteSpace: "pre-line" }}>{c.message}</p>
                <div className="a-row">
                  <form action={writerRequest}>
                    <Hidden op="keep" id={c._id} />
                    <Submit className="a-btn a-btn-g a-btn-sm">Keep it</Submit>
                  </form>
                  <form action={writerRequest}>
                    <Hidden op="remove" id={c._id} />
                    <Submit className="a-btn a-btn-d a-btn-sm">Remove comment</Submit>
                  </form>
                </div>
              </div>
            );
          })
        ) : (
          <p className="a-muted">Nothing reported.</p>
        )}
      </div>
    </>
  );
}
