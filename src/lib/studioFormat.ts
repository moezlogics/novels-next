/* Small display helpers for Writer Studio (server and client). Times are Pakistan time. */

const TZ = "Asia/Karachi";

export function when(d: Date | string | null | undefined, withTime = true): string {
  if (!d) return "";
  const t = new Date(d);
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: TZ });
  const now = new Date();
  const time = t.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  const today = day(now);
  const k = day(t);
  const label =
    k === today
      ? "Today"
      : k === day(new Date(+now + 864e5))
        ? "Tomorrow"
        : k === day(new Date(+now - 864e5))
          ? "Yesterday"
          : Math.abs(+t - +now) < 6 * 864e5
            ? t.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" })
            : t.toLocaleDateString("en-GB", { timeZone: TZ, day: "numeric", month: "short", ...(t.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
  return withTime ? `${label} at ${time}` : label;
}

export function ago(d: Date | string): string {
  const s = Math.max(0, (Date.now() - +new Date(d)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return when(d, false);
}

export function waLink(num: string, text: string): string {
  let d = String(num || "").replace(/\D+/g, "");
  if (/^03\d{9}$/.test(d)) d = "92" + d.slice(1);
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : "";
}
