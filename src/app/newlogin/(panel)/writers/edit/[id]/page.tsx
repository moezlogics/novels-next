import { notFound } from "next/navigation";
import { col } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { siteUrl } from "@/lib/settings";
import { deviceName } from "@/lib/writerAuth";
import TermEdit from "@/components/admin/TermEdit";
import WriterLoginCard from "@/components/admin/WriterLoginCard";

export const metadata = { title: "Edit Writer" };

export default async function EditWriter({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const w = await (await col.writers()).findOne({ _id: parseInt(id, 10) });
  if (!w) notFound();
  const [m, logs] = await Promise.all([
    (await col.members()).findOne({ writer_id: w._id }),
    (await col.writerLog()).find({ writer_id: w._id }).sort({ at: -1 }).limit(15).toArray(),
  ]);
  return (
    <>
      <TermEdit kind="writers" term={{ id: w._id, name: w.name, slug: w.slug, description: w.bio, short_bio: w.short_bio, image: w.profile_pic, meta_title: w.meta_title, meta_description: w.meta_description, socials: w.socials }} {...sp} />
      <WriterLoginCard
        writerId={w._id}
        writerName={w.name}
        site={siteUrl()}
        account={m ? { email: m.email, status: m.status, mustChange: !!m.must_change_pw, lastLogin: m.last_login ? m.last_login.toISOString() : null, created: m.created_at.toISOString(), pwSaved: !!m.pw_enc } : null}
        logs={m ? logs.map((l) => ({ action: l.action, detail: l.detail || "", at: l.at.toISOString(), device: deviceName(l.ua) })) : []}
      />
    </>
  );
}
