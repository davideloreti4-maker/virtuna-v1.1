import { normWord as norm } from "./beat-text";

export interface DiffToken { text: string; changed: boolean }

/** Your line's words, marked where they differ from theirs (LCS over normalized words). */
export function changedWords(theirs: string | null, yours: string | null): { tokens: DiffToken[]; same: boolean } {
  if (!yours) return { tokens: [], same: false };
  const y = yours.trim().split(/\s+/u);
  if (!theirs) return { tokens: y.map((text) => ({ text, changed: true })), same: false };
  const t = theirs.trim().split(/\s+/u).map(norm);
  const yn = y.map(norm);
  const L: number[][] = Array.from({ length: t.length + 1 }, () => new Array<number>(yn.length + 1).fill(0));
  for (let i = t.length - 1; i >= 0; i--)
    for (let j = yn.length - 1; j >= 0; j--)
      L[i]![j] = t[i] === yn[j] ? 1 + L[i + 1]![j + 1]! : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const keep = new Set<number>();
  for (let i = 0, j = 0; i < t.length && j < yn.length; ) {
    if (t[i] === yn[j]) { keep.add(j); i++; j++; }
    else if (L[i + 1]![j]! >= L[i]![j + 1]!) i++;
    else j++;
  }
  const tokens = y.map((text, j) => ({ text, changed: !keep.has(j) && norm(text) !== "" }));
  return { tokens, same: tokens.every((x) => !x.changed) && t.join(" ") === yn.join(" ") };
}
