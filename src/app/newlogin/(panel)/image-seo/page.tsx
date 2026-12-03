import { requireAdmin } from "@/lib/admin";
import ImageSeoTool from "@/components/admin/ImageSeoTool";

export const metadata = { title: "Image SEO (AI)" };

export default async function ImageSeoPage() {
  await requireAdmin(true);
  return <ImageSeoTool />;
}
