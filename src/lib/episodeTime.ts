import { useEffect, useMemo, useState } from "react";

/** A text episode as the novel page gets it. `soon` = scheduled: `at` is its release time. */
export interface TimedEpisode {
  id: number;
  title: string;
  words: number;
  at: string;
  soon?: true;
}

const MAX_WAIT = 2 ** 31 - 1; // setTimeout limit (~24 days)

/**
 * Live episodes + the scheduled ones still to come, worked out with the reader's own clock.
 * `asOf` is the server's time at render, used until the page is running, so the first paint
 * matches the HTML. When a release time passes, the episode appears by itself (no reload).
 */
export function useEpisodes(all: TimedEpisode[], asOf: number) {
  const [now, setNow] = useState(asOf);
  const [ready, setReady] = useState(false); // dates are shown in the reader's own time zone, after load
  const nextAt = useMemo(() => {
    const t = all.filter((c) => c.soon && +new Date(c.at) > now).map((c) => +new Date(c.at));
    return t.length ? Math.min(...t) : 0;
  }, [all, now]);

  useEffect(() => {
    setNow(Date.now());
    setReady(true);
  }, []);
  useEffect(() => {
    if (!nextAt) return;
    const t = window.setTimeout(() => setNow(Date.now()), Math.min(MAX_WAIT, Math.max(500, nextAt - Date.now() + 300)));
    // phones freeze timers in the background: check again when the page comes back
    const back = () => document.visibilityState === "visible" && setNow(Date.now());
    document.addEventListener("visibilitychange", back);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [nextAt]);

  return useMemo(() => {
    const live: TimedEpisode[] = [];
    const upcoming: (TimedEpisode & { n: number })[] = [];
    all.forEach((c, i) => (c.soon && +new Date(c.at) > now ? upcoming.push({ ...c, n: i + 1 }) : live.push(c)));
    return { live, upcoming, now, ready };
  }, [all, now, ready]);
}

/** Ticks every 30 s while something is counting down. */
export function useClock(on: boolean) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    setT(Date.now());
    const i = window.setInterval(() => setT(Date.now()), 30_000);
    return () => clearInterval(i);
  }, [on]);
  return t;
}

/** "in 2 days 4 hrs" / "in 3 hrs 12 min" / "in 9 min" / "any moment now" */
export function countdown(ms: number): string {
  if (ms < 60_000) return "any moment now";
  const m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d) return `in ${d} ${d === 1 ? "day" : "days"}${h ? ` ${h} hr${h === 1 ? "" : "s"}` : ""}`;
  if (h) return `in ${h} hr${h === 1 ? "" : "s"}${mm ? ` ${mm} min` : ""}`;
  return `in ${mm} min`;
}

/** "Today at 8:00 PM" / "Tomorrow at 8:00 PM" / "Friday at 8:00 PM" / "14 Jan at 8:00 PM" */
export function releaseText(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const day0 = new Date(now);
  day0.setHours(0, 0, 0, 0);
  const days = Math.floor((+d - +day0) / 86_400_000);
  if (days <= 0) return `Today at ${time}`;
  if (days === 1) return `Tomorrow at ${time}`;
  if (days < 7) return `${d.toLocaleDateString("en-US", { weekday: "long" })} at ${time}`;
  return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} at ${time}`;
}
