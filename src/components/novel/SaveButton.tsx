"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { PostCard } from "@/lib/types";
import { saveNovel, unsaveNovel, useSaved } from "@/lib/savedStore";

/** Round bookmark on the novel cover: keeps the novel in the reader's Saved list for later. */
export default function SaveButton({ card }: { card: PostCard }) {
  const { list } = useSaved();
  const saved = list.some((x) => x.id === card.id);
  const [toast, setToast] = useState<{ msg: string; link: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    if (saved) {
      await unsaveNovel(card.id);
      setToast({ msg: "Removed from saved", link: false });
    } else {
      const err = await saveNovel(card);
      setToast(err ? { msg: err, link: false } : { msg: "Saved for later", link: true });
    }
    setBusy(false);
  };
  return (
    <>
      <button type="button" className={`sp-save${saved ? " on" : ""}`} onClick={toggle} aria-pressed={saved} disabled={busy} aria-label={saved ? "Saved — tap to remove" : "Save for later"} title={saved ? "Saved" : "Save for later"}>
        <i className="fa-solid fa-bookmark"></i>
      </button>
      {toast ? (
        <div className="sp-save-toast" role="status">
          <span>{toast.msg}</span>
          {toast.link ? (
            <Link href="/saved/" rel="nofollow">
              View list
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
