import { describe, it, expect } from 'vitest';
import { CSS, DOC } from './next-look-css';

/** The text of the top-level rule written exactly `selector {` (`ruleBlock` reads only `--tokens`). */
function blockText(selector: string): string {
  const start = CSS.indexOf(`\n${selector} {\n`);
  if (start === -1) throw new Error(`no top-level rule "${selector} {" in globals.css`);
  return CSS.slice(start, CSS.indexOf('\n}', start + 1));
}

// ─────────────────────────────────────────────────────────────────────────────
// Next look, figures. Tabular figures belong on numbers that count or update (each such element
// writes `tabular-nums`), never on the page's body: in Inter `tnum` also makes the hyphen a digit
// wide (6.9 → 9.7px at 15px), so running text read "wonder - struck" and "High - production"
// everywhere until 2026-12-04 (owner: tabular only on numbers).
//
// PURE FS test (default `node` env).
// ─────────────────────────────────────────────────────────────────────────────

describe('next look: tabular figures on numbers only', () => {
  it("the body sets no tabular figures (running text keeps Inter's own hyphen)", () => {
    const body = blockText(':where([data-look="next"]) body');
    expect(body).toContain('font-weight'); // the rule this reads is the right one
    expect(body).not.toContain('font-variant-numeric');
  });

  it('the design doc says the same', () => {
    expect(DOC).not.toContain('Every number is tabular.');
    expect(DOC).toContain('Running text keeps proportional figures');
  });
});
