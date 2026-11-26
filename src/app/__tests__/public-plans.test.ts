import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// ─────────────────────────────────────────────────────────────────────────────
// Public-plans guard.
//
// WHY THIS EXISTS (2026-11-26): Studio ($499 a month) was taken off sale. The
// public pages list `OFFERED_PLANS` (Creator, Pro); Studio stays in `PLANS` only
// for the customers who already have it. Nothing stopped "Studio" or "$499"
// from being written back into a public page by hand, or a page from mapping
// over the full `PLANS` list.
//
// The contract, over the CODE of every `.ts`/`.tsx` in the public folders
// (comments stripped; a comment may still say why Studio is gone):
//   · no word "Studio" — except the fictional "Loop Studio" wordmark in the
//     social-proof strip, a made-up creator name, not a plan;
//   · no "$499";
//   · no use of the full `PLANS` list (`OFFERED_PLANS` is the one to list).
//
// PURE FS test (default `node` env — no happy-dom pragma).
// ─────────────────────────────────────────────────────────────────────────────

const SRC = join(process.cwd(), 'src');
const PUBLIC_DIRS = [
  join(SRC, 'app', '(marketing)'),
  join(SRC, 'app', '(landing)'),
  join(SRC, 'app', '(offer)'),
  join(SRC, 'components', 'marketing'),
  join(SRC, 'components', 'landing'),
  join(SRC, 'components', 'offer'),
];

/** Named exemptions: the fictional wordmark is a creator's name, not a plan. */
const NOT_A_PLAN = [/\bLoop Studio\b/g];

const STUDIO = /\bStudio\b/;
const STUDIO_PRICE = /\$\s*499\b/;
const FULL_PLAN_LIST = /(?<![\w$])PLANS\b/;

function isTest(path: string): boolean {
  return path.split(sep).includes('__tests__') || /\.(test|spec)\.tsx?$/.test(path);
}

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(name) && !isTest(path)) out.push(path);
  }
  return out;
}

/**
 * The code without its comments, line count kept (each comment's newlines stay), so a hit's line
 * number is the file's. Block comments (`/* … *\/`, JSX `{/* … *\/}` too) and `//` line comments;
 * a `//` inside a URL (`https://`) is not a comment.
 */
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    .replace(/(^|[^:"'`\w])\/\/.*$/gm, '$1');
}

function hitsIn(rel: string, text: string): string[] {
  const hits: string[] = [];
  stripComments(text)
    .split('\n')
    .forEach((line, i) => {
      const code = NOT_A_PLAN.reduce((l, exempt) => l.replace(exempt, ''), line);
      if (STUDIO.test(code) || STUDIO_PRICE.test(code) || FULL_PLAN_LIST.test(code)) {
        hits.push(`${rel}:${i + 1}: ${line.trim()}`);
      }
    });
  return hits;
}

describe('public plans', () => {
  it('no public page lists Studio or $499, or maps over the full PLANS list', () => {
    const files = PUBLIC_DIRS.flatMap((dir) => sourceFiles(dir));
    // Each folder exists and is read: a renamed folder must not leave the guard passing on nothing.
    for (const dir of PUBLIC_DIRS) expect(sourceFiles(dir).length, relative(process.cwd(), dir)).toBeGreaterThan(0);
    const hits = files.flatMap((file) => hitsIn(relative(process.cwd(), file), readFileSync(file, 'utf8')));
    expect(hits, `Studio on a public page:\n${hits.join('\n')}`).toEqual([]);
  });

  it('catches Studio, $499 and PLANS in code, not in comments or the Loop Studio wordmark', () => {
    expect(hitsIn('x.tsx', '<span>Studio</span>')).toHaveLength(1);
    expect(hitsIn('x.tsx', 'const price = "$499";')).toHaveLength(1);
    expect(hitsIn('x.tsx', '{PLANS.map((plan) => plan.name)}')).toHaveLength(1);
    expect(hitsIn('x.tsx', '{OFFERED_PLANS.map((plan) => plan.name)}')).toEqual([]);
    expect(hitsIn('x.tsx', '  "Loop Studio",')).toEqual([]);
    expect(hitsIn('x.tsx', '/** Studio was taken off sale. */\nconst a = 1;')).toEqual([]);
    expect(hitsIn('x.tsx', '{/* Studio ($499) is gone */}')).toEqual([]);
    expect(hitsIn('x.tsx', 'const a = 1; // Studio stays in PLANS')).toEqual([]);
    expect(hitsIn('x.tsx', 'const url = "https://example.com"; const b = "Studio";')).toHaveLength(1);
    // Line numbers survive a stripped block comment.
    expect(hitsIn('x.tsx', '/*\n a\n b\n*/\n<p>Studio</p>')).toEqual(['x.tsx:5: <p>Studio</p>']);
  });
});
