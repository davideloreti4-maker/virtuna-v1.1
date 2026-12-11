/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

// Mocked: the router and auth (the session check is the network boundary). Real: the guard, the skeletons.
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    // A check that has not answered yet: the guard stays on its fallback.
    auth: { getSession: () => new Promise(() => {}), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) },
  }),
}));

import { AuthGuard } from '@/components/app/auth-guard';
import { NextShellSkeleton, RecentGhosts } from '../shell-ghosts';

describe('the shell while the session is checked (loading audit 2026-12-05, L1)', () => {
  it('the legacy guard still draws its own skeleton when given no fallback (flag off renders as before)', () => {
    const { container } = render(<AuthGuard><p>app</p></AuthGuard>);
    expect(container.querySelector('.skeleton-shimmer')).not.toBeNull();
    expect(container.querySelector('[data-part="shell-skeleton"]')).toBeNull();
    expect(container).not.toHaveTextContent('app');
  });

  it('the new shell passes its own outline, which the guard draws instead', () => {
    const { container } = render(<AuthGuard fallback={<NextShellSkeleton />}><p>app</p></AuthGuard>);
    expect(container.querySelector('[data-part="shell-skeleton"]')).not.toBeNull();
    expect(container.querySelector('.skeleton-shimmer')).toBeNull();
  });

  it('the outline is the sidebar in its own tone, its rows as ghosts, the page empty; read as one "Loading"', () => {
    const { container, getByRole } = render(<NextShellSkeleton />);
    const root = container.querySelector('[data-part="shell-skeleton"]')!;
    expect(root.getAttribute('aria-busy')).toBe('true');
    expect(getByRole('status')).toHaveTextContent('Loading');
    const panel = root.querySelector('[aria-hidden]')!;
    expect(panel.className).toContain('bg-[var(--color-sidebar)]');
    // Brand, eight rows (glyph and label), Recent's five, the account: all ghosts, no words but Recent's label.
    expect(panel.querySelectorAll('.ghost-bar').length).toBe(1 + 8 * 2 + 5 + 2);
    expect(panel.textContent).toBe('Recent');
  });

  it('the ghost sidebar is the open one, 278 wide, from 1100 up only: below, the real one starts hidden', () => {
    const { container } = render(<NextShellSkeleton />);
    const panel = container.querySelector<HTMLElement>('[data-part="shell-skeleton"] [aria-hidden]')!;
    const classes = panel.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['hidden', 'min-[1100px]:flex', 'w-[var(--wide)]']));
    expect(classes).not.toContain('md:flex');
    expect(panel.style.getPropertyValue('--wide')).toBe('278px');
    expect(panel.style.getPropertyValue('--rail')).toBe('');
    // The brand row on Claude's 44 strip, the rows 32 tall.
    expect(panel.firstElementChild!.className).toContain('h-11');
    const rows = [...panel.children].slice(1, 9);
    expect(rows.every((row) => row.className.split(/\s+/).includes('h-8'))).toBe(true);
  });

  // As the real sidebar (`side-nav.tsx`), so nothing jumps when it takes over: the strip at the very top, the first
  // row's box at 49 (44 + 3 + the 2 gap), its eight rows (New chat, Search, the four places, Profile, Earn), Recent,
  // then the account in a 44 foot under the line.
  it('stands where the real sidebar does: the 44 strip at the top, eight rows from 49, the account 20 in a 44 foot', () => {
    const { container } = render(<NextShellSkeleton />);
    const panel = container.querySelector<HTMLElement>('[data-part="shell-skeleton"] [aria-hidden]')!;
    const classes = (el: Element) => el.className.split(/\s+/);
    expect(classes(panel)).toEqual(expect.arrayContaining(['gap-0.5', 'px-[7px]']));
    expect(classes(panel).filter((c) => /^(pt|py|p|pb)-/.test(c))).toEqual([]);
    const [strip, ...rest] = [...panel.children];
    expect(classes(strip!)).toEqual(expect.arrayContaining(['h-11', 'mb-[3px]']));
    expect(classes(strip!).filter((c) => /^(mt|my|pt|py)-/.test(c))).toEqual([]);
    // Eight rows, all alike: a glyph and a label, New chat as plain as the rest (no round picture).
    const rows = rest.slice(0, 8);
    expect(rows.every((row) => row.querySelectorAll('.ghost-bar').length === 2)).toBe(true);
    expect(rows.every((row) => row.querySelector('.rounded-full.size-6') === null)).toBe(true);
    expect(rest[8]!.getAttribute('data-part')).toBe('recent-ghosts');
    const foot = rest[9]!;
    expect(classes(foot)).toEqual(expect.arrayContaining(['mt-auto', 'h-11', 'border-t', 'border-border', '-mx-[7px]']));
    expect(foot.querySelector('.ghost-bar.size-5.rounded-full')).not.toBeNull();
    expect(foot.querySelector('.size-8')).toBeNull();
  });

  it('Recent\'s ghosts stand as the real section: its heading an h-8 row 18 under the rows, the chats 32 tall on the 2 gap', () => {
    const { container } = render(<RecentGhosts />);
    const ghosts = container.querySelector('[data-part="recent-ghosts"]')!;
    const classes = (el: Element) => el.className.split(/\s+/);
    expect(classes(ghosts)).toEqual(expect.arrayContaining(['mt-[18px]', 'flex', 'flex-col', 'gap-0.5']));
    const [label, ...rows] = [...ghosts.children];
    expect(label!.textContent).toBe('Recent');
    expect(classes(label!)).toEqual(expect.arrayContaining(['h-8', 'pl-[11px]', 'text-body', 'font-normal', 'text-foreground-secondary']));
    expect(classes(label!)).not.toContain('text-label');
    expect(rows).toHaveLength(5);
    expect(rows.every((row) => classes(row).includes('h-8') && classes(row).includes('pl-[11px]'))).toBe(true);
    expect(rows.some((row) => classes(row).includes('h-[34px]'))).toBe(false);
  });
});
