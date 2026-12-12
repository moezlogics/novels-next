import { endMemberSession } from "@/lib/auth";
import { sameSite } from "@/lib/writerAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (sameSite(req)) await endMemberSession();
  return Response.redirect(new URL("/studio/login/", req.url), 303);
}
