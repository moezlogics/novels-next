import { getSettings } from "@/lib/settings";
import { adsTxtLine } from "@/lib/ads";

export const revalidate = 3600;

export async function GET() {
  const s = await getSettings();
  const baseLine = s.ads_client ? adsTxtLine(s.ads_client) : "";
  const extra = (s.ads_txt_extra || "").trim();
  const body = [baseLine, extra].filter(Boolean).join("\n");
  if (!body) return new Response("", { status: 404 });
  return new Response(body + "\n", {
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
