import Link from "next/link";
import { requireWriter } from "@/lib/writerAuth";
import PasswordForm from "@/components/studio/PasswordForm";

export const metadata = { title: "Password" };

export default async function StudioPassword() {
  const { m, w } = await requireWriter(true);
  const first = !!m.must_change_pw;
  return (
    <main className="st-auth">
      <div className="st-auth-box">
        <h1>{first ? `Welcome, ${w.name}` : "Change password"}</h1>
        <p>{first ? "Before you start, set your own password. Only you will know it." : "Other phones and computers will be logged out."}</p>
        <PasswordForm first={first} />
        {!first ? (
          <div className="st-help">
            <Link href="/studio/profile/">Back to profile</Link>
          </div>
        ) : null}
      </div>
    </main>
  );
}
