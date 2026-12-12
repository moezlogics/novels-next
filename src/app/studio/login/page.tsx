import { redirect } from "next/navigation";
import { getSettings } from "@/lib/settings";
import { getWriterCtx } from "@/lib/writerAuth";
import { mediaUrl, whatsappUrl } from "@/lib/utils";
import LoginForm from "@/components/studio/LoginForm";

export const metadata = { title: "Log in" };

export default async function StudioLogin() {
  const ctx = await getWriterCtx();
  if (ctx) redirect(ctx.m.must_change_pw ? "/studio/password/" : "/studio/");
  const s = await getSettings();
  const logo = mediaUrl(s.site_logo);
  const wa = whatsappUrl(s.contact_whatsapp);
  return (
    <main className="st-auth">
      <div className="st-auth-box">
        {logo ? <img className="st-logo" src={logo} alt={s.site_name || "Kitab Nagri"} /> : null}
        <h1>Writer Studio</h1>
        <p>Log in with the email and password Kitab Nagri gave you.</p>
        <LoginForm />
        <div className="st-help">
          Forgot your password or want to publish with us?{" "}
          {wa ? (
            <a href={`${wa}?text=${encodeURIComponent("Assalam o Alaikum, I need help with my Writer Studio login.")}`} target="_blank" rel="noreferrer">
              Message us on WhatsApp
            </a>
          ) : (
            <a href="/contact/">Contact us</a>
          )}
        </div>
      </div>
    </main>
  );
}
