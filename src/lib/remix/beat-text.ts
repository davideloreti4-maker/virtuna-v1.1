/**
 * Beat speech as the page shows it (remix page spec §5.2, 2026-12-11).
 *
 * The decode writes a CUMULATIVE transcript: 37 of 76 real beats start with words already said at the end of the
 * previous beat. Only that boundary overlap is removed; repeats elsewhere are the format's own and stay.
 */
const NOISE = /\[[^\]]*\]/gu;

export function cleanSpeech(text: string | null): string | null {
  if (!text) return null;
  const out = text.replace(NOISE, " ").replace(/\s+/gu, " ").trim();
  return out.length > 0 ? out : null;
}

/**
 * One word as the remix helpers compare it: NFC, lower case, letters + marks + digits + apostrophe only.
 * Marks (\p{M}) stay: Gurmukhi vowel signs carry inflection (ਕਰਦਾ ≠ ਕਰਦੀ). Curly apostrophes (’ ‘ ʼ) become `'`, so
 * `Let's` == `Let’s`, while the apostrophe itself stays so contractions keep apart (`we'll` ≠ `well`).
 */
const APOSTROPHES = /[’‘ʼ]/gu;
export const normWord = (token: string): string =>
  token.normalize("NFC").toLowerCase().replace(APOSTROPHES, "'").replace(/[^\p{L}\p{M}\p{N}']/gu, "");

export function stripBoundaryOverlap(prev: string | null, curr: string | null, minWords = 3): string | null {
  if (!prev || !curr) return curr;
  const p = prev.split(/\s+/u).map(normWord).filter(Boolean);
  const raw = curr.trim().split(/\s+/u);
  const c: { w: string; at: number }[] = [];
  raw.forEach((token, at) => {
    const w = normWord(token);
    if (w) c.push({ w, at });
  });
  for (let k = Math.min(p.length, c.length); k >= minWords; k--) {
    let same = true;
    for (let i = 0; i < k; i++) {
      if (p[p.length - k + i] !== c[i]!.w) {
        same = false;
        break;
      }
    }
    if (same) {
      const rest = raw.slice(c[k - 1]!.at + 1).join(" ").trim();
      return rest.length > 0 ? rest : null;
    }
  }
  return curr;
}

export function dedupeBeatSpeech(spoken: readonly (string | null)[]): (string | null)[] {
  const cleaned = spoken.map(cleanSpeech);
  return cleaned.map((line, i) => (i === 0 ? line : stripBoundaryOverlap(cleaned[i - 1] ?? null, line)));
}
