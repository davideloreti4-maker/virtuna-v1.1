/** @vitest-environment happy-dom */
/**
 * The phone's top scroll edge on a fresh load. The real AuthGuard draws the shell's skeleton first and the
 * page only once the session has answered, so <main> is not there when the shell mounts: the scroll listener
 * must attach when <main> arrives, not only on the next screen (it did not: the edge stayed off on the first
 * page after a load, seen in WebKit 2026-12-10). Stood in: the router, the network and the session (the
 * Supabase client); the guard, the stores and every shell part are real.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';

vi.setConfig({ testTimeout: 20_000 });

const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({
  usePathname: () => '/audience',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/queries', () => ({
  useThreadList: () => ({ data: [], isLoading: false }),
  useArchiveThread: () => ({ mutateAsync: vi.fn() }),
  useRenameThread: () => ({ mutate: vi.fn() }),
  usePinThread: () => ({ mutate: vi.fn() }),
}));
vi.mock('@/hooks/queries/use-profile', () => ({ useProfile: () => ({ data: null }) }));
vi.mock('@/hooks/use-subscription', () => ({ useSubscription: () => ({ usage: null }) }));

// The session answers when the test says so: until then the guard shows its skeleton.
let answer: (value: { data: { session: object | null } }) => void = () => {};
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getSession: () => new Promise((resolve) => (answer = resolve)),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: vi.fn(),
    },
  }),
}));

import { NextShell } from '../next-shell';

const edge = () => document.querySelector<HTMLElement>('[data-part="edge-top"]');

describe('NextShell — the top scroll edge after a fresh load', () => {
  it('shows once the first page is scrolled, with <main> drawn only after the session answered', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <TooltipProvider>
            <NextShell>
              <p>page content</p>
            </NextShell>
          </TooltipProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    // The guard's skeleton: no page yet.
    expect(screen.queryByRole('main')).toBeNull();

    await act(async () => answer({ data: { session: { user: { id: 'u1' } } } }));
    const main = screen.getByRole('main');
    expect(edge()).toHaveClass('opacity-0');

    main.scrollTop = 72;
    fireEvent.scroll(main);
    expect(edge()).toHaveClass('opacity-100');

    main.scrollTop = 0;
    fireEvent.scroll(main);
    expect(edge()).toHaveClass('opacity-0');
  });
});
