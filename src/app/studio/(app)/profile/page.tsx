import Link from "next/link";
import { col } from "@/lib/db";
import { deviceName, requireWriter } from "@/lib/writerAuth";
import { getSettings, siteUrl } from "@/lib/settings";
import { ago, waLink } from "@/lib/studioFormat";
import { thumbUrl } from "@/lib/utils";
import { htmlToText } from "@/lib/writerText";
import ProfileForm from "@/components/studio/ProfileForm";

export const metadata = { title: "Profile" };

export default async function StudioProfile({ searchParams }: { searchParams: Promise<{ pw?: string }> }) {
  const { w, m } = await requireWriter();
  const [sp, s, logins] = await Promise.all([
    searchParams,
    getSettings(),
    (await col.writerLog()).find({ member_id: m._id, action: "Logged in" }).sort({ at: -1 }).limit(5).toArray(),
  ]);
  const wa = waLink(s.contact_whatsapp, `Assalam o Alaikum, I'm ${w.name}. I need help with my Writer Studio profile: `);
  return (
    <>
      <h1 className="st-h1">Profile</h1>
      <p className="st-sub">
        Your photo and bio show on your{" "}
        <a href={`${siteUrl()}/${w.slug}/`} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", fontWeight: 650 }}>
          writer page
        </a>
        , next to your novels and on your comments.
      </p>
      {sp.pw ? (
        <div className="st-note" style={{ marginBottom: 12 }}>
          <i className="fa-solid fa-check"></i>
          <span>Password changed. Your other devices were logged out.</span>
        </div>
      ) : null}

      <ProfileForm name={w.name} photo={w.profile_pic ? thumbUrl(w.profile_pic, 400) : ""} bio={htmlToText(w.bio || "")} shortBio={w.short_bio || ""} socials={w.socials || {}} />

      <div className="st-sec">
        <h2>Account</h2>
      </div>
      <div className="st-list">
        <div className="st-li">
          <i className="fa-regular fa-envelope" style={{ color: "var(--ink3)" }}></i>
          <span className="st-grow">
            <span className="st-t">{m.email}</span>
            <span className="st-m">Your login email. Only Kitab Nagri can change it.</span>
          </span>
        </div>
        <Link href="/studio/password/" className="st-li">
          <i className="fa-solid fa-lock" style={{ color: "var(--ink3)" }}></i>
          <span className="st-grow">
            <span className="st-t">Change password</span>
          </span>
          <i className="fa-solid fa-chevron-right"></i>
        </Link>
        <Link href="/studio/alerts/" className="st-li">
          <i className="fa-regular fa-bell" style={{ color: "var(--ink3)" }}></i>
          <span className="st-grow">
            <span className="st-t">Notifications</span>
          </span>
          <i className="fa-solid fa-chevron-right"></i>
        </Link>
        {wa ? (
          <a href={wa} target="_blank" rel="noreferrer" className="st-li">
            <i className="fa-brands fa-whatsapp" style={{ color: "#1fa855" }}></i>
            <span className="st-grow">
              <span className="st-t">Help on WhatsApp</span>
              <span className="st-m">For anything you can&apos;t change here</span>
            </span>
            <i className="fa-solid fa-chevron-right"></i>
          </a>
        ) : null}
      </div>

      {logins.length ? (
        <>
          <div className="st-sec">
            <h2>Recent logins</h2>
          </div>
          <div className="st-list">
            {logins.map((l, i) => (
              <div className="st-li" key={i}>
                <i className={/android|iphone/i.test(l.ua || "") ? "fa-solid fa-mobile-screen" : "fa-solid fa-laptop"} style={{ color: "var(--ink3)" }}></i>
                <span className="st-grow">
                  <span className="st-t">{deviceName(l.ua)}</span>
                  <span className="st-m">{ago(l.at)}</span>
                </span>
              </div>
            ))}
          </div>
          <p style={{ fontSize: ".82rem", color: "var(--ink2)", margin: "8px 2px 0" }}>Don&apos;t recognise a login? Change your password: every other device is logged out.</p>
        </>
      ) : null}

      <form action="/api/studio/logout/" method="post" style={{ marginTop: 22 }}>
        <button className="st-btn g block">
          <i className="fa-solid fa-right-from-bracket"></i> Log out
        </button>
      </form>
    </>
  );
}
