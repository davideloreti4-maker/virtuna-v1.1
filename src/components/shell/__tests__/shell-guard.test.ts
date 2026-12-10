import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// ─────────────────────────────────────────────────────────────────────────────
// The shell is the first code written for the new look, and every later surface
// copies from it. Two rules keep it honest (spec §8):
//   1. No colour literals. A hex or rgb() here would not follow the theme, and the
//      first one invites the second.
//   2. Glass in one place only. Glass is for chrome that floats over content (a
//      thread's message field, controls on a video), never for the frame. Since
//      owner 2026-12-09, Claude app header, the phone's pushed header is such chrome:
//      three pieces of glass over the page, no band behind them. Its blur is the one
//      inline `GLASS` style object in glass.tsx, which every glass part spreads; no
//      other shell file filters the backdrop, and the drawer (an opaque panel) none.
//      Since owner 2026-12-10 (the Claude app's scroll edges) glass.tsx holds three more:
//      `EDGE_BLUR_SOFT`, `EDGE_BLUR_DEEP`, `EDGE_BLUR_FAINT` and `EDGE_BLUR_MID`, the blurs of `ScrollEdge`,
//      the page going soft under the header and around the field. Still glass.tsx only,
//      still named objects only.
//      Lightning CSS strips `backdrop-filter` from classes, so it can only appear as
//      an inline style (a class would silently draw nothing: refused too), which
//      makes this greppable.
// PURE FS test (default `node` env).
// ─────────────────────────────────────────────────────────────────────────────

const SHELL = join(__dirname, '..');

const FILES = readdirSync(SHELL, { withFileTypes: true })
  .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
  .map((e) => e.name);

/** Source with comments removed, so prose like "#559" or "rgba" in a comment cannot trip it. */
function code(file: string): string {
  return readFileSync(join(SHELL, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** The inline style objects that may filter the backdrop: the header's glass (owner 2026-12-09, Claude app
 *  header) and the scroll edge's blur (owner 2026-12-10). */
const GLASS_FILE = 'glass.tsx';
const GLASS_OBJECT = /export const (?:GLASS|EDGE_BLUR_SOFT|EDGE_BLUR_DEEP|EDGE_BLUR_FAINT|EDGE_BLUR_MID): React\.CSSProperties = \{[^}]*\};/g;

/** A Tailwind backdrop utility (`backdrop-blur-xl`, …) or an arbitrary `[backdrop-…]` property. */
const BLUR_CLASS = /\bbackdrop-|\[backdrop/;

describe('shell: tokens only', () => {
  it('finds the shell (guards against a walker that matches nothing)', () => {
    expect(FILES.length).toBeGreaterThan(0);
    expect(FILES).toContain(GLASS_FILE);
  });

  it.each(FILES)('%s carries no colour literal', (file) => {
    const src = code(file);
    expect(src.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).toEqual([]);
    expect(src.match(/\brgba?\(/g) ?? []).toEqual([]);
  });

  it.each(FILES)('%s uses no backdrop class', (file) => {
    expect(code(file).match(BLUR_CLASS)).toBeNull();
  });

  // No other shell file is allowed glass.
  it.each(FILES.filter((file) => file !== GLASS_FILE))('%s uses no glass', (file) => {
    expect(/backdrop-?filter/i.test(code(file))).toBe(false);
  });

  it('glass.tsx filters the backdrop only inside its GLASS and EDGE_BLUR_* objects, blurs and nothing else', () => {
    const src = code(GLASS_FILE);
    const objects = src.match(GLASS_OBJECT) ?? [];
    expect(objects).toEqual([
      'export const GLASS: React.CSSProperties = { backdropFilter: "blur(24px) saturate(1.6)", WebkitBackdropFilter: "blur(24px) saturate(1.6)" };',
      'export const EDGE_BLUR_SOFT: React.CSSProperties = { backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" };',
      'export const EDGE_BLUR_DEEP: React.CSSProperties = { backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" };',
      'export const EDGE_BLUR_FAINT: React.CSSProperties = { backdropFilter: "blur(0.75px)", WebkitBackdropFilter: "blur(0.75px)" };',
      'export const EDGE_BLUR_MID: React.CSSProperties = { backdropFilter: "blur(1.25px)", WebkitBackdropFilter: "blur(1.25px)" };',
    ]);
    expect(src.replace(GLASS_OBJECT, '')).not.toMatch(/backdrop/i);
  });
});
