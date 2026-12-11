/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useBoardStore } from '@/stores/board-store';
import { useShellStore } from '@/stores/shell-store';
import { useSidebarStore } from '@/stores/sidebar-store';

// Module warm-up (icons, stores, Radix) lands on the first test; see Sidebar.recent.test.tsx.
vi.setConfig({ testTimeout: 20_000 });

// Mocked: the router, the network, auth. Real: both stores, the cookie, the components.
const router = { push: vi.fn(), replace: vi.fn() };
let pathname = '/home';
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => router,
}));

interface Row { id: string; title: string | null; updated_at: string; created_at: string; pinned_at: string | null }
const row = (id: string, title: string | null, pinned = false): Row => ({
  id,
  title,
  updated_at: '2026-11-18T10:00:00Z',
  created_at: '2026-11-18T09:00:00Z',
  pinned_at: pinned ? '2026-11-18T09:30:00Z' : null,
});

let threads: Row[] = [];
let threadsLoading = false;
const rename = vi.fn();
const pin = vi.fn();
const archive = vi.fn();
vi.mock('@/hooks/queries', () => ({
  useThreadList: () => (threadsLoading ? { data: undefined, isLoading: true } : { data: threads, isLoading: false }),
  useArchiveThread: () => ({ mutateAsync: archive }),
  useRenameThread: () => ({ mutateAsync: rename }),
  usePinThread: () => ({ mutateAsync: pin }),
}));

let profile = { name: 'Nia Test', email: 'nia@example.com', avatar: null as string | null };
let profileLoading = false;
vi.mock('@/hooks/queries/use-profile', () => ({
  useProfile: () => (profileLoading ? { data: undefined, isLoading: true } : { data: profile, isLoading: false }),
}));

let usage: { remaining: number | null; limit: number | null } | null = null;
let tier = 'starter';
let isTrial = false;
vi.mock('@/hooks/use-subscription', () => ({
  useSubscription: () => ({ usage, tier, isTrial }),
}));

const signOut = vi.fn();
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signOut } }),
}));

import { FirstRunContext, INERT_FIRST_RUN } from '@/components/home-next/first-run/first-run-provider';
import { CONFIRM_WAIT_MS } from '@/components/posted-next/after-posting-card';
import type { FirstRunData } from '@/lib/funnel-v3/first-run-types';
import { NEW_THREAD_SENTINEL, getActiveThreadCookie, setActiveThreadCookie } from '@/lib/threads/active-thread-cookie';
import { DESKTOP_MENU, DESKTOP_MENU_ITEM } from '../desktop-menu';
import { SIDE_NAV_CHOICE_KEY } from '../nav-config';
import { SideNav } from '../side-nav';
import { useShellShortcuts } from '../use-shell-shortcuts';
import { useThreadActions } from '../use-thread-actions';

function Harness() {
  const actions = useThreadActions();
  return <SideNav actions={actions} />;
}

/** The sidebar with the chrome shortcuts, as the frame mounts them. */
function WithShortcuts() {
  const actions = useThreadActions();
  useShellShortcuts(actions);
  return <SideNav actions={actions} />;
}

const renderNav = (ui: React.ReactElement = <Harness />) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <TooltipProvider>{ui}</TooltipProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );

// The window width the auto-rail reads. happy-dom's default (1024) is below 1100, so every test
// sets one; the narrow-window tests set 1000.
const realWidth = window.innerWidth;
const setWidth = (value: number) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value });
/** sidebar-store's own persist key (its saved collapse state). */
const sidebarKey = () => useSidebarStore.persist.getOptions().name!;

const nav = () => screen.getByRole('navigation', { name: 'App navigation' });
/** The 44 strip that holds the toggle while the sidebar is hidden. */
const strip = () => document.querySelector<HTMLElement>('[data-part="desk-strip"]');
const nameOf = (el: Element) => el.getAttribute('aria-label') ?? el.textContent ?? '';

/** A chat's menu reads the window's width (`matchMedia`): from 768 it is the desk's menu, as Library's row-menu tests stub it. */
function deskWidth() {
  const spy = vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: /min-width:\s*768px/.test(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
  onTestFinished(() => {
    spy.mockRestore();
  });
}
/** Radix hands the focus back, and lets go of the page, on a timer once a menu is gone. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

beforeEach(() => {
  setWidth(1440);
  pathname = '/home';
  usage = null;
  tier = 'starter';
  isTrial = false;
  profile = { name: 'Nia Test', email: 'nia@example.com', avatar: null };
  threadsLoading = false;
  profileLoading = false;
  threads = [
    row('t1', null),
    row('t2', 'Three hooks for the gym video'),
    row('t3', 'Why did Tuesday flop'),
    row('t4', 'Script: morning routine', true),
    row('t5', 'Remix the 19x one'),
    row('t6', 'Ask the audience about pricing'),
    row('t7', 'Hooks for the protein video'),
    row('t8', null),
  ];
  router.push.mockReset();
  rename.mockReset();
  pin.mockReset();
  // Each call's own promise is what the row waits on.
  rename.mockResolvedValue(undefined);
  pin.mockResolvedValue(undefined);
  archive.mockReset();
  signOut.mockReset();
  useSidebarStore.setState({ isCollapsed: false, pinnedFolded: false, recentFolded: false });
  useShellStore.setState({ autoRail: false, threadOpen: false });
  useBoardStore.setState({ activeThreadId: null });
  // Last: resetting sidebar-store above writes its persist key.
  localStorage.clear();
});

afterEach(() => {
  setWidth(realWidth);
});

describe('SideNav — places', () => {
  it('lists the rows in the desktop order: New chat and Search first, the four places (Library next to the chats), then Profile, then Earn', () => {
    renderNav();
    // The rows are the column's own links and buttons: the top strip and the chats sit in boxes of their own.
    const column = nav().firstElementChild as HTMLElement;
    expect([...column.children].filter((el) => el.matches('a, button')).map(nameOf)).toEqual([
      'New chat', 'Search', 'Home', 'Discover', 'Audience', 'Library', 'Profile', 'Earn',
    ]);
    // The mark in the top strip, first: the way to the landing.
    expect(within(column.firstElementChild as HTMLElement).getByRole('link', { name: 'Attila home' })).toHaveAttribute('href', '/');
  });

  // Plan 2026-11-24-earn (ruling 10): its own row under Profile, "Earn" with nothing at the right.
  it('Earn goes to /earn and says Earn, nothing else', () => {
    renderNav();
    const earn = within(nav()).getByRole('link', { name: 'Earn' });
    expect(earn).toHaveAttribute('href', '/earn');
    expect(earn.textContent).toBe('Earn');
  });

  it('on Earn, Earn is the current row; neither Profile nor a place is', () => {
    pathname = '/earn';
    renderNav();
    expect([...nav().querySelectorAll('[aria-current="page"]')].map(nameOf)).toEqual(['Earn']);
  });

  it('Earn is not current anywhere else (a place, Profile, Settings)', () => {
    for (const place of ['/home', '/profile', '/settings']) {
      pathname = place;
      const { unmount } = renderNav();
      expect(within(nav()).getByRole('link', { name: 'Earn' })).not.toHaveAttribute('aria-current');
      unmount();
    }
  });

  it('on Profile, Profile is the current row and no place is', () => {
    pathname = '/profile';
    renderNav();
    expect([...nav().querySelectorAll('[aria-current="page"]')].map(nameOf)).toEqual(['Profile']);
  });

  // Plan 2026-11-24-you: Profile ("You" until 2026-12-05) is opened as any place is. A chat left open on
  // Home is not on screen there, so neither its Recent row nor Home is marked; Profile is, and goes to /profile.
  it('a chat left open on Home marks neither its row nor Home on Profile', () => {
    useBoardStore.setState({ activeThreadId: 't3' });
    useShellStore.setState({ threadOpen: true });
    pathname = '/profile';
    renderNav();
    expect([...nav().querySelectorAll('[aria-current="page"]')].map(nameOf)).toEqual(['Profile']);
    expect(screen.getByRole('button', { name: 'Why did Tuesday flop' })).not.toHaveAttribute('aria-current');
    expect(within(nav()).getByRole('link', { name: 'Profile' })).toHaveAttribute('href', '/profile');
  });

  it('Profile is not current anywhere else (a place, Settings)', () => {
    for (const place of ['/home', '/library', '/settings']) {
      pathname = place;
      const { unmount } = renderNav();
      expect(within(nav()).getByRole('link', { name: 'Profile' })).not.toHaveAttribute('aria-current');
      unmount();
    }
  });

  it('on Home with no thread open, Home is the current place', () => {
    renderNav();
    const current = within(nav()).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map(nameOf)).toEqual(['Home']);
  });

  it('inside a thread the thread is the current thing, not Home: one highlight', () => {
    useBoardStore.setState({ activeThreadId: 't3' });
    useShellStore.setState({ threadOpen: true });
    renderNav();
    const marked = [...nav().querySelectorAll('[aria-current="page"]')];
    expect(marked.map(nameOf)).toEqual(['Why did Tuesday flop']);
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
  });

  it('one mark, open or hidden: the hidden sidebar marks the thread as the open one does; a thread that is not recent leaves it on Home', () => {
    useBoardStore.setState({ activeThreadId: 't3' });
    useShellStore.setState({ threadOpen: true });
    useSidebarStore.setState({ isCollapsed: true });
    const { unmount } = renderNav();
    // Hidden, the sidebar still holds its rows (inert, 0 wide): the same single mark, so nothing changes as it slides.
    expect([...nav().querySelectorAll('[aria-current="page"]')].map(nameOf)).toEqual(['Why did Tuesday flop']);
    unmount();

    useSidebarStore.setState({ isCollapsed: false });
    useBoardStore.setState({ activeThreadId: 'not-in-the-list' });
    renderNav();
    expect([...nav().querySelectorAll('[aria-current="page"]')].map(nameOf)).toEqual(['Home']);
  });

  // A chat is shown AT /home, so the plain link went nowhere: the creator clicked Home and stayed in
  // the chat (seen live 2026-11-30). As in the drawer, Home from a chat leaves it for Home.
  it('Home inside a chat leaves the chat for Home (not the empty new-chat screen)', () => {
    setActiveThreadCookie('t3');
    useBoardStore.setState({ activeThreadId: 't3' });
    useShellStore.setState({ threadOpen: true, newChat: false });
    renderNav();
    const home = screen.getByRole('link', { name: 'Home' });
    expect(home).toHaveAttribute('href', '/home');

    fireEvent.click(home);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/home');
    expect(useBoardStore.getState().activeThreadId).toBeNull();
    expect(getActiveThreadCookie()).toBe(NEW_THREAD_SENTINEL);
    expect(useShellStore.getState().newChat).toBe(false);
  });

  it('Home from the new-chat screen, or from another place, is the plain link: no chat is touched', () => {
    setActiveThreadCookie('t3');
    useBoardStore.setState({ activeThreadId: 't3' });
    useShellStore.setState({ threadOpen: true, newChat: false });
    pathname = '/library';
    const { unmount } = renderNav();
    fireEvent.click(screen.getByRole('link', { name: 'Home' }));
    expect(router.push).not.toHaveBeenCalled();
    expect(useBoardStore.getState().activeThreadId).toBe('t3');
    expect(getActiveThreadCookie()).toBe('t3');
    unmount();

    // The new-chat screen (no chat on screen): Home only turns it back into Home.
    pathname = '/home';
    setActiveThreadCookie(NEW_THREAD_SENTINEL);
    useBoardStore.setState({ activeThreadId: null });
    useShellStore.setState({ threadOpen: false, newChat: true });
    renderNav();
    fireEvent.click(screen.getByRole('link', { name: 'Home' }));
    expect(router.push).not.toHaveBeenCalled();
    expect(useShellStore.getState().newChat).toBe(false);
  });

  it('a thread left open while on another place does not unmark that place', () => {
    useShellStore.setState({ threadOpen: true });
    pathname = '/library';
    renderNav();
    const current = within(nav()).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map(nameOf)).toEqual(['Library']);
  });

  it('marks the place the creator is in, including behind a redirect door', () => {
    pathname = '/saved';
    renderNav();
    const current = within(nav()).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page');
    expect(current.map(nameOf)).toEqual(['Library']);
  });
});

describe('SideNav — recent threads', () => {
  it('pinned chats under "Pinned", the rest under "Recent": six at most there, the newest plus titled ones, then "View all"', () => {
    renderNav();
    const pinnedList = screen.getByRole('list', { name: 'Pinned' });
    expect(within(pinnedList).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Script: morning routine']);
    const recentList = screen.getByRole('list', { name: 'Recent' });
    // A chat's open button is named by its title; the row's own action buttons carry labels.
    const titles = within(recentList).getAllByRole('button').filter((b) => !b.hasAttribute('aria-label'));
    expect(titles.map((b) => b.textContent)).toEqual([
      'New chat', 'Three hooks for the gym video', 'Why did Tuesday flop', 'Remix the 19x one',
      'Ask the audience about pricing', 'Hooks for the protein video',
    ]);
    expect(within(recentList).getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/library');
  });

  it('a section folds from its heading, and stays folded on the next visit', () => {
    const { unmount } = renderNav();
    const heading = screen.getByRole('button', { name: 'Recent' });
    expect(heading).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(heading.getAttribute('aria-controls')!)).toBe(screen.getByRole('list', { name: 'Recent' }));
    fireEvent.click(heading);
    expect(heading).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: 'Recent' })).toBeNull();
    // The list is gone, so the heading points at nothing.
    expect(heading).not.toHaveAttribute('aria-controls');
    unmount();
    renderNav();
    expect(screen.getByRole('button', { name: 'Recent' })).toHaveAttribute('aria-expanded', 'false');
    expect(JSON.parse(localStorage.getItem(sidebarKey())!).state.recentFolded).toBe(true);
  });

  it('one mark through a fold: the open chat\'s row folded away leaves the mark on Home; unfolded, on the row again', () => {
    useBoardStore.setState({ activeThreadId: 't3' });
    useShellStore.setState({ threadOpen: true });
    renderNav();
    const marked = () => [...nav().querySelectorAll('[aria-current="page"]')].map(nameOf);
    expect(marked()).toEqual(['Why did Tuesday flop']);
    fireEvent.click(screen.getByRole('button', { name: 'Recent' }));
    expect(marked()).toEqual(['Home']);
    fireEvent.click(screen.getByRole('button', { name: 'Recent' }));
    expect(marked()).toEqual(['Why did Tuesday flop']);
  });

  it('no "Pinned" heading while nothing is pinned', () => {
    threads = threads.map((t) => ({ ...t, pinned_at: null }));
    renderNav();
    expect(screen.queryByRole('button', { name: 'Pinned' })).toBeNull();
  });

  it('opens a thread: points the app at it and goes Home', () => {
    pathname = '/library';
    renderNav();
    fireEvent.click(screen.getByRole('button', { name: 'Why did Tuesday flop' }));
    expect(useBoardStore.getState().activeThreadId).toBe('t3');
    expect(router.push).toHaveBeenCalledWith('/home');
  });

  it('marks the open thread only while it is on screen (on Home)', () => {
    useBoardStore.setState({ activeThreadId: 't3' });
    const { unmount } = renderNav();
    expect(screen.getByRole('button', { name: 'Why did Tuesday flop' })).toHaveAttribute('aria-current', 'page');
    unmount();

    pathname = '/library';
    renderNav();
    expect(screen.getByRole('button', { name: 'Why did Tuesday flop' })).not.toHaveAttribute('aria-current');
  });

  // The row's actions are Library's `RowMenu` (its own tests hold the rename and delete flows); this proves the
  // sidebar's wiring: each action reaches this chat.
  it('a chat\'s "…" opens its menu: Pin, Rename, Delete (asked once more)', async () => {
    deskWidth();
    vi.useFakeTimers({ toFake: ['performance'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    renderNav();
    const menu = async (title: string) => {
      fireEvent.click(screen.getByRole('button', { name: `More: ${title}` }));
      return within(await screen.findByRole('dialog', { name: title }));
    };

    let open = await menu('Why did Tuesday flop');
    expect(open.getAllByRole('button').map((b) => b.textContent)).toEqual(['Rename', 'Pin', 'Delete']);
    fireEvent.click(open.getByRole('button', { name: 'Pin' }));
    expect(pin).toHaveBeenCalledWith({ id: 't3', pinned: true });
    await settle();

    open = await menu('Three hooks for the gym video');
    fireEvent.click(open.getByRole('button', { name: 'Rename' }));
    fireEvent.change(open.getByRole('textbox', { name: 'Rename Three hooks for the gym video' }), { target: { value: 'Gym hooks' } });
    fireEvent.click(open.getByRole('button', { name: 'Save' }));
    expect(rename).toHaveBeenCalledWith({ id: 't2', title: 'Gym hooks' });
    await settle();

    open = await menu('Remix the 19x one');
    fireEvent.click(open.getByRole('button', { name: 'Delete' }));
    expect(open.getByText('Delete this chat?')).toBeInTheDocument();
    vi.advanceTimersByTime(CONFIRM_WAIT_MS);
    fireEvent.click(open.getByRole('button', { name: 'Delete' }));
    expect(archive).toHaveBeenCalledWith('t5');
  });

  // Classes only: happy-dom computes neither `:has(:focus-visible)` nor the tint.
  it('the "…" shows while its row holds the keyboard\'s focus (the title makes room then), and its box is tinted while the menu is open', async () => {
    deskWidth();
    renderNav();
    const title = screen.getByRole('button', { name: 'Why did Tuesday flop' });
    const more = screen.getByRole('button', { name: 'More: Why did Tuesday flop' });
    expect(title).toHaveClass('group-has-[:focus-visible]/row:pr-8');
    expect(title).not.toHaveClass('group-focus-within/row:pr-8');
    expect(more).toHaveClass('group-has-[:focus-visible]/row:opacity-100', 'group-has-[:focus-visible]/row:pointer-events-auto');
    expect(more).toHaveClass('data-[state=open]:bg-hover');
    expect(more).not.toHaveClass('hover:bg-hover');
    fireEvent.click(more);
    await screen.findByRole('dialog', { name: 'Why did Tuesday flop' });
    expect(more).toHaveAttribute('data-state', 'open');
  });

  // Classes only, as above. The open menu is modal (the row loses :hover) and its focus is in the portal (no
  // :focus-visible in the row); on touch the open chat's "…" stays shown: in each case a long title keeps clear of it.
  it('the title makes room for the "…" while its menu is open, and on touch for the open chat', () => {
    deskWidth();
    useBoardStore.setState({ activeThreadId: 't3' });
    renderNav();
    const open = screen.getByRole('button', { name: 'Why did Tuesday flop' });
    const other = screen.getByRole('button', { name: 'Remix the 19x one' });
    expect(open).toHaveAttribute('aria-current', 'page');
    expect(open).toHaveClass('group-has-[[data-state=open]]/row:pr-8', 'pointer-coarse:pr-8');
    expect(other).toHaveClass('group-has-[[data-state=open]]/row:pr-8');
    expect(other).not.toHaveClass('pointer-coarse:pr-8');
  });

  // The row draws its own "…" (`renderTrigger`); the menu finds it through the ref it hands over. Without that ref the
  // focus would fall to <body> on close.
  it('Escape in a chat\'s menu closes it with the focus back on its "…"', async () => {
    deskWidth();
    renderNav();
    const more = screen.getByRole('button', { name: 'More: Why did Tuesday flop' });
    more.focus();
    fireEvent.click(more);
    const dialog = await screen.findByRole('dialog', { name: 'Why did Tuesday flop' });
    fireEvent.keyDown(document.activeElement ?? dialog, { key: 'Escape' });
    await settle();
    expect(screen.queryByRole('dialog', { name: 'Why did Tuesday flop' })).toBeNull();
    expect(document.activeElement).toBe(more);
  });
});

describe('SideNav — new chat', () => {
  it('leaves the open thread for a blank one', () => {
    useBoardStore.setState({ activeThreadId: 't3' });
    renderNav();
    // Two buttons are named "New chat": the action, and the untitled newest thread's row.
    // The action comes first in the sidebar.
    fireEvent.click(within(nav()).getAllByRole('button', { name: 'New chat' })[0]!);
    expect(useBoardStore.getState().activeThreadId).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/home');
  });

  it('New chat is a plain row: no ⌘N written on it, the shortcut still announced and working', () => {
    renderNav(<WithShortcuts />);
    // The action is the first of the two buttons named "New chat" (the untitled newest chat's row is the other).
    const button = within(nav()).getAllByRole('button', { name: 'New chat' })[0]!;
    expect(button.textContent).toBe('New chat');
    expect(button).toHaveAttribute('aria-keyshortcuts', 'Meta+N');
    useBoardStore.setState({ activeThreadId: 't3' });
    fireEvent.keyDown(window, { key: 'n', metaKey: true });
    expect(useBoardStore.getState().activeThreadId).toBeNull();
  });

  it('Search opens the ⌘K palette', () => {
    useSidebarStore.setState({ commandOpen: false });
    renderNav();
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(useSidebarStore.getState().commandOpen).toBe(true);
  });
});

describe('SideNav — collapsed: hidden, as Claude desktop\'s', () => {
  it('draws no rows and takes no focus; the toggle stays, alone in the top strip, and opens it again', () => {
    renderNav();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(nav()).toHaveAttribute('inert');
    // React writes a numeric 0 as "0" (no unit): compare the number.
    expect(parseFloat(nav().style.width)).toBe(0);
    const strip = document.querySelector('[data-part="desk-strip"]') as HTMLElement;
    expect(strip).not.toBeNull();
    const open = within(strip).getByRole('button', { name: 'Expand sidebar' });
    fireEvent.click(open);
    expect(nav()).not.toHaveAttribute('inert');
    expect(nav().style.width).toBe('278px');
    expect(document.querySelector('[data-part="desk-strip"]')).toBeNull();
  });

  it('the rows keep their column, inside the 1px line (277 of 278), open or hidden: nothing reflows as it slides', () => {
    renderNav();
    const column = () => nav().firstElementChild as HTMLElement;
    expect(column().style.width).toBe('277px');
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(column().style.width).toBe('277px');
  });

  it('the focus follows the pressed toggle: shut from the sidebar\'s, it lands on the strip\'s; opened from the strip\'s, on the sidebar\'s', () => {
    renderNav();
    const shut = screen.getByRole('button', { name: 'Collapse sidebar' });
    shut.focus();
    fireEvent.click(shut);
    const open = within(strip()!).getByRole('button', { name: 'Expand sidebar' });
    expect(document.activeElement).toBe(open);

    fireEvent.click(open);
    expect(strip()).toBeNull();
    expect(document.activeElement).toBe(within(nav()).getByRole('button', { name: 'Collapse sidebar' }));
  });

  // Shutting makes the sidebar inert and opening drops the strip: either would leave the focus on <body>.
  it('⌘\\ with the focus in the sidebar hands it to the strip\'s toggle', () => {
    renderNav(<WithShortcuts />);
    const row = within(nav()).getByRole('link', { name: 'Discover' });
    row.focus();
    fireEvent.keyDown(row, { key: '\\', metaKey: true });
    expect(nav()).toHaveAttribute('inert');
    expect(document.activeElement).toBe(within(strip()!).getByRole('button', { name: 'Expand sidebar' }));
  });

  it('⌘\\ with the focus on the strip\'s toggle hands it to the sidebar\'s', () => {
    setWidth(1000); // hidden by default
    renderNav(<WithShortcuts />);
    const open = within(strip()!).getByRole('button', { name: 'Expand sidebar' });
    open.focus();
    fireEvent.keyDown(open, { key: '\\', metaKey: true });
    expect(nav()).not.toHaveAttribute('inert');
    expect(strip()).toBeNull();
    expect(document.activeElement).toBe(within(nav()).getByRole('button', { name: 'Collapse sidebar' }));
  });

  it('⌘\\ with the focus elsewhere leaves it there, both ways', () => {
    renderNav(
      <>
        <WithShortcuts />
        <input aria-label="Caption" />
      </>,
    );
    const field = screen.getByRole('textbox', { name: 'Caption' });
    field.focus();
    fireEvent.keyDown(window, { key: '\\', metaKey: true });
    expect(nav()).toHaveAttribute('inert');
    expect(document.activeElement).toBe(field);

    fireEvent.keyDown(window, { key: '\\', metaKey: true });
    expect(nav()).not.toHaveAttribute('inert');
    expect(document.activeElement).toBe(field);
  });
});

describe('SideNav — a narrow window starts with the sidebar hidden, and that is not a choice', () => {
  it('below 1100px with no choice made: hidden, its opener in the top strip, and nothing is saved', () => {
    setWidth(1000);
    renderNav();

    expect(nav()).toHaveAttribute('inert');
    expect(within(strip()!).getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
    expect(useSidebarStore.getState().isCollapsed).toBe(false);
    expect(localStorage.getItem(sidebarKey())).toBeNull();
    expect(localStorage.getItem(SIDE_NAV_CHOICE_KEY)).toBeNull();
  });

  it('below 1100px after the creator chose: left as it is (open)', () => {
    localStorage.setItem(SIDE_NAV_CHOICE_KEY, '1');
    setWidth(1000);
    renderNav();

    expect(nav()).not.toHaveAttribute('inert');
    expect(screen.getByRole('list', { name: 'Recent' })).toBeInTheDocument();
  });

  it('opening the hidden sidebar is a choice: it is recorded and a later visit keeps it', () => {
    setWidth(1000);
    const { unmount } = renderNav();
    fireEvent.click(within(strip()!).getByRole('button', { name: 'Expand sidebar' }));

    expect(nav()).not.toHaveAttribute('inert');
    expect(localStorage.getItem(SIDE_NAV_CHOICE_KEY)).toBe('1');
    unmount();

    renderNav();
    expect(nav()).not.toHaveAttribute('inert');
    expect(within(nav()).getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument();
  });

  it('at 1100px and wider with no choice made: open, and a hidden default left from a narrow window is cleared', () => {
    useShellStore.setState({ autoRail: true }); // as if an earlier mount was on a narrow window
    setWidth(1440);
    renderNav();

    expect(nav()).not.toHaveAttribute('inert');
    expect(useShellStore.getState().autoRail).toBe(false);
    expect(screen.getByRole('list', { name: 'Recent' })).toBeInTheDocument();
  });

  it('⌘\\ is a choice too: it toggles the sidebar and records it', () => {
    setWidth(1000);
    renderNav(<WithShortcuts />);
    expect(nav()).toHaveAttribute('inert');

    fireEvent.keyDown(window, { key: '\\', metaKey: true });
    expect(nav()).not.toHaveAttribute('inert');
    expect(localStorage.getItem(SIDE_NAV_CHOICE_KEY)).toBe('1');

    fireEvent.keyDown(window, { key: '\\', metaKey: true });
    expect(nav()).toHaveAttribute('inert');
    expect(useSidebarStore.getState().isCollapsed).toBe(true);
  });
});

describe('SideNav — the account', () => {
  it('shows the name and no balance tag, on any plan or meter (usage meter: no number in the chrome)', () => {
    for (const [t, trial, u] of [
      ['pro', false, { remaining: 3, limit: 500 }],
      ['free', true, { remaining: 4, limit: 5 }],
      ['pro', false, { percentUsed: 74, resetsAt: '2026-12-14T00:00:00Z', enforced: true, inTrial: false }],
    ] as const) {
      tier = t;
      isTrial = trial;
      usage = u as never;
      const { unmount } = renderNav();
      expect(screen.getByText('Nia Test')).toBeInTheDocument();
      expect(screen.queryByText(/credits?$|% used$/)).toBeNull();
      unmount();
    }
  });

  it('names the account button after the account, and falls back to the email for a blank name', () => {
    const { unmount } = renderNav();
    expect(screen.getByRole('button', { name: /^Account/ })).toHaveAccessibleName('Account: Nia Test');
    unmount();

    profile = { name: '   ', email: 'nia@example.com', avatar: null };
    renderNav();
    expect(screen.getByRole('button', { name: /^Account/ })).toHaveAccessibleName('Account: nia@example.com');
    expect(screen.getByText('nia@example.com')).toBeInTheDocument();
    expect(screen.getByText('?')).toBeInTheDocument(); // no initials from a blank name
  });

  it('one line, as Claude desktop\'s foot: a 20 picture, the name, a chevron; no handle under it', () => {
    profile = { ...profile, account: { platform: 'tiktok', handle: 'niafit' } } as typeof profile;
    renderNav();
    const button = screen.getByRole('button', { name: 'Account: Nia Test' });
    expect(button.querySelector('[data-part="handle"]')).toBeNull();
    expect(button.querySelector('[data-part="chevron"]')).not.toBeNull();
  });

  // Spec §3: "avatar 20, filled neutral (no accent)", Claude's filled circle with no ring. The shared Avatar is
  // outlined (`border border-border-glass bg-surface-elevated`, its fallback `bg-surface text-foreground-secondary`):
  // the sidebar's instance alone drops the ring and is filled by the active tint (the open row's), the initials in the
  // ink over it. Classes only: happy-dom composes no colours (measured in the browser).
  it('the picture is filled neutral with no ring: the active tint, the initials in the ink, never the accent', () => {
    renderNav();
    const initials = screen.getByText('NT');
    const picture = initials.parentElement!;
    const classes = picture.className.split(/\s+/);
    expect(classes).toEqual(expect.arrayContaining(['h-5', 'w-5', 'rounded-full', 'border-0', 'bg-active', '*:bg-transparent', '*:text-foreground']));
    // tailwind-merge kept the overrides and dropped what they replace.
    expect(classes).not.toContain('border');
    expect(classes).not.toContain('bg-surface-elevated');
    expect(classes).not.toContain('h-6');
    // The fallback is the picture's child, so `*:` reaches it.
    expect(initials.parentElement).toBe(picture);
    expect(picture.outerHTML).not.toMatch(/accent/);
  });

  it('keeps Settings and Log out one menu away', () => {
    renderNav();
    fireEvent.keyDown(screen.getByRole('button', { name: /^Account/ }), { key: 'Enter' });

    fireEvent.click(screen.getByRole('menuitem', { name: 'Log out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  // Popup polish part 2 (2a): the account menu is Claude desktop's menu (`desktop-menu.ts`).
  it('draws the account menu as the desktop menu: its surface and its 28-tall rows', () => {
    renderNav();
    fireEvent.keyDown(screen.getByRole('button', { name: /^Account/ }), { key: 'Enter' });
    expect(screen.getByRole('menu')).toHaveClass(DESKTOP_MENU);
    // Never narrower than Claude's small "…" menus.
    expect(screen.getByRole('menu')).toHaveClass('min-w-[160px]');
    for (const name of ['Settings', 'Log out']) {
      const item = screen.getByRole('menuitem', { name });
      expect(item).toHaveClass(DESKTOP_MENU_ITEM);
      // The primitive's own padding is dropped: the row's height is the shared one.
      expect(item).toHaveClass('py-0');
      expect(item).not.toHaveClass('py-1.5');
    }
  });
});

describe('while the sidebar loads (loading audit 2026-12-05, L6)', () => {
  it('Recent shows five ghost rows, hidden from a screen reader, until the list answers', () => {
    threadsLoading = true;
    const { container, rerender } = renderNav();
    const ghosts = container.querySelector('[data-part="recent-ghosts"]')!;
    expect(ghosts).not.toBeNull();
    expect(ghosts.getAttribute('aria-hidden')).toBe('true');
    expect(ghosts.querySelectorAll('.ghost-bar')).toHaveLength(5);
    expect(within(nav()).queryByRole('list', { name: 'Recent' })).toBeNull();
    threadsLoading = false;
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <TooltipProvider>
            <Harness />
          </TooltipProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(container.querySelector('[data-part="recent-ghosts"]')).toBeNull();
    expect(within(nav()).getByRole('list', { name: 'Recent' })).toBeInTheDocument();
  });

  it('the account shows a ghost name, not "Account" and "?", until the profile answers', () => {
    profileLoading = true;
    const { container } = renderNav();
    const account = within(nav()).getByRole('button', { name: 'Account' });
    expect(account.querySelector('[data-part="ghost-name"]')).not.toBeNull();
    expect(account).not.toHaveTextContent('Account');
    expect(account).not.toHaveTextContent('?');
    expect(container.querySelector('[data-part="recent-ghosts"]')).toBeNull();
  });
});

describe('the first run (funnel v3): the Audience row while the audience builds', () => {
  const building: FirstRunData = {
    plan: true, goal: 'grow', platform: 'tiktok', handle: 'sierra', noAccount: false,
    build: { id: 'b1', kind: 'account', status: 'running', step: 1, videosRead: 4, avatarUrl: null, displayName: null, coverUrl: null, audienceId: null, handle: 'sierra', retrying: false },
    test: { status: 'waiting', subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null },
    email: { address: null, confirmed: false, pending: false },
  };

  it('shows the ring and "Building", and opens the build sheet', () => {
    const openSheet = vi.fn();
    renderNav(
      <FirstRunContext.Provider value={{ ...INERT_FIRST_RUN, read: building, openSheet }}>
        <Harness />
      </FirstRunContext.Provider>,
    );
    const row = within(nav()).getByRole('button', { name: /Audience/ });
    expect(row.textContent).toContain('Building');
    expect(row.querySelectorAll('path[data-arc]')).toHaveLength(10);
    fireEvent.click(row);
    expect(openSheet).toHaveBeenCalledTimes(1);
  });

  it('once the audience is ready, the usual link', () => {
    renderNav(
      <FirstRunContext.Provider value={{ ...INERT_FIRST_RUN, read: { ...building, build: { ...building.build!, status: 'done', step: 3 } } }}>
        <Harness />
      </FirstRunContext.Provider>,
    );
    expect(within(nav()).getByRole('link', { name: /Audience/ })).toBeTruthy();
  });
});
