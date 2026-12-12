import Link from "next/link";
import { col } from "@/lib/db";
import { requireWriter } from "@/lib/writerAuth";
import { getSettings } from "@/lib/settings";
import { checkMilestones, dailySeries, fmt, sum, writerNovels } from "@/lib/studio";
import { ago, waLink, when } from "@/lib/studioFormat";
import NovelRow from "@/components/studio/NovelRow";

export const metadata = { title: "Home" };

export default async function StudioHome() {
  const { w } = await requireWriter();
  const [novels, s] = await Promise.all([writerNovels(w._id), getSettings()]);
  const ids = novels.map((n) => n.id);
  const [{ series }, comments, covers] = await Promise.all([
    dailySeries(ids, 30),
    ids.length
      ? (await col.comments())
          .find({ post_id: { $in: ids }, status: "approved", writer_id: { $ne: w._id }, is_admin: { $ne: true } }, { projection: { name: 1, message: 1, created_at: 1, post_id: 1 } })
          .sort({ _id: -1 })
          .limit(3)
          .toArray()
      : [],
    (await col.coverRequests()).find({ writer_id: w._id, status: "pending" }, { projection: { post_id: 1 } }).toArray(),
  ]);
  await checkMilestones(w._id, novels);

  const today = series[series.length - 1];
  const yest = series[series.length - 2];
  const max = Math.max(1, ...series.map((d) => d.views));
  const next = novels.filter((n) => n.next).sort((a, b) => +a.next! - +b.next!)[0];
  const review = novels.filter((n) => n.state === "review");
  const rejected = novels.filter((n) => n.state === "rejected");
  const title = new Map(novels.map((n) => [n.id, n.title]));
  const wa = waLink(s.contact_whatsapp, `Assalam o Alaikum, I'm ${w.name}. I need a change on Kitab Nagri: `);

  return (
    <>
      <h1 className="st-h1">Salam, {w.name}</h1>
      <p className="st-sub">{new Date().toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "long", day: "numeric", month: "long" })}</p>

      <section className="st-today" aria-label="Today">
        <div className="st-k">Today</div>
        <div className="st-nums">
          <div>
            <b>{fmt(today.views)}</b>
            <span>Views</span>
            <small>Yesterday {fmt(yest.views)}</small>
          </div>
          <div>
            <b>{fmt(today.reads)}</b>
            <span>Reads</span>
            <small>Yesterday {fmt(yest.reads)}</small>
          </div>
        </div>
        <div className="st-bars" role="img" aria-label={`Views in the last 30 days: ${fmt(sum(series, "views"))}`}>
          {series.map((d, i) => (
            <i key={d.day} className={i === series.length - 1 ? "on" : ""} style={{ height: `${Math.max(3, (d.views / max) * 100)}%` }} title={`${d.day}: ${d.views} views`} />
          ))}
        </div>
        <div className="st-axis">
          <span>30 days ago</span>
          <span>{fmt(sum(series, "views"))} views in 30 days</span>
        </div>
      </section>

      {next || review.length || rejected.length || covers.length ? (
        <div style={{ marginTop: 14 }}>
          {next ? (
            <div className="st-note">
              <i className="fa-regular fa-clock"></i>
              <span>
                Next episode of <b>{next.title}</b> goes live {when(next.next).replace(/^(Today|Tomorrow)/, (x) => x.toLowerCase())}.
              </span>
            </div>
          ) : null}
          {review.map((n) => (
            <div className="st-note" key={n.id}>
              <i className="fa-solid fa-hourglass-half"></i>
              <span>
                <b>{n.title}</b> is waiting for Kitab Nagri to review it. You can add episodes meanwhile.
              </span>
            </div>
          ))}
          {rejected.map((n) => (
            <div className="st-note warn" key={n.id}>
              <i className="fa-solid fa-circle-exclamation"></i>
              <span>
                <b>{n.title}</b> wasn&apos;t approved{n.note ? `: ${n.note}` : "."} <Link href={`/studio/novels/${n.id}/?tab=details`}>Open</Link>
              </span>
            </div>
          ))}
          {covers.length ? (
            <div className="st-note">
              <i className="fa-regular fa-image"></i>
              <span>Your new cover request is waiting for approval.</span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="st-sec">
        <h2>Your novels</h2>
        <Link href="/studio/novels/">See all</Link>
      </div>
      {novels.length ? (
        <div className="st-list">
          {novels.slice(0, 4).map((n) => (
            <NovelRow key={n.id} n={n} />
          ))}
        </div>
      ) : (
        <div className="st-list st-empty">
          <i className="fa-solid fa-book-open"></i>
          No novels yet.
          <div style={{ marginTop: 12 }}>
            <Link href="/studio/novels/new/" className="st-btn p sm">
              <i className="fa-solid fa-plus"></i> New novel
            </Link>
          </div>
        </div>
      )}

      {comments.length ? (
        <>
          <div className="st-sec">
            <h2>New comments</h2>
            <Link href="/studio/comments/">Reply</Link>
          </div>
          <div className="st-list">
            {comments.map((c) => (
              <Link key={c._id} href={`/studio/comments/#c-${c._id}`} className="st-li">
                <span className="st-grow">
                  <span className="st-t">
                    {c.name} <span style={{ fontWeight: 400, color: "var(--ink3)", fontSize: ".8rem" }}>· {ago(c.created_at)}</span>
                  </span>
                  <span className="st-m" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", unicodeBidi: "plaintext" }}>
                    {c.message}
                  </span>
                  <span className="st-m">on {title.get(c.post_id)}</span>
                </span>
                <i className="fa-solid fa-chevron-right"></i>
              </Link>
            ))}
          </div>
        </>
      ) : null}

      {wa ? (
        <div className="st-card" style={{ marginTop: 22, display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ flex: 1, fontSize: ".9rem" }}>
            <b style={{ display: "block" }}>Need a change on your novel?</b>
            <span style={{ color: "var(--ink2)" }}>Title, description or anything else: message us.</span>
          </div>
          <a className="st-btn wa sm" href={wa} target="_blank" rel="noreferrer">
            <i className="fa-brands fa-whatsapp"></i> WhatsApp
          </a>
        </div>
      ) : null}
    </>
  );
}
