import Link from "next/link";
import { requireWriter } from "@/lib/writerAuth";
import { writerNovels } from "@/lib/studio";
import NovelRow from "@/components/studio/NovelRow";

export const metadata = { title: "Novels" };

export default async function StudioNovels() {
  const { w } = await requireWriter();
  const novels = await writerNovels(w._id);
  return (
    <>
      <div className="st-row" style={{ justifyContent: "space-between", marginTop: 10 }}>
        <h1 className="st-h1" style={{ margin: 0 }}>
          Novels
        </h1>
        <Link href="/studio/novels/new/" className="st-btn p sm">
          <i className="fa-solid fa-plus"></i> New novel
        </Link>
      </div>
      <p className="st-sub" style={{ marginTop: 6 }}>
        Tap a novel to add episodes, see its stats or share it.
      </p>
      {novels.length ? (
        <div className="st-list">
          {novels.map((n) => (
            <NovelRow key={n.id} n={n} />
          ))}
        </div>
      ) : (
        <div className="st-list st-empty">
          <i className="fa-solid fa-feather-pointed"></i>
          Your novels will show here. Start your first one with New novel.
        </div>
      )}
    </>
  );
}
