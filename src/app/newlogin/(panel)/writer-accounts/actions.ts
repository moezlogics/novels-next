"use server";
import { revalidatePath } from "next/cache";
import { col } from "@/lib/db";
import { back, int, requireAdmin } from "@/lib/admin";

const PATH = "/newlogin/writer-accounts/";

/** Delete a writer's Studio login from the accounts list. The writer profile and novels stay. */
export async function deleteWriterLogin(fd: FormData) {
  await requireAdmin();
  const members = await col.members();
  const m = await members.findOne({ _id: int(fd, "member_id") || 0, writer_id: { $ne: null } });
  if (!m) back(PATH, "Login not found.", "err");
  await members.deleteOne({ _id: m._id });
  revalidatePath(`/newlogin/writers/edit/${m.writer_id}/`);
  back(PATH, `Login deleted (${m.email}). The writer profile and novels are unchanged.`);
}
