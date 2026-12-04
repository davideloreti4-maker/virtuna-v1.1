import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { CSS, DARK, ruleBlock } from './next-look-css';

// ─────────────────────────────────────────────────────────────────────────────
// Next look, dark weights. In dark every weight drops a step, as claude.ai's dark UI does
// (globals.css, "Dark weights"). Tailwind's named weights are re-valued through --font-weight-*
// in the dark block; the arbitrary ones (`font-[640]`) compile to a literal, so globals.css
// remaps each by class. A weight the app starts writing without a remap would stay at its light
// value in dark, heavier than everything around it, and nothing else would notice.
//
// PURE FS test (default `node` env).
// ─────────────────────────────────────────────────────────────────────────────

const SRC = join(__dirname, '..', '..');

function sourceFiles(): string[] {
  return (readdirSync(SRC, { recursive: true }) as string[])
    .filter((f) => /\.(tsx?|jsx?)$/.test(f) && !/__tests__|\.test\.|\.spec\./.test(f))
    .map((f) => join(SRC, f));
}

/** Every arbitrary weight written in the app, e.g. `font-[640]` and `next:font-[640]` → 640. */
function weightsInSource(): Set<number> {
  const out = new Set<number>();
  for (const file of sourceFiles()) {
    for (const m of readFileSync(file, 'utf8').matchAll(/font-\[(\d{3})\]/g)) out.add(Number(m[1]));
  }
  return out;
}

/** The dark remap rules: `… [class*="font-[640]"] { font-weight: 560; }` → 640 → 560. */
function darkRemap(): Map<number, number> {
  const out = new Map<number, number>();
  const re = /^:where\(\[data-look="next"\]\[data-theme="dark"\]\) \[class\*="font-\[(\d{3})\]"\] \{ font-weight: (\d{3}); \}$/gm;
  for (const m of CSS.matchAll(re)) out.set(Number(m[1]), Number(m[2]));
  return out;
}

describe('next look, dark: every weight drops a step', () => {
  const remap = darkRemap();
  const used = [...weightsInSource()].sort();

  it('finds the remap rules and the weights the app writes', () => {
    expect(remap.size).toBeGreaterThan(5);
    expect(used.length).toBeGreaterThan(5);
  });

  it.each(used)('font-[%i] has a dark remap', (weight) => {
    expect(remap.has(weight), `globals.css has no dark rule for font-[${weight}]`).toBe(true);
  });

  it.each([...remap])('font-[%i] drops to %i in dark, never under the body weight', (light, dark) => {
    expect(dark).toBeLessThan(light);
    expect(dark).toBeGreaterThanOrEqual(400);
  });

  it.each([
    ['--font-weight-medium', 500],
    ['--font-weight-semibold', 600],
    ['--font-weight-bold', 700],
    ['--font-weight-extrabold', 800],
  ] as const)('%s is re-valued below its light %i in the dark block', (token, light) => {
    const value = Number(ruleBlock(CSS, DARK).get(token));
    expect(value).toBeLessThan(light);
    expect(value).toBeGreaterThanOrEqual(400);
  });
});
