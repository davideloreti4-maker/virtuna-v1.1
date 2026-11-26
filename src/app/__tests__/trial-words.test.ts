import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// ─────────────────────────────────────────────────────────────────────────────
// Trial-words guard.
//
// WHY THIS EXISTS (2026-11-26): the trial changed from "$1 for 3 days, 50
// credits" to "$1 for 7 days, 100 credits" (`TRIAL` in `src/lib/pricing.ts`),
// renewing on day 8. The old facts were hand-written into a dozen public pages,
// comments and server sentences; any one left behind tells a buyer the wrong
// terms.
//
// The contract: no `.ts`/`.tsx` under `src` (tests and the dev pages aside)
// states the old trial. Two checks:
//   · per line, the old facts, only on a line that also talks about the trial
//     (trial, $1, credits, renew, cancel), so an unrelated "3 days ago" is left
//     alone;
//   · per file, over the whole text, the old offer's own phrases, so a sentence
//     split across JSX lines cannot slip through.
//
// PURE FS test (default `node` env — no happy-dom pragma).
// ─────────────────────────────────────────────────────────────────────────────

const SRC = join(process.cwd(), 'src');
const DEV_PAGES = join(SRC, 'app', '(app)', 'dev');

/** The old trial's facts, checked on lines that talk about the trial. */
const OLD_FACT = new RegExp(
  [
    String.raw`\b3[- ]days?\b`,
    String.raw`\bthree[- ]days?\b`,
    String.raw`\b3d\b`,
    String.raw`\b72 ?(hours|h)\b`,
    String.raw`\b50 credit`,
    String.raw`\b50-credit`,
    String.raw`\bfifty credits`,
    String.raw`\b(5|five) (full|complete) (video )?(reads|readings)\b`,
    String.raw`\bday [34]\b`,
  ].join('|'),
  'i'
);
const ABOUT_TRIAL = /trial|\$1\b|credit|renew|cancel/i;

/** The old offer's own phrases, matched over a whole file (any whitespace or a <br />). */
const GAP = String.raw`(?:\s|<br\s*\/?>|\{" "\})+`;
const OLD_OFFER = [
  new RegExp(String.raw`\$1${GAP}for${GAP}(3|three)[\s-]+days?\b`, 'i'),
  new RegExp(String.raw`\$1,?${GAP}(3|three)[\s-]+days?\b`, 'i'),
  new RegExp(String.raw`\b(3|three)${GAP}days\.?${GAP}one${GAP}dollar`, 'i'),
  new RegExp(String.raw`\b(3|three)[\s-]+days?${GAP}·${GAP}(50|fifty)${GAP}credits`, 'i'),
  new RegExp(String.raw`\b(50|fifty)${GAP}credits${GAP}[—–-]${GAP}enough${GAP}for${GAP}(5|five)\b`, 'i'),
];

/**
 * Lines the per-line check flags that do not state the trial. Each entry is
 * `path:exact trimmed text` and says why it is not the old offer.
 */
const NOT_THE_TRIAL = new Set<string>([
  // none today
]);

function isTest(path: string): boolean {
  return path.split(sep).includes('__tests__') || /\.(test|spec)\.tsx?$/.test(path);
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (path === DEV_PAGES) continue;
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(name) && !isTest(path)) out.push(path);
  }
  return out;
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split('\n').length;
}

describe('trial words', () => {
  const files = sourceFiles(SRC).map((file) => ({
    rel: relative(process.cwd(), file),
    text: readFileSync(file, 'utf8'),
  }));

  it('no source line states the old trial (3 days, 50 credits, 5 full Readings, day 4)', () => {
    const hits: string[] = [];
    for (const { rel, text } of files) {
      text.split('\n').forEach((line, i) => {
        const trimmed = line.trim();
        if (OLD_FACT.test(line) && ABOUT_TRIAL.test(line) && !NOT_THE_TRIAL.has(`${rel}:${trimmed}`)) {
          hits.push(`${rel}:${i + 1}: ${trimmed}`);
        }
      });
    }
    expect(hits, `old trial words:\n${hits.join('\n')}`).toEqual([]);
  });

  it('no source file states the old offer across lines ($1 for 3 days, three days. one dollar)', () => {
    const hits: string[] = [];
    for (const { rel, text } of files) {
      for (const pattern of OLD_OFFER) {
        const m = pattern.exec(text);
        if (m) hits.push(`${rel}:${lineOf(text, m.index)}: ${m[0].replace(/\s+/g, ' ')}`);
      }
    }
    expect(hits, `old trial offer:\n${hits.join('\n')}`).toEqual([]);
  });

  it('the file-wide patterns catch a sentence split across JSX lines', () => {
    const split = 'Three days.\n          <br />\n          One dollar.';
    const priced = '$1 for\n            3 days';
    expect(OLD_OFFER.some((p) => p.test(split))).toBe(true);
    expect(OLD_OFFER.some((p) => p.test(priced))).toBe(true);
    expect(OLD_OFFER.some((p) => p.test('$1 for 7 days · 100 credits'))).toBe(false);
  });
});
