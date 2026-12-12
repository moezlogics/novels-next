import Link from "next/link";
import { col } from "@/lib/db";
import { requireWriter } from "@/lib/writerAuth";
import { siteUrl } from "@/lib/settings";
import { unanswered } from "@/lib/studio";
import { ago } from "@/lib/studioFormat";
import CommentCard from "@/components/studio/CommentCard";

export const metadata = { title: "Comments" };

export default async function StudioComments({ searchParams }: { searchParams: Promise<{ f?: string; n?: string }> }) {
  const { w } = await requireWriter();
  const sp = await searchParams;
  const posts = await (await col.posts()).find({ writer_id: w._id, status: "active" }, { projection: { title: 1, slug: 1 } }).toArray();
  const novel = posts.find((p) => p._id === parseInt(sp.n || "", 10));
  const ids = novel ? [novel._id] : posts.map((p) => p._id);
  const open = await unanswered(w._id, ids);
  const filter = sp.f === "all" ? "all" : "open";
  const comments = await col.comments();
  const list = ids.length
    ? await comments
        .find(
          filter === "open" ? { _id: { $in: open.slice(0, 60) } } : { post_id: { $in: ids }, status: "approved", writer_id: { $ne: w._id }, is_admin: { $ne: true } },
          { projection: { email: 0, ip_address: 0, msg_hash: 0 } },
        )
        .sort({ _id: -1 })
        .limit(60)
        .toArray()
    : [];
  const replies = list.length ? await comments.find({ writer_id: w._id, reply_to_id: { $in: list.map((c) => c._id) } }, { projection: { reply_to_id: 1, message: 1 } }).toArray() : [];
  const title = new Map(posts.map((p) => [p._id, p]));
  const q = (o: Record<string, string>) => {
    const u = new URLSearchParams({ ...(novel ? { n: String(novel._id) } : {}), ...(filter === "all" ? { f: "all" } : {}), ...o });
    for (const [k, v] of [...u]) if (!v) u.delete(k);
    return `?${u}`;
  };

  return (
    <>
      <h1 className="st-h1">Comments</h1>
      <p className="st-sub">Your replies show with a Writer label on your novel&apos;s page.</p>
      <div className="st-filter">
        <Link href={q({ f: "" })} className={filter === "open" ? "on" : ""} replace>
          Not replied ({open.length})
        </Link>
        <Link href={q({ f: "all" })} className={filter === "all" ? "on" : ""} replace>
          All
        </Link>
        {posts.length > 1
          ? posts.map((p) => (
              <Link key={p._id} href={q({ n: novel?._id === p._id ? "" : String(p._id) })} className={`st-ur${novel?._id === p._id ? " on" : ""}`} replace>
                {p.title}
              </Link>
            ))
          : null}
      </div>
      {list.length ? (
        list.map((c) => {
          const p = title.get(c.post_id);
          return (
            <CommentCard
              key={c._id}
              c={{
                id: c._id,
                name: c.name,
                when: ago(c.created_at),
                message: c.message,
                novel: p?.title || "",
                link: p ? `${siteUrl()}/${p.slug}/#comment-${c._id}` : "",
                liked: !!c.writer_liked,
                reported: !!c.reported,
                replies: replies.filter((r) => r.reply_to_id === c._id).map((r) => r.message),
              }}
            />
          );
        })
      ) : (
        <div className="st-list st-empty">
          <i className="fa-regular fa-comments"></i>
          {filter === "open" ? "You've replied to everyone. Nice!" : "No comments yet."}
        </div>
      )}
    </>
  );
}
