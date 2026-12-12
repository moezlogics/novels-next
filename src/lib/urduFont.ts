/**
 * Jameel Noori Nastaleeq for the text reader only. It is never part of normal pages:
 * it loads when the reader opens (or the moment a finger touches "Read"), once.
 * The file has a versioned name and a one-year cache, so after the first time it
 * comes from the phone's cache at once. (WOFF2, Urdu letters only: 5.4 MB instead of 10.8 MB.)
 */
export const URDU_FONT_FAMILY = "KN Nastaleeq";
const FILE = "/fonts/jameel-noori-nastaleeq-v1.woff2";
const SIZE = 5391404;

let ready = false;
let loading: Promise<boolean> | null = null;
const watchers = new Set<(pct: number) => void>();
const emit = (p: number) => watchers.forEach((f) => f(p));

/** Download progress 0–100 while the font loads for the first time. */
export function watchUrduFont(f: (pct: number) => void) {
  watchers.add(f);
  return () => void watchers.delete(f);
}

export const urduFontReady = () => ready;

export function loadUrduFont(): Promise<boolean> {
  if (ready) return Promise.resolve(true);
  if (loading) return loading;
  if (typeof window === "undefined" || typeof FontFace === "undefined" || !document.fonts) return Promise.resolve(false);
  loading = (async () => {
    try {
      const r = await fetch(FILE, { cache: "force-cache" });
      if (!r.ok) throw new Error(String(r.status));
      let buf: ArrayBuffer;
      if (r.body) {
        const total = (!r.headers.get("content-encoding") && Number(r.headers.get("content-length"))) || SIZE;
        const reader = r.body.getReader();
        const parts: Uint8Array[] = [];
        let got = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          got += value.length;
          emit(Math.min(99, Math.round((got * 100) / total)));
        }
        const all = new Uint8Array(got);
        let at = 0;
        for (const p of parts) {
          all.set(p, at);
          at += p.length;
        }
        buf = all.buffer;
      } else buf = await r.arrayBuffer();
      const face = new FontFace(URDU_FONT_FAMILY, buf);
      await face.load();
      document.fonts.add(face);
      ready = true;
      emit(100);
      return true;
    } catch {
      loading = null; // bad network: tried again next time
      return false;
    }
  })();
  return loading;
}
