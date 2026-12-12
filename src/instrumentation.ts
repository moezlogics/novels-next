/**
 * Runs once when the server starts. Starts a small timer that asks the site, every
 * minute, to put scheduled text episodes live (/api/cron/episodes). Through the site's
 * own URL, because refreshing cached pages only works inside a request.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const g = globalThis as { __knEpisodeTimer?: unknown };
  if (g.__knEpisodeTimer) return;
  const { cronKey } = await import("./lib/cronKey");
  const tick = async () => {
    const port = process.env.PORT; // set by `next start` / `next dev` once it listens
    if (!port) return;
    try {
      await fetch(`http://127.0.0.1:${port}/api/cron/episodes/`, { headers: { "x-kn-cron": cronKey() }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    } catch {}
  };
  const t = setInterval(tick, 60_000);
  t.unref?.();
  g.__knEpisodeTimer = t;
  setTimeout(tick, 15_000).unref?.();
}
