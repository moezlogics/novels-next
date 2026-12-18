/**
 * PDF / links novels: texts an admin can change per novel (novel edit → "Button and list text").
 * Empty fields keep the usual text.
 */
export type NovelWords = { read: string; download: string; list: string };

export const DEFAULT_WORDS: NovelWords = { read: "Read Online Free", download: "Download Free", list: "Episodes" };

export function novelWords(p: { btn_read?: string | null; btn_download?: string | null; ep_heading?: string | null }): NovelWords {
  return {
    read: p.btn_read?.trim() || DEFAULT_WORDS.read,
    download: p.btn_download?.trim() || DEFAULT_WORDS.download,
    list: p.ep_heading?.trim() || DEFAULT_WORDS.list,
  };
}
