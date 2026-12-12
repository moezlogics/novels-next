/** Where a visitor stopped in a text novel (this device). */
export interface TextProgress {
  id: number; // episode (chapter) id
  r: number; // 0–1 how far down the episode
  t: number; // when
}

const key = (pid: number) => `kn-tr:${pid}`;
const doneKey = (pid: number) => `kn-tr-done:${pid}`;

export function readProgress(pid: number): TextProgress | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(pid)) || "null");
    return v && typeof v.id === "number" ? v : null;
  } catch {
    return null;
  }
}

export function saveProgress(pid: number, id: number, r: number) {
  try {
    localStorage.setItem(key(pid), JSON.stringify({ id, r: Math.round(r * 1000) / 1000, t: Date.now() }));
  } catch {
    /* storage full / private mode */
  }
}

export function readDone(pid: number): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(doneKey(pid)) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "number") : [];
  } catch {
    return [];
  }
}

export function markDone(pid: number, id: number) {
  const d = readDone(pid);
  if (d.includes(id)) return;
  try {
    localStorage.setItem(doneKey(pid), JSON.stringify([...d, id].slice(-3000)));
  } catch {
    /* ignore */
  }
}
