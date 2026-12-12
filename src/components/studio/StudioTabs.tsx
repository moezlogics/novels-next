"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/studio/", label: "Home", icon: "fa-solid fa-house", match: (p: string) => p === "/studio/" || p === "/studio" },
  { href: "/studio/novels/", label: "Novels", icon: "fa-solid fa-book-open", match: (p: string) => p.startsWith("/studio/novels") },
  { href: "/studio/comments/", label: "Comments", icon: "fa-solid fa-comments", match: (p: string) => p.startsWith("/studio/comments") },
  { href: "/studio/profile/", label: "Profile", icon: "fa-solid fa-user", match: (p: string) => p.startsWith("/studio/profile") || p.startsWith("/studio/alerts") },
];

export default function StudioTabs({ unanswered }: { unanswered: number }) {
  const path = usePathname() || "";
  return (
    <nav className="st-tabs" aria-label="Writer Studio">
      {TABS.map((t) => {
        const on = t.match(path);
        return (
          <Link key={t.href} href={t.href} className={`st-tab${on ? " on" : ""}`} aria-current={on ? "page" : undefined}>
            <i className={t.icon}></i>
            {t.label}
            {t.label === "Comments" && unanswered ? <span className="st-dot">{unanswered > 9 ? "9+" : unanswered}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
