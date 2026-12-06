import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The shared skeleton's new-look tone (loading audit 2026-12-05, L1). The legacy `.skeleton-shimmer`
// is cream literals made for charcoal: on the light new look it differs from the page by 1 to 3 colour
// units, so every skeleton there read as a blank page. The new look re-values it from its own tokens,
// and with reduced motion its band goes, as the legacy one's does. PURE FS test.

const CSS = readFileSync(join(__dirname, '../globals.css'), 'utf8');
/** The rule bodies of a selector written exactly so, in file order. */
const rulesOf = (selector: string) =>
  [...CSS.matchAll(new RegExp(`${selector.replace(/[[\]".-]/g, (c) => `\\${c}`)}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]!);

describe('the skeleton in the new look', () => {
  it('takes its fill and its light from the look\'s tokens, not the legacy cream', () => {
    const [base] = rulesOf('[data-look="next"] .skeleton-shimmer');
    expect(base).toBeDefined();
    expect(base).toContain('var(--color-surface-sunken)');
    expect(base).toContain('var(--color-foreground)');
    expect(base).not.toMatch(/236,\s*231,\s*222/);
  });

  it('drops its band with reduced motion, after the base rule (so the base cannot put it back)', () => {
    const base = CSS.indexOf('[data-look="next"] .skeleton-shimmer {');
    const reduced = CSS.indexOf('[data-look="next"] .skeleton-shimmer {', base + 1);
    expect(reduced).toBeGreaterThan(base);
    expect(CSS.slice(CSS.lastIndexOf('@media (prefers-reduced-motion: reduce)', reduced), reduced)).toContain('@media');
    expect(rulesOf('[data-look="next"] .skeleton-shimmer')[1]).toContain('background-image: none');
  });

  it('leaves the legacy rule as it was', () => {
    expect(rulesOf('.skeleton-shimmer')[0]).toContain('rgba(236, 231, 222, 0.04)');
  });
});
