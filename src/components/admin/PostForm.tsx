import Link from "next/link";
import type { Post } from "@/lib/types";
import { CategoryPicker, ConfirmButton, ImageField, RichText, SeoBox, SlugInput, Submit } from "./Fields";
import DriveTools from "./DriveTools";
import EpisodesEditor from "./EpisodesEditor";
import RelatedPicker from "./RelatedPicker";
import TextEpisodesManager from "./TextEpisodesManager";
import { chapterRows } from "@/lib/chapters";
import { savePost, deletePost } from "@/app/newlogin/(panel)/posts/actions";
import { siteUrl } from "@/lib/settings";

function dt(d?: Date) {
  if (!d) return "";
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
}

/** What changing the link will do, in plain words. */
function slugHelp(p?: Post | null) {
  if (!p) return undefined;
  const since = p.status === "active" ? p.first_live_at || p.posted_date : null;
  const old = !!since && Date.now() - new Date(since).getTime() > 24 * 3600 * 1000;
  return old
    ? "This novel has been live for more than a day. If you change the link, the old link will keep working (it moves readers here)."
    : "You can still change this link freely: the novel is a draft or new, so no redirect is made.";
}

export default async function PostForm({ post, cats, writers, series }: { post?: Post | null; cats: { id: number; name: string }[]; writers: { id: number; name: string }[]; series: { id: number; name: string }[] }) {
  const p = post;
  const chapters = p ? await chapterRows(p._id) : [];
  const textMode = p?.read_mode === "text";
  return (
    <>
      <form action={savePost}>
        {p ? <input type="hidden" name="id" value={p._id} /> : null}
        <div className="a-main-side">
          <div>
            <div className="a-card">
              <div className="a-field">
                <label>Novel Title *</label>
                <input type="text" name="title" defaultValue={p?.title} required placeholder="e.g. Jannat Ke Pattay" style={{ fontSize: "1.05rem", fontWeight: 700 }} />
              </div>
              <SlugInput withWriter help={slugHelp(p)} defaultValue={p?.slug} prefix={`${siteUrl().replace(/^https?:\/\//, "")}/`} />
              <div className="a-field" style={{ marginBottom: 0 }}>
                <label>Description</label>
                <RichText name="description" defaultValue={p?.description || ""} />
              </div>
            </div>

            <div className="a-card">
              <h3>
                <i className="fa-solid fa-book-open"></i> How readers get this novel
              </h3>
              <div className="pf-mode" role="radiogroup" aria-label="Reading mode">
                <label>
                  <input type="radio" name="read_mode" value="file" defaultChecked={!textMode} />
                  <i className="fa-solid fa-file-pdf"></i>
                  <b>PDF / links</b>
                  <small>Google Drive or other links: complete novel or parts. Read + download.</small>
                </label>
                <label>
                  <input type="radio" name="read_mode" value="text" defaultChecked={textMode} />
                  <i className="fa-solid fa-book-open-reader"></i>
                  <b>Online reader (text episodes)</b>
                  <small>Write or paste Urdu episodes here. Read only on the site, no download.</small>
                </label>
              </div>
              <div className="pf-text">
                {p ? (
                  <TextEpisodesManager postId={p._id} initial={chapters} />
                ) : (
                  <p className="a-muted" style={{ fontSize: ".88rem" }}>
                    Press <b>Publish</b> (or save as Draft) first. Then you can add the episodes here.
                  </p>
                )}
                <small className="a-muted" style={{ display: "block" }}>
                  When the novel is complete, choose <b>PDF / links</b> and add the Drive link: the text episodes leave the site (they stay saved here).
                </small>
              </div>
              <div className="pf-file">
              <div className="a-field">
                <label>Read Online URL</label>
                <input type="url" name="read_online_url" defaultValue={p?.read_online_url} placeholder="https://drive.google.com/file/d/…/view" />
                <small>The complete novel (Google Drive share link, “Anyone with the link → Viewer”). Leave empty if the novel is only in episodes. Drive links open in our reader; any other link (Mega, MediaFire, own server…) opens directly with nofollow.</small>
              </div>
              <EpisodesEditor initial={p?.episodes || []} />
              <label className="a-check" style={{ marginBottom: 12 }}>
                <input type="checkbox" name="same_download" value="1" defaultChecked={!p || p.download_url === p.read_online_url} /> Download link is the same file
              </label>
              <div className="a-field dl-diff">
                <label>Download URL (different file)</label>
                <input type="url" name="download_url" defaultValue={p?.download_url !== p?.read_online_url ? p?.download_url : ""} placeholder="https://drive.google.com/…" />
              </div>
              <div className="a-grid a-g3">
                <div className="a-field">
                  <label>File Size</label>
                  <input type="text" name="file_size" defaultValue={p?.file_size} placeholder="e.g. 14 MB" />
                </div>
                <div className="a-field">
                  <label>File Format</label>
                  <input type="text" name="file_type" defaultValue={p?.file_type || "PDF"} />
                </div>
                <div className="a-field">
                  <label>Pages</label>
                  <input type="number" name="pages" defaultValue={p?.pages ?? ""} min={1} />
                </div>
              </div>
              <DriveTools />
              <details className="pf-words" open={!!(p?.btn_read || p?.btn_download || p?.ep_heading)}>
                <summary>
                  <i className="fa-solid fa-pen"></i> Button and list text <small className="a-muted">(optional)</small>
                </summary>
                <p className="a-muted" style={{ fontSize: ".8rem", margin: "8px 0 12px" }}>
                  Leave a box empty to keep the usual text.
                </p>
                <div className="a-grid a-g3">
                  <div className="a-field">
                    <label>Read button</label>
                    <input type="text" name="btn_read" maxLength={40} defaultValue={p?.btn_read || ""} placeholder="Read Online Free" />
                  </div>
                  <div className="a-field">
                    <label>Download button</label>
                    <input type="text" name="btn_download" maxLength={40} defaultValue={p?.btn_download || ""} placeholder="Download Free" />
                    <small>The file size is added by itself.</small>
                  </div>
                  <div className="a-field">
                    <label>Heading above the episode list</label>
                    <input type="text" name="ep_heading" maxLength={30} list="pf-ep-heading" defaultValue={p?.ep_heading || ""} placeholder="Episodes" />
                    <small>Shown as &quot;Parts (3)&quot;: the number is added by itself.</small>
                  </div>
                </div>
                <datalist id="pf-ep-heading">
                  <option value="Parts" />
                  <option value="Aqsaat" />
                  <option value="Hissay" />
                  <option value="Chapters" />
                </datalist>
              </details>
              </div>
            </div>

            <div className="a-card">
              <h3>
                <i className="fa-solid fa-magnifying-glass"></i> SEO
              </h3>
              <SeoBox autoNovel={!p} title={p?.meta_title} description={p?.meta_description} url={`${siteUrl()}/${p?.slug || "novel-slug"}/`} fallbackTitle={p?.title} />
            </div>
          </div>

          <div>
            <div className="a-card">
              <h3>
                <i className="fa-solid fa-paper-plane"></i> Publish
              </h3>
              <div className="a-field">
                <label>Status</label>
                <select name="status" defaultValue={p?.status || "active"}>
                  <option value="active">Published</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
              <div className="a-field">
                <label>Publish date</label>
                <input type="datetime-local" name="posted_date" defaultValue={dt(p?.posted_date)} />
              </div>
              <label className="a-check" style={{ marginBottom: 14 }}>
                <input type="checkbox" name="is_featured" value="1" defaultChecked={p?.is_featured} /> Featured novel
              </label>
              <div className="a-row">
                <Submit>
                  <i className="fa-solid fa-floppy-disk"></i> {p ? "Update" : "Publish"}
                </Submit>
                {p ? (
                  <a href={`/${p.slug}/`} target="_blank" className="a-btn a-btn-g">
                    <i className="fa-solid fa-eye"></i> View
                  </a>
                ) : null}
              </div>
              {p ? (
                <p className="a-muted" style={{ fontSize: ".78rem", marginBottom: 0 }}>
                  {p.views || 0} views · {p.reads || 0} reads · {p.downloads || 0} downloads
                </p>
              ) : null}
            </div>

            <div className="a-card">
              <ImageField name="image" current={p?.image} label="Cover Image" help="Auto-converted to WebP with 200/400px thumbnails." />
            </div>

            <div className="a-card">
              <div className="a-field">
                <label>Writer</label>
                <select name="writer_id" defaultValue={p?.writer_id ?? ""}>
                  <option value="">— Select writer —</option>
                  {writers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="a-field">
                <label>…or add a new writer</label>
                <input type="text" name="new_writer" placeholder="New writer name" />
              </div>
            </div>

            <div className="a-card">
              <CategoryPicker cats={cats} selected={p?.category_ids || []} primary={p?.category_id ?? null} />
            </div>

            <div className="a-card">
              <RelatedPicker selected={p?.related_ids || []} currentId={p?._id} />
            </div>

            <div className="a-card">
              <h3>
                <i className="fa-solid fa-layer-group"></i> Series / Seasons
              </h3>
              <div className="a-field">
                <label>Series</label>
                <select name="series_id" defaultValue={p?.series_id ?? ""}>
                  <option value="">— Not part of a series —</option>
                  {series.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="a-field">
                <label>…or new series name</label>
                <input type="text" name="new_series" placeholder="e.g. Tum Jo Aye Zindagi Main" />
              </div>
              <div className="a-field" style={{ marginBottom: 0 }}>
                <label>Season number</label>
                <input type="number" name="season_number" min={1} defaultValue={p?.season_number ?? ""} placeholder="1" />
              </div>
            </div>
          </div>
        </div>
      </form>
      {p ? (
        <form action={deletePost} className="a-card a-row" style={{ borderColor: "rgba(239,68,68,.35)" }}>
          <input type="hidden" name="id" value={p._id} />
          <div style={{ flex: 1 }}>
            <b>Delete this novel</b>
            <div className="a-muted" style={{ fontSize: ".82rem" }}>
              Removes the novel and its comments permanently.
            </div>
          </div>
          <ConfirmButton message="Delete this novel permanently? This cannot be undone.">
            <i className="fa-solid fa-trash-can"></i> Delete
          </ConfirmButton>
          <Link href="/newlogin/posts/" className="a-btn a-btn-g a-btn-sm">
            Back to list
          </Link>
        </form>
      ) : null}
    </>
  );
}
