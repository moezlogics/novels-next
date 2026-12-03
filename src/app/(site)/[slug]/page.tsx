import "@/styles/single.css";
import type { Metadata } from "next";
import { notFound, permanentRedirect, redirect } from "next/navigation";
import { findRedirect } from "@/lib/redirects";
import { fillTitle, getSettings, siteUrl } from "@/lib/settings";
import { getArchive, getCategory, getComments, getImageText, getNovel, getPage, getWriter, resolveSlug } from "@/lib/data";
import { buildMeta, ogImage } from "@/lib/seo";
import { termDescription, termTitle } from "@/lib/termSeo";
import { excerpt } from "@/lib/utils";
import NovelView from "@/components/novel/NovelView";
import ArchiveView from "@/components/site/ArchiveView";
import CustomPageView from "@/components/site/CustomPageView";

export const revalidate = 3600;
export const dynamicParams = true;

export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const [s, r] = await Promise.all([getSettings(), resolveSlug(slug)]);
  const base = siteUrl();
  if (r.kind === "post") {
    const n = await getNovel(r.id);
    if (!n) return {};
    return buildMeta(s, base, {
      title: n.meta_title || fillTitle(s, s.seo_tpl_novel, { title: n.title, writer: n.writer?.name || "" }),
      description: n.meta_description || excerpt(n.description, 155),
      path: `/${n.slug}/`,
      image: ogImage(n.image, base),
      imageAlt: n.image ? (await getImageText([n.image]))[n.image]?.alt : undefined,
      type: "article",
      author: n.writer?.name,
      published: n.posted_date,
      modified: n.updated_at,
    });
  }
  if (r.kind === "category") {
    const c = await getCategory(r.id);
    if (!c) return {};
    const { total } = await getArchive({ categoryId: c.id }, 1, 12);
    return buildMeta(s, base, {
      title: termTitle(s, "category", c.name, c.meta_title),
      description: termDescription("category", c.name, total, c.meta_description),
      path: `/${c.slug}/`,
      image: c.image ? ogImage(c.image, base) : undefined,
    });
  }
  if (r.kind === "writer") {
    const w = await getWriter(r.id);
    if (!w) return {};
    const { total } = await getArchive({ writerId: w.id }, 1, 12);
    return buildMeta(s, base, {
      title: termTitle(s, "writer", w.name, w.meta_title),
      description: termDescription("writer", w.name, total, w.meta_description),
      path: `/${w.slug}/`,
      image: w.profile_pic ? ogImage(w.profile_pic, base) : undefined,
    });
  }
  if (r.kind === "page") {
    const p = await getPage(r.id);
    if (!p) return {};
    return buildMeta(s, base, {
      title: p.meta_title || fillTitle(s, s.seo_tpl_page, { title: p.title }),
      description: p.meta_description || excerpt(p.content, 155),
      path: `/${p.slug}/`,
      published: p.created_at,
      modified: p.updated_at,
    });
  }
  return { title: "Page Not Found", robots: "noindex, follow" };
}

export default async function SlugPage({ params }: Props) {
  const { slug } = await params;
  const r = await resolveSlug(slug);
  if (r.kind === "post") {
    const [novel, comments] = await Promise.all([getNovel(r.id), getComments(r.id)]);
    if (!novel) notFound();
    return <NovelView novel={novel} comments={comments} />;
  }
  if (r.kind === "category" || r.kind === "writer") return <ArchiveView kind={r.kind} id={r.id} />;
  if (r.kind === "page") {
    const p = await getPage(r.id);
    if (!p) notFound();
    return <CustomPageView page={p} />;
  }
  const rd = await findRedirect(`/${slug}/`);
  if (rd) (rd.code === 302 ? redirect : permanentRedirect)(rd.to);
  notFound();
}
