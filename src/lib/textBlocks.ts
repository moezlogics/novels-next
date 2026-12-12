/**
 * Text episodes are stored as plain text: one paragraph per line.
 * A line of only *** / --- / ◆◆◆ is a scene break; "## Heading" is a heading.
 */
export type TextBlock = { k: "p" | "h"; t: string } | { k: "br" };

const BREAK = /^([*\-_=~•◆◇❖۞✦.]\s*){3,}$/;

export function textBlocks(body: string): TextBlock[] {
  const out: TextBlock[] = [];
  for (const raw of body.replace(/\r\n?/g, "\n").split("\n")) {
    const s = raw.replace(/[\t ]+/g, " ").trim();
    if (!s) continue;
    if (BREAK.test(s)) {
      if (out.length && out[out.length - 1].k !== "br") out.push({ k: "br" });
    } else if (/^#{1,4}\s+\S/.test(s)) out.push({ k: "h", t: s.replace(/^#+\s+/, "") });
    else out.push({ k: "p", t: s });
  }
  return out;
}

export function countWords(body: string) {
  return (body.match(/\S+/g) || []).length;
}

/** "~6 min" at a relaxed Urdu reading speed. */
export function readMinutes(words: number) {
  return Math.max(1, Math.round(words / 180));
}
