import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// ─────────────────────────────────────────────────────────────────────────────
// Trial-words guard.
//
// WHY THIS EXISTS (2026-11-26): the trial changed from "$1 for 3 days, 50
// credits" to "$1 for 7 days, 100 credits" (`TRIAL` in `src/lib/pricing.ts`).
// The old facts were hand-written into a dozen public pages, comments and
// server sentences; any one left behind tells a buyer the wrong terms.
//
// The contract: no `.ts`/`.tsx` under `src` (tests and the dev pages aside)
// states the old trial. A line is checked only when it mentions the trial, $1
// or credits, so an unrelated "3 days ago" is left alone.
//
// PURE FS test (default `node` env — no happy-dom pragma).
// ─────────────────────────────────────────────────────────────────────────────

const SRC = join(process.cwd(), 'src');
const DEV_PAGES = join(SRC, 'app', '(app)', 'dev');

const OLD_FACT = /\b3[- ]day|three days|50 credits|50-credit|5 full Readings/i;
const ABOUT_TRIAL = /trial|\$1\b|credit/i;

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

describe('trial words', () => {
  it('no source line states the old trial (3 days, 50 credits, 5 full Readings)', () => {
    const hits: string[] = [];
    for (const file of sourceFiles(SRC)) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (OLD_FACT.test(line) && ABOUT_TRIAL.test(line)) {
            hits.push(`${relative(process.cwd(), file)}:${i + 1}: ${line.trim()}`);
          }
        });
    }
    expect(hits, `old trial words:\n${hits.join('\n')}`).toEqual([]);
  });
});
