import { col } from "@/lib/db";
import { bestHour, dailySeries, fmt, sum } from "@/lib/studio";
import type { Post } from "@/lib/types";

const SRC: Record<string, string> = { google: "Google search", whatsapp: "WhatsApp", facebook: "Facebook / Instagram", site: "Inside Kitab Nagri", direct: "Direct / saved link", other: "Other sites" };

/** Writer Studio → one novel's numbers. Daily numbers start from the day this feature went live. */
export default async function NovelStats({ post }: { post: Post }) {
  const [{ series, src, hours }, eps, saved, comments] = await Promise.all([
    dailySeries([post._id], 30),
    post.read_mode === "text"
      ? (await col.chapters()).find({ post_id: post._id, status: "published" }, { projection: { title: 1, reads: 1, order: 1 } }).sort({ order: 1, _id: 1 }).toArray()
      : [],
    (await col.saved()).countDocuments({ post_id: post._id }),
    (await col.comments()).countDocuments({ post_id: post._id, status: "approved" }),
  ]);
  const max = Math.max(1, ...series.map((d) => d.views));
  const epMax = Math.max(1, ...eps.map((e) => e.reads || 0));
  const srcList = Object.entries(src).sort((a, b) => b[1] - a[1]);
  const srcTotal = srcList.reduce((a, [, v]) => a + v, 0);
  const hMax = Math.max(1, ...hours);
  const best = bestHour(hours);
  const first = eps[0]?.reads || 0;
  const last = eps.length > 1 ? eps[eps.length - 1].reads || 0 : 0;

  return (
    <>
      <div className="st-tiles">
        <div className="st-tile">
          <b>{fmt(post.views || 0)}</b>
          <span>Views, all time</span>
        </div>
        <div className="st-tile">
          <b>{fmt(post.reads || 0)}</b>
          <span>Reads, all time</span>
        </div>
        <div className="st-tile">
          <b>{fmt(saved)}</b>
          <span>Readers saved it</span>
        </div>
        <div className="st-tile">
          <b>{fmt(comments)}</b>
          <span>Comments</span>
        </div>
      </div>

      <div className="st-card" style={{ marginTop: 12 }}>
        <div className="st-row" style={{ justifyContent: "space-between" }}>
          <b>Last 30 days</b>
          <span style={{ fontSize: ".84rem", color: "var(--ink2)" }}>
            {fmt(sum(series, "views"))} views · {fmt(sum(series, "reads"))} reads
          </span>
        </div>
        <div className="st-chart" role="img" aria-label="Views per day, last 30 days">
          {series.map((d, i) => (
            <i key={d.day} className={i === series.length - 1 ? "on" : ""} style={{ height: `${Math.max(2, (d.views / max) * 100)}%` }} title={`${d.day}: ${d.views} views, ${d.reads} reads`} />
          ))}
        </div>
        <div className="st-axis" style={{ color: "var(--ink3)" }}>
          <span>30 days ago</span>
          <span>Today</span>
        </div>
      </div>

      {eps.length ? (
        <div className="st-card">
          <b style={{ display: "block", marginBottom: 4 }}>Reads per episode</b>
          <p style={{ margin: "0 0 12px", fontSize: ".84rem", color: "var(--ink2)" }}>
            {first && eps.length > 1 ? `Of the readers who opened episode 1, ${Math.min(100, Math.round((last / first) * 100))}% have reached episode ${eps.length}.` : "Each reader counts once per episode per day."}
          </p>
          <div className="st-hbar">
            {eps.map((e, i) => (
              <div key={e._id} style={{ display: "contents" }}>
                <span className="st-ur" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {i + 1}. <bdi>{e.title || `Episode ${i + 1}`}</bdi>
                </span>
                <b style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(e.reads || 0)}</b>
                <span className="st-track">
                  <i style={{ width: `${((e.reads || 0) / epMax) * 100}%` }} />
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="st-card">
        <b style={{ display: "block", marginBottom: 12 }}>Where readers come from</b>
        {srcTotal ? (
          <div className="st-hbar">
            {srcList.map(([k, v]) => (
              <div key={k} style={{ display: "contents" }}>
                <span>{SRC[k] || k}</span>
                <b>{Math.round((v / srcTotal) * 100)}%</b>
                <span className="st-track">
                  <i style={{ width: `${(v / srcTotal) * 100}%` }} />
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p style={{ margin: 0, color: "var(--ink2)", fontSize: ".88rem" }}>This fills in as readers visit over the next days.</p>
        )}
      </div>

      <div className="st-card">
        <b style={{ display: "block", marginBottom: 4 }}>When readers read</b>
        <p style={{ margin: "0 0 12px", fontSize: ".84rem", color: "var(--ink2)" }}>
          {best ? `Most reading happens around ${best}. Scheduling new episodes a little before that is a good idea.` : "After a few more days of reads, the best time to release episodes shows here."}
        </p>
        <div className="st-hours" role="img" aria-label="Reads by hour of day">
          {hours.map((v, h) => (
            <i key={h} className={v === hMax && v > 0 ? "on" : ""} style={{ height: `${Math.max(3, (v / hMax) * 100)}%` }} title={`${h}:00 – ${v} reads`} />
          ))}
        </div>
        <div className="st-axis" style={{ color: "var(--ink3)" }}>
          <span>12 AM</span>
          <span>6 AM</span>
          <span>12 PM</span>
          <span>6 PM</span>
          <span>11 PM</span>
        </div>
      </div>
    </>
  );
}
