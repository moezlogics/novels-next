import "@/styles/icons.css";
import "@/styles/studio.css";
import type { ReactNode } from "react";
import type { Viewport } from "next";
import { getSettings } from "@/lib/settings";

export const metadata = { title: { default: "Writer Studio", template: "%s · Writer Studio" }, robots: "noindex, nofollow" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };
export const dynamic = "force-dynamic";

const hex = (v: string, d: string) => (/^#[0-9a-f]{3,8}$/i.test(v || "") ? v : d);

/** Writer Studio: its own app shell (no site header/footer), never indexed. */
export default async function StudioRoot({ children }: { children: ReactNode }) {
  const s = await getSettings();
  const vars = `:root{--brand:${hex(s.theme_primary, "#0f2c5c")};--accent:${hex(s.theme_secondary, "#1a56db")}}`;
  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: vars }} />
      </head>
      <body className="st-body">{children}</body>
    </html>
  );
}
