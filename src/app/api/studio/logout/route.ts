import { endMemberSession, endStudioAs, studioAs } from "@/lib/auth";
import { sameSite } from "@/lib/writerAuth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameSite(req)) return Response.redirect(new URL("/studio/login/", req.url), 303);
  // an admin inside a writer's Studio goes back to that writer in the admin panel
  const as = await studioAs();
  await endStudioAs();
  if (as) return Response.redirect(new URL(`/newlogin/writers/edit/${as.m.writer_id}/#writer-login`, req.url), 303);
  await endMemberSession();
  return Response.redirect(new URL("/studio/login/", req.url), 303);
}
