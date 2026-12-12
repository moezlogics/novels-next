import Link from "next/link";
import { notFound } from "next/navigation";
import { col } from "@/lib/db";
import { ownPost, requireWriter } from "@/lib/writerAuth";
import { chapterRows } from "@/lib/chapters";
import { getSettings, siteUrl } from "@/lib/settings";
import { stateOf } from "@/lib/studio";
import { waLink } from "@/lib/studioFormat";
import { thumbUrl } from "@/lib/utils";
import { htmlToText } from "@/lib/writerText";
import { STATE } from "@/components/studio/NovelRow";
import NovelStats from "@/components/studio/NovelStats";
import ShareKit from "@/components/studio/ShareKit";
import NovelForm from "@/components/studio/NovelForm";
import CoverRequest from "@/components/studio/CoverRequest";
import TextEpisodesManager from "@/components/admin/TextEpisodesManager";

export const metadata = { title: "Novel" };

const TABS = [
  ["episodes", "Episodes"],
  ["stats", "Stats"],
  ["share", "Share"],
  ["details", "Details"],
] as const;

export default async function StudioNovel({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { w } = await requireWriter();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await ownPost(w._id, parseInt(id, 10) || 0);
  if (!p) notFound();
  const state = stateOf(p);
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "episodes";
  const s = await getSettings();
  const cat = p.category_id ? await (await col.categories()).findOne({ _id: p.category_id }, { projection: { name: 1 } }) : null;
  const url = `${siteUrl()}/${p.slug}/`;
  const wa = waLink(s.contact_whatsapp, `Assalam o Alaikum, I'm ${w.name}. I need a change on my novel "${p.title}": `);
  const st = STATE[state];

  return (
    <>
      <Link href="/studio/novels/" className="st-back">
        <i className="fa-solid fa-chevron-left"></i> Novels
      </Link>
      <div className="st-hero">
        {p.image ? <img className="st-cover lg" src={thumbUrl(p.image, 400)} alt="" /> : <span className="st-cover lg" />}
        <div style={{ minWidth: 0 }}>
          <h1 className="st-ur">{p.title}</h1>
          <div className="st-m">
            <span className={`st-tag ${st.cls}`}>{st.label}</span> {cat?.name || ""}
          </div>
          {state === "live" ? (
            <a className="st-btn g sm" style={{ marginTop: 10 }} href={url} target="_blank" rel="noreferrer">
              <i className="fa-solid fa-arrow-up-right-from-square"></i> View on site
            </a>
          ) : null}
        </div>
      </div>

      <nav className="st-seg" aria-label="Novel sections">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`?tab=${k}`} className={tab === k ? "on" : ""} aria-current={tab === k ? "page" : undefined} replace scroll={false}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "episodes" ? (
        p.read_mode === "text" ? (
          <>
            {state !== "live" ? (
              <div className="st-note" style={{ marginBottom: 12 }}>
                <i className="fa-solid fa-circle-info"></i>
                <span>Readers will see these episodes once the novel is approved and live.</span>
              </div>
            ) : null}
            <TextEpisodesManager postId={p._id} initial={await chapterRows(p._id)} endpoint="/api/studio/chapters/" writer />
          </>
        ) : (
          <div className="st-card st-empty">
            <i className="fa-regular fa-file-pdf"></i>
            This novel is read as a PDF, so it has no episodes here. To change it, message us on WhatsApp.
          </div>
        )
      ) : null}

      {tab === "stats" ? <NovelStats post={p} /> : null}

      {tab === "share" ? (
        state === "live" ? (
          <ShareKit
            url={url}
            title={p.title}
            writer={w.name}
            cover={p.image ? `/${p.image.replace(/^\/+/, "")}` : ""}
            episodes={(await chapterRows(p._id)).filter((c) => c.status === "published").length}
            site={s.site_name || "Kitab Nagri"}
          />
        ) : (
          <div className="st-card st-empty">
            <i className="fa-solid fa-share-nodes"></i>
            Sharing opens once the novel is live.
          </div>
        )
      ) : null}

      {tab === "details" ? (
        state === "live" || state === "draft" ? (
          <>
            <div className="st-card">
              <div className="st-field">
                <label>Title</label>
                <div className="st-ur">{p.title}</div>
              </div>
              <div className="st-field">
                <label>Category</label>
                <div>{cat?.name || "—"}</div>
              </div>
              <div className="st-field" style={{ marginBottom: 0 }}>
                <label>Description</label>
                <div style={{ whiteSpace: "pre-line", color: "var(--ink2)", unicodeBidi: "plaintext" }}>{htmlToText(p.description) || "—"}</div>
              </div>
            </div>
            {state === "live" ? <CoverRequest postId={p._id} current={p.image ? thumbUrl(p.image, 400) : ""} pending={!!(await (await col.coverRequests()).findOne({ post_id: p._id, status: "pending" }))} /> : null}
            <div className="st-card" style={{ display: "flex", gap: 12, alignItems: "center" }}>
              <div style={{ flex: 1, fontSize: ".9rem" }}>
                <b style={{ display: "block" }}>Want to change the title or description?</b>
                <span style={{ color: "var(--ink2)" }}>These are set by Kitab Nagri. Message us and we&apos;ll do it.</span>
              </div>
              {wa ? (
                <a className="st-btn wa sm" href={wa} target="_blank" rel="noreferrer">
                  <i className="fa-brands fa-whatsapp"></i> WhatsApp
                </a>
              ) : null}
            </div>
          </>
        ) : (
          <>
            {state === "rejected" ? (
              <div className="st-note warn" style={{ marginBottom: 12 }}>
                <i className="fa-solid fa-circle-exclamation"></i>
                <span>Not approved{p.review_note ? `: ${p.review_note}` : "."} Fix it below and send it again.</span>
              </div>
            ) : (
              <div className="st-note" style={{ marginBottom: 12 }}>
                <i className="fa-solid fa-hourglass-half"></i>
                <span>Waiting for review. You can still change these until it&apos;s approved.</span>
              </div>
            )}
            <NovelForm
              categories={(await (await col.categories()).find({}, { projection: { name: 1 } }).sort({ name: 1 }).toArray()).map((c) => ({ id: c._id, name: c.name }))}
              initial={{ id: p._id, title: p.title, category: p.category_id || 0, description: htmlToText(p.description), cover: p.image ? thumbUrl(p.image, 400) : "" }}
            />
          </>
        )
      ) : null}
    </>
  );
}
