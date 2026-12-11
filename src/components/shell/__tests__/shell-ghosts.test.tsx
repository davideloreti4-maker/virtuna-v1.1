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
import { NextShellSkeleton } from '../shell-ghosts';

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
    // Brand, New chat, six rows (glyph and label), Recent's five, the account: all ghosts, no words but Recent's label.
    expect(panel.querySelectorAll('.ghost-bar').length).toBeGreaterThanOrEqual(20);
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
    const rows = [...panel.children].slice(1, 8);
    expect(rows.every((row) => row.className.split(/\s+/).includes('h-8'))).toBe(true);
  });
});
