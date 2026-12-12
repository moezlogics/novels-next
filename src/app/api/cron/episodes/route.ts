import { timingSafeEqual } from "node:crypto";
import { cronKey } from "@/lib/cronKey";
import { publishDue } from "@/lib/chapters";

export const dynamic = "force-dynamic";

/** Every minute (instrumentation.ts): scheduled episodes whose time has come go live. */
export async function GET(req: Request) {
  const got = Buffer.from(req.headers.get("x-kn-cron") || "");
  const want = Buffer.from(cronKey());
  if (got.length !== want.length || !timingSafeEqual(got, want)) return new Response("Not found", { status: 404 });
  const published = await publishDue().catch(() => -1);
  return Response.json({ published }, { headers: { "Cache-Control": "no-store" } });
}
