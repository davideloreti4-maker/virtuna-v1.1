/** @vitest-environment node */
/**
 * P3 routing cut (ambient-room-v2) — the launch cut hid Discover/Competitors/Start by redirecting
 * their PARENTS to /home, but Next sub-routes don't inherit, so the orphans stayed live and two
 * redirect chains went stale:
 *   - /analyze -> /start -> /home        (dead 2-hop; /start is itself hidden)
 *   - /competitors -> /feed?tab=... -> /home  (dead 2-hop that also DROPS ?tab)
 *   - /feed/hooks, /feed/channels, /competitors/[handle], /competitors/compare  (live orphans)
 *   - /dev/cards shipped to production (auth-gated only, no env gate, despite its "dev" header)
 *
 * UPDATED 2026-07-29 — Discover was REACTIVATED, which inverts half of this file. The four
 * "orphans" above are sub-surfaces of the Discover hub, every one of them reachable from it:
 * DiscoverTabBar links Channels + Hooks, competitor cards/rows link [handle], and both the
 * competitors list and the intelligence section link compare. So the hub could not come back
 * alone — restoring /feed while they stayed stubbed would have shipped a tab bar whose own tabs
 * bounce to /home. Their guards now assert they RENDER, which is the same invariant read the
 * other way: the subtree agrees with itself. /start + /calendar are still hidden. /dev was 404 in
 * prod until 2026-12-07, when the owner opened it (no users in prod yet; see the dev gate below).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const APP = join(process.cwd(), 'src/app/(app)');
const read = (p: string) =>
  readFileSync(join(APP, p), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// ── Source guards — hidden routes land on /home in ONE hop; the Discover subtree renders ──
describe('P3 routing cut — redirect destinations', () => {
  it('/analyze redirects straight to /home (not the hidden /start 2-hop)', () => {
    const src = read('analyze/page.tsx');
    expect(src).toMatch(/redirect\(\s*['"]\/home['"]\s*\)/);
    expect(src).not.toMatch(/redirect\(\s*['"]\/start['"]/);
  });
  it('still-hidden calendar/page.tsx redirects to /home in one hop', () => {
    expect(read('calendar/page.tsx')).toMatch(/redirect\(\s*['"]\/home['"]\s*\)/);
  });
  it('/start (now in the (funnel) group) is still hidden without the new look: /home in one hop, first', () => {
    // The new look's funnel lives at (funnel)/start; with the flag off it keeps the old one-hop redirect, as the
    // default export's first statement, before any session read.
    const src = readFileSync(join(process.cwd(), 'src/app/(funnel)/start/page.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(src).toMatch(
      /export default async function \w+\([^)]*\)\s*\{\s*if \(!NEW_LOOK_ENABLED\) redirect\(\s*['"]\/home['"]\s*\);/,
    );
  });
});

describe('Discover subtree — reactivated 2026-07-29, every entry point resolves', () => {
  // The hub's own tab bar links Channels + Hooks; competitor cards/rows link [handle]; the
  // competitors list + intelligence section link compare. A redirect stub in ANY of these is a
  // nav item that bounces to /home — which is exactly what the launch cut left behind.
  it.each([
    'feed/page.tsx',
    'feed/channels/page.tsx',
    'feed/discover/page.tsx',
    'competitors/[handle]/page.tsx',
    'competitors/compare/page.tsx',
    'library/page.tsx',
  ])('%s renders a page — no redirect stub', (p) => {
    const src = read(p);
    expect(src).not.toMatch(/redirect\(\s*['"]\/home['"]\s*\)/);
    expect(src).toMatch(/export default (async )?function/);
  });

  it('/competitors: under the new look it opens the Watchlist; without it the board renders', () => {
    // The new look has one list of the creators followed: Discover's Watchlist chip. The board stays for
    // the old look. Its one redirect is the flag's, the default export's first statement, so the board
    // under it still resolves to something real.
    const src = read('competitors/page.tsx');
    expect(src.match(/redirect\(/g) ?? []).toHaveLength(1);
    expect(src).toMatch(
      /export default async function \w+\([^)]*\)\s*\{\s*if \(NEW_LOOK_ENABLED\) redirect\(\s*['"]\/feed\?tab=watchlist['"]\s*\);/,
    );
    expect(src).toMatch(/<CompetitorsClient\b/);
  });

  it('/competitors/compare: under the new look it opens the Watchlist; without it the comparison renders', () => {
    const src = read('competitors/compare/page.tsx');
    expect(src.match(/redirect\(/g) ?? []).toHaveLength(1);
    expect(src).toMatch(
      /export default async function \w+\([^)]*\)\s*\{\s*if \(NEW_LOOK_ENABLED\) redirect\(\s*['"]\/feed\?tab=watchlist['"]\s*\);/,
    );
    expect(src).toMatch(/<ComparisonClient\b/);
  });

  it('/saved and /discover redirect to their live targets in ONE hop', () => {
    // /saved → /library is deep-link preservation over the SAME saved_items store.
    expect(read('saved/page.tsx')).toMatch(/redirect\(\s*['"]\/library['"]\s*\)/);
    // /discover → /feed (owner call 2026-08-05). This asserted `/feed/discover` and the reason
    // it gave was the dead 2-hop: pointing at /feed used to mean bouncing on to somewhere else.
    // That argument no longer holds — `feed/page.tsx` renders a real page (the it.each above
    // asserts exactly that), so this is ONE hop onto a live surface.
    //
    // What decided it is what the redirect is FOR. This route exists only to honour bookmarks
    // saved when /discover was the browsable outlier grid: free, read-only. `/feed/discover` is
    // the on-demand Pull — a 5-credit Apify scrape. Sending an old browse link to a paid tool
    // answers a request to look with a request to spend. The hub is what those bookmarks meant,
    // and the Pull is one tab inside it.
    //
    // The 2-hop guard itself still stands: the target must be a PAGE, never another redirect.
    expect(read('discover/page.tsx')).toMatch(/redirect\(\s*['"]\/feed['"]\s*\)/);
    expect(read('feed/page.tsx')).not.toMatch(/redirect\(/);
  });

  it('the DiscoverTabBar navigates NOWHERE — every tab switches in place', () => {
    // Inverted by the 2026-08-02 rework, and the inversion is the point. This test used to
    // assert each tab's href resolved to a live page, because three of six tabs were separate
    // PAGES that each re-rendered the bar — which is exactly how the bar came to sit at 62px
    // on one tab and 78px on another, under an h1 that changed identity mid-nav. Outliers,
    // Collections and Watchlist are one client component's state, so a tab cannot bounce, jump
    // or go stale. An `href` reappearing here means the page split came back.
    const bar = readFileSync(
      join(process.cwd(), 'src/components/discover/discover-tab-bar.tsx'),
      'utf8',
    );
    expect(bar).not.toMatch(/href:/);
    expect(bar).not.toMatch(/from "next\/link"/);
  });

  it('/feed/hooks redirects to Collections, which replaced it', () => {
    // The Hooks tab rendered 12 hardcoded templates whose numbers were static illustration,
    // in the same green pill as the measured multipliers two tabs over. Collections carries
    // the same idea over the real corpus; the redirect keeps old links alive.
    expect(read('feed/hooks/page.tsx')).toMatch(/redirect\(\s*['"]\/feed\?tab=collections['"]\s*\)/);
  });
});

// ── Behavioral — /dev/* was gated OFF real production by P3 (the dev-cards gallery leaked to prod). ──
// Owner 2026-12-07 ("no users are in prod"): open again, so /dev/gallery can be looked at on prod. Before real
// users, restore the gate in dev/layout.tsx and flip the first case back to expecting notFound().
describe('dev gate — /dev renders everywhere, production included (owner 2026-12-07)', () => {
  const notFound = vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  });
  const ORIG = process.env.VERCEL_ENV;
  beforeEach(() => {
    vi.resetModules();
    notFound.mockClear();
  });
  afterEach(() => {
    if (ORIG === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = ORIG;
  });

  async function loadLayout() {
    vi.doMock('next/navigation', () => ({ notFound }));
    return (await import('../dev/layout')).default;
  }

  it('renders children in production (VERCEL_ENV=production)', async () => {
    process.env.VERCEL_ENV = 'production';
    const Layout = await loadLayout();
    const out = (Layout as (p: { children: unknown }) => unknown)({ children: 'kids' });
    expect(notFound).not.toHaveBeenCalled();
    expect(out).toBe('kids');
  });

  it('renders children on preview / local (VERCEL_ENV !== production)', async () => {
    process.env.VERCEL_ENV = 'preview';
    const Layout = await loadLayout();
    const out = (Layout as (p: { children: unknown }) => unknown)({ children: 'kids' });
    expect(notFound).not.toHaveBeenCalled();
    expect(out).toBe('kids');
  });
});
