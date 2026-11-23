"use client";
// Reader notes: one private note per novel ("I'm on page 23", favourite lines, anything).
// Kept in this browser for everyone; signed-in readers also keep it in their account so it
// is there on their other devices. When both exist, the newer one wins.
import { fetchMe } from "@/components/useMe";

export interface Note {
  text: string;
  page: number;
  ts: number;
}

const key = (pid: number) => `kn_note_${pid}`;
const EMPTY: Note = { text: "", page: 0, ts: 0 };

export function getNote(pid: number): Note {
  try {
    const v = JSON.parse(localStorage.getItem(key(pid)) || "null");
    if (v && typeof v === "object") return { text: String(v.text || ""), page: +v.page || 0, ts: +v.ts || 0 };
  } catch {}
  return EMPTY;
}

function store(pid: number, n: Note) {
  try {
    if (!n.text.trim() && !n.page) localStorage.removeItem(key(pid));
    else localStorage.setItem(key(pid), JSON.stringify(n));
  } catch {}
}

async function signedIn() {
  const me = await fetchMe().catch(() => null);
  return !!me?.member;
}

/** Save locally at once; push to the account (if signed in). */
export async function saveNote(pid: number, text: string, page: number): Promise<boolean> {
  const n = { text: text.slice(0, 5000), page: Math.max(0, page | 0), ts: Date.now() };
  store(pid, n);
  if (!(await signedIn())) return true;
  const r = await fetch("/api/notes/", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ post_id: pid, ...n }), keepalive: true }).catch(() => null);
  return !!r?.ok;
}

/** Newest of this browser's note and the account's note. */
export async function loadNote(pid: number): Promise<Note> {
  const local = getNote(pid);
  if (!(await signedIn())) return local;
  const d = await fetch(`/api/notes/?post_id=${pid}`, { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => null);
  const remote: Note | null = d?.note || null;
  if (remote && remote.ts > local.ts) {
    store(pid, remote);
    return remote;
  }
  if (local.ts && (!remote || local.ts > remote.ts)) void fetch("/api/notes/", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ post_id: pid, ...local }) }).catch(() => null);
  return local;
}
