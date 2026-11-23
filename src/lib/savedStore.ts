"use client";
// "Save for later" novels. The list lives in this browser for everyone (instant, works
// without an account). For signed-in readers it is also kept in their account, so it
// follows them to other devices; the account list is then the one that counts.
import { useEffect, useState } from "react";
import type { PostCard } from "./types";
import { fetchMe } from "@/components/useMe";

export type SavedItem = PostCard & { ts: number };

const KEY = "kn_saved_novels";
const EVT = "kn-saved";

function read(): SavedItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && x.id && x.slug) : [];
  } catch {
    return [];
  }
}
function write(list: SavedItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 500)));
  } catch {}
  window.dispatchEvent(new Event(EVT));
}

let memberId: number | null | undefined; // undefined = not known yet
let syncing: Promise<void> | null = null;

/** Once per page load: for a signed-in reader, copy this browser's list into the account (first time only) and take the account list. */
export function syncSaved(): Promise<void> {
  if (!syncing)
    syncing = (async () => {
      const me = await fetchMe().catch(() => null);
      memberId = me?.member?.id ?? null;
      if (!memberId) return;
      const flag = `kn_saved_merged_${memberId}`;
      let merged = false;
      try {
        merged = localStorage.getItem(flag) === "1";
      } catch {}
      const local = read();
      if (!merged && local.length) {
        const r = await fetch("/api/saved/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ post_ids: local.map((x) => x.id) }) }).catch(() => null);
        if (!r?.ok) return;
      }
      try {
        localStorage.setItem(flag, "1");
      } catch {}
      const d = await fetch("/api/saved/", { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null);
      if (d?.signedIn) write(d.items);
    })();
  return syncing;
}

export async function saveNovel(card: PostCard): Promise<string | null> {
  const list = read().filter((x) => x.id !== card.id);
  write([{ ...card, ts: Date.now() }, ...list]);
  await syncSaved();
  if (memberId) {
    const r = await fetch("/api/saved/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ post_ids: [card.id] }) }).catch(() => null);
    if (!r?.ok) {
      const d = await r?.json().catch(() => null);
      write(read().filter((x) => x.id !== card.id));
      return d?.error || "Could not save. Check your internet.";
    }
  }
  return null;
}

export async function unsaveNovel(id: number) {
  write(read().filter((x) => x.id !== id));
  await syncSaved();
  if (memberId) await fetch(`/api/saved/?post_id=${id}`, { method: "DELETE" }).catch(() => null);
}

/** The saved list, kept up to date across components and tabs. `ready` = synced with the account. */
export function useSaved() {
  const [list, setList] = useState<SavedItem[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const up = () => setList(read());
    up();
    window.addEventListener(EVT, up);
    const onStorage = (e: StorageEvent) => e.key === KEY && up();
    window.addEventListener("storage", onStorage);
    let alive = true;
    syncSaved().finally(() => alive && (up(), setReady(true)));
    return () => {
      alive = false;
      window.removeEventListener(EVT, up);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return { list, ready };
}
