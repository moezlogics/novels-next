import Link from "next/link";
import { col } from "@/lib/db";
import { requireWriter } from "@/lib/writerAuth";
import { getSettings } from "@/lib/settings";
import { waLink } from "@/lib/studioFormat";
import NovelForm from "@/components/studio/NovelForm";

export const metadata = { title: "New novel" };

export default async function NewNovel() {
  const { w } = await requireWriter();
  const [cats, s] = await Promise.all([(await col.categories()).find({}, { projection: { name: 1 } }).sort({ name: 1 }).toArray(), getSettings()]);
  const wa = waLink(s.contact_whatsapp, `Assalam o Alaikum, I'm ${w.name}. I want to send my complete novel/afsana: `);
  return (
    <>
      <Link href="/studio/novels/" className="st-back">
        <i className="fa-solid fa-chevron-left"></i> Novels
      </Link>
      <h1 className="st-h1">New novel</h1>
      <p className="st-sub">For a novel you post episode by episode. Fill this in once; then add episodes whenever you like.</p>
      <div className="st-note" style={{ margin: "14px 0 4px" }}>
        <i className="fa-solid fa-file-lines"></i>
        <span>
          Is your novel or afsana already complete? You don&apos;t need to post it here. Send us the file (Text, Word or PDF); we make the PDF and publish it under your name, and its stats show in your Novels.
          {wa ? (
            <>
              {" "}
              <a href={wa} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, color: "var(--accent)" }}>
                Send on WhatsApp
              </a>
            </>
          ) : null}
        </span>
      </div>
      <NovelForm categories={cats.map((c) => ({ id: c._id, name: c.name }))} />
    </>
  );
}
