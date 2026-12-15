import Link from "next/link";
import type { ReactNode } from "react";
import { requireWriter } from "@/lib/writerAuth";
import { unanswered, unreadNotes } from "@/lib/studio";
import StudioTabs from "@/components/studio/StudioTabs";
import Avatar from "@/components/studio/Avatar";

/** Writer Studio app: top bar (photo, bell), page, bottom tabs (left rail on big screens). */
export default async function StudioApp({ children }: { children: ReactNode }) {
  const { w, admin } = await requireWriter();
  const [unread, open] = await Promise.all([unreadNotes(w._id), unanswered(w._id)]);
  return (
    <>
      <header className="st-top">
        <Link href="/studio/profile/" className="st-me">
          <Avatar src={w.profile_pic} name={w.name} />
          <b>Writer Studio</b>
        </Link>
        <span className="st-sp" />
        {admin ? (
          // an admin opened this writer's Studio from the admin panel
          <form action="/api/studio/logout/" method="post">
            <button className="st-as" title={`You are in ${w.name}'s Studio as admin (${admin.username}). Click to go back to the admin panel.`}>
              <i className="fa-solid fa-user-shield"></i> Admin view <span>Exit</span>
            </button>
          </form>
        ) : null}
        <Link href="/studio/alerts/" className="st-icon-btn" aria-label={unread ? `${unread} new notifications` : "Notifications"}>
          <i className="fa-regular fa-bell"></i>
          {unread ? <span className="st-dot">{unread > 9 ? "9+" : unread}</span> : null}
        </Link>
      </header>
      <main className="st-main">{children}</main>
      <StudioTabs unanswered={open.length} />
    </>
  );
}
