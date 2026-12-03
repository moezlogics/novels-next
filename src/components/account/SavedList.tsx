"use client";
import Link from "next/link";
import { unsaveNovel, useSaved } from "@/lib/savedStore";
import { coverSrcSet, placeholderCover, thumbUrl } from "@/lib/utils";

/** The reader's saved novels. A tap opens the novel's own page. */
export default function SavedList() {
  const { list, ready } = useSaved();
  if (!list.length)
    return ready ? (
      <div className="acct-empty">
        <i className="fa-solid fa-bookmark"></i>
        <h2>No saved novels yet</h2>
        <p>Open any novel and tap “Save”. It will wait for you here.</p>
        <Link href="/" className="acct-btn acct-btn-primary">
          Browse novels
        </Link>
      </div>
    ) : (
      <p className="saved-loading">Loading…</p>
    );
  return (
    <>
      <p className="saved-count">
        {list.length} {list.length === 1 ? "novel" : "novels"} saved
      </p>
      <div className="saved-grid">
        {list.map((p) => (
          <div key={p.id} className="saved-item">
            <Link href={`/${p.slug}/`} className="saved-link">
              <span className="book-cover-wrapper">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="book-cover-img" src={p.image ? thumbUrl(p.image, 400) : placeholderCover(p.title)} srcSet={p.image ? coverSrcSet(p.image) : undefined} sizes="(min-width: 1024px) 18vw, (min-width: 640px) 30vw, 46vw" alt={`${p.title} novel cover`} loading="lazy" decoding="async" width={300} height={375} />
              </span>
              <b>{p.title}</b>
              {p.writer_name ? <small>{p.writer_name}</small> : null}
            </Link>
            <button type="button" className="saved-remove" onClick={() => unsaveNovel(p.id)} aria-label={`Remove ${p.title} from saved`}>
              Remove
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
