import Link from "next/link";
import { fmt, type StudioNovel } from "@/lib/studio";
import { thumbUrl } from "@/lib/utils";

export const STATE: Record<StudioNovel["state"], { label: string; cls: string }> = {
  live: { label: "Live", cls: "ok" },
  review: { label: "In review", cls: "warn" },
  rejected: { label: "Not approved", cls: "bad" },
  draft: { label: "Draft", cls: "" },
};

export default function NovelRow({ n }: { n: StudioNovel }) {
  const st = STATE[n.state];
  const eps = n.text ? `${n.live} episode${n.live === 1 ? "" : "s"}${n.scheduled ? ` · ${n.scheduled} scheduled` : ""}` : "PDF novel";
  return (
    <Link href={`/studio/novels/${n.id}/`} className="st-li">
      {n.image ? <img className="st-cover" src={thumbUrl(n.image, 200)} alt="" loading="lazy" /> : <span className="st-cover" />}
      <span className="st-grow">
        <span className="st-t st-ur">{n.title}</span>
        <span className="st-m">
          <span className={`st-tag ${st.cls}`}>{st.label}</span> {eps}
        </span>
        <span className="st-m">
          <i className="fa-regular fa-eye"></i> {fmt(n.views)} &nbsp; <i className="fa-solid fa-book-open-reader"></i> {fmt(n.reads)}
        </span>
      </span>
      <i className="fa-solid fa-chevron-right"></i>
    </Link>
  );
}
