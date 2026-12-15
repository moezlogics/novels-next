import Link from "next/link";
import { col } from "@/lib/db";
import { requireWriter } from "@/lib/writerAuth";
import { ago } from "@/lib/studioFormat";

export const metadata = { title: "Notifications" };

const ICON: Record<string, string> = {
  comment: "fa-regular fa-comment",
  approved: "fa-solid fa-circle-check",
  rejected: "fa-solid fa-circle-exclamation",
  cover_ok: "fa-regular fa-image",
  cover_no: "fa-regular fa-image",
  milestone: "fa-solid fa-trophy",
};

export default async function StudioAlerts() {
  const { w, admin } = await requireWriter();
  const notes = await col.writerNotes();
  const list = await notes.find({ writer_id: w._id }).sort({ at: -1 }).limit(60).toArray();
  // opening the page marks them read
  // an admin looking from the admin panel leaves them unread for the writer
  if (!admin && list.some((n) => !n.read)) await notes.updateMany({ writer_id: w._id, read: false }, { $set: { read: true } });
  return (
    <>
      <h1 className="st-h1">Notifications</h1>
      <p className="st-sub">Comments, approvals and milestones.</p>
      {list.length ? (
        <div className="st-list">
          {list.map((n) => (
            <Link key={String(n._id)} href={n.link || "/studio/"} className="st-li" style={!n.read ? { background: "var(--info-bg)" } : undefined}>
              <i className={ICON[n.kind] || "fa-regular fa-bell"} style={{ color: n.kind === "rejected" || n.kind === "cover_no" ? "var(--bad)" : n.kind === "comment" ? "var(--ink3)" : "var(--ok)", width: 20, textAlign: "center" }}></i>
              <span className="st-grow">
                <span className="st-t st-ur" style={{ whiteSpace: "normal", fontWeight: n.read ? 500 : 700 }}>
                  {n.text}
                </span>
                <span className="st-m">{ago(n.at)}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="st-list st-empty">
          <i className="fa-regular fa-bell"></i>
          Nothing yet. New comments and approvals show here.
        </div>
      )}
    </>
  );
}
