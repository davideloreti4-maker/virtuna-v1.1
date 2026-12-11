"use client";

import { useId, useLayoutEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CaretDown, GearSix, MagnifyingGlass, Plus, SidebarSimple, SignOut } from "@phosphor-icons/react";
import { MavenLogo } from "@/components/brand/maven-logo";
import { useFirstRun } from "@/components/home-next/first-run/first-run-provider";
import { TenArcs } from "@/components/home-next/first-run/ten-arcs";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { useQueryClient } from "@tanstack/react-query";
import { usePinThread, useRenameThread, useThreadList, type ThreadSummary } from "@/hooks/queries";
import { libraryKeys } from "@/hooks/queries/use-library";
import { useProfile } from "@/hooks/queries/use-profile";
import { isBuilding, litOf } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { initialAutoRail } from "@/lib/shell/side-nav-default";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useBoardStore } from "@/stores/board-store";
import { PlatformBadge, platformIdOf } from "@/components/brand/platform-logo";
import { useShellStore } from "@/stores/shell-store";
import { useSidebarStore } from "@/stores/sidebar-store";
import { RecentGhosts } from "./shell-ghosts";
import {
  EARN,
  PLACES,
  RECENT_LIMIT,
  SHELL_FOCUS,
  SIDE_NAV_ORDER,
  SIDE_NAV_WIDTH,
  PROFILE,
  activePlace,
  earnActive,
  profileActive,
} from "./nav-config";
import { DESKTOP_MENU, DESKTOP_MENU_ITEM } from "./desktop-menu";
import type { ShellIcon } from "./icons";
import { ThreadRow } from "./thread-row";
import { takeFocusAtToggle, useSideNavCollapse } from "./use-side-nav-collapse";
import type { ThreadActions } from "./use-thread-actions";

/**
 * An account menu row: Claude desktop's menu row (spec 2026-12-11 popup polish part 2), highlighted in white
 * 7.5% under the pointer or the keyboard (Radix focuses the item under the pointer too). `py-0` drops the
 * primitive's own `py-1.5`: the row's height is the shared 28.
 */
const MENU_ITEM = `${DESKTOP_MENU_ITEM} py-0`;

/**
 * One row of the sidebar, Claude desktop's (measured 2026-12-11): 32 tall on a 34 pitch (the list's 2 gap), 7 in
 * from the sidebar's sides, the 16 icon at 17 and the word 10 after it, 14 in the ink whether or not it is current;
 * the current row lit by the active tint (#424242 over the sidebar; Claude's #444444).
 */
function rowClass(current: boolean): string {
  return cn(
    "flex h-8 shrink-0 items-center gap-2.5 rounded-lg pl-2.5 pr-2 text-reading font-[480] text-foreground transition-colors duration-150",
    SHELL_FOCUS,
    current ? "bg-active" : "hover:bg-hover",
  );
}

/**
 * A row of its own after the places (You, Earn): not a place, the same row, lit when current. Its
 * name alone, nothing at the right (Earn, ruling 10).
 */
function OwnRow({ item, current }: { item: { label: string; href: string; icon: ShellIcon }; current: boolean }) {
  const Glyph = item.icon;
  return (
    <Link href={item.href} aria-current={current ? "page" : undefined} className={rowClass(current)}>
      <Glyph size={16} aria-hidden />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

/**
 * A section of chats, Claude desktop's: its heading 13 in the grey with a chevron, a button that folds the list
 * (the choice is kept). 18 above the heading (Claude: 20 from the last place's box), the heading a 32 row.
 */
function Section({ label, folded, onFold, children }: { label: string; folded: boolean; onFold(): void; children: React.ReactNode }) {
  const listId = useId();
  return (
    <div className="mt-[18px] flex flex-col gap-0.5">
      <button
        type="button"
        aria-expanded={!folded}
        // Only while the list is drawn: folded, it is gone, and the heading must not point at nothing.
        aria-controls={folded ? undefined : listId}
        onClick={onFold}
        className={cn(
          "flex h-8 w-fit items-center gap-2 rounded-lg pl-[11px] pr-2 text-body font-normal text-foreground-secondary transition-colors duration-150 hover:text-foreground",
          SHELL_FOCUS,
        )}
      >
        {label}
        <CaretDown size={10} weight="bold" aria-hidden className={cn("motion-safe:transition-transform motion-safe:duration-150", folded && "-rotate-90")} />
      </button>
      {!folded && (
        <ul id={listId} aria-label={label} className="flex flex-col gap-0.5">
          {children}
        </ul>
      )}
    </div>
  );
}

/**
 * The desktop sidebar (new look, spec §6.2), Claude desktop's: 278 wide, a panel of its own as in Claude's
 * (redesign 2026-11-26: on the bare ground it had no separation from the page): its own tone
 * (`--color-sidebar`) edged by a hairline; the top strip, New chat and Search, the four places, Profile and
 * Earn, the chats under "Pinned" and "Recent", then the account under a divider. Collapsed it is hidden, not a
 * rail: nothing is drawn and nothing in it takes focus (`inert`); its toggle alone stays, in a 44 strip at the
 * window's top left. The same shortcut (⌘\) and the same persisted choice as the legacy sidebar; below 1100px it
 * starts hidden until the creator chooses (useSideNavCollapse). Shown from 768px up; on a phone the left drawer
 * holds the same rows.
 */
export function SideNav({ actions }: { actions: ThreadActions }) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const { collapsed, toggle } = useSideNavCollapse();
  // Funnel v3's first run (spec 2026-12-10 part 2, desktop): while the buyer's audience builds, the Audience row
  // shows the small ring and "Building" and opens the build sheet (the centred dialog from 768).
  const firstRun = useFirstRun();
  const fr = firstRun.read;
  const building = fr !== null && (fr.build ? isBuilding(fr) : !fr.noAccount);
  const setAutoRail = useShellStore((s) => s.setAutoRail);
  const setCommandOpen = useSidebarStore((s) => s.setCommandOpen);
  const pinnedFolded = useSidebarStore((s) => s.pinnedFolded);
  const recentFolded = useSidebarStore((s) => s.recentFolded);
  const setFolded = useSidebarStore((s) => s.setFolded);
  const activeThreadId = useBoardStore((s) => s.activeThreadId);
  const { data: threads, isLoading: threadsLoading } = useThreadList();
  const renameThread = useRenameThread();
  const pinThread = usePinThread();
  const queryClient = useQueryClient();
  // A rename, pin or delete done here reaches Library beside it (and Home's Recent): once it went
  // through, every Library list is marked old and the ones on screen are read again.
  const libraryFollows = () => void queryClient.invalidateQueries({ queryKey: libraryKeys.all });
  const { data: profile, isLoading: profileLoading } = useProfile();
  const current = activePlace(pathname);
  const threadOpen = useShellStore((s) => s.threadOpen);

  // Below 1100px the sidebar starts hidden, unless the creator already chose. This is the
  // app's default, so it goes to the unpersisted autoRail, never to the saved choice. The store
  // already starts with this value (shell-store), so the first frame is right; this re-checks on
  // every mount, both ways: a mount on a wide window clears a default left from a narrow one.
  // A layout effect, so a correction lands before paint. Safe: the sidebar never renders on the
  // server (it mounts inside AuthGuard, after the client session check).
  useLayoutEffect(() => {
    setAutoRail(initialAutoRail());
  }, [setAutoRail]);

  // Claude desktop's two sections: every pinned chat under "Pinned", then the others under "Recent". There the
  // newest always shows (it may be the open, still untitled one); beyond it only titled ones.
  const pinned = (threads ?? []).filter((thread) => thread.pinned_at != null);
  const recent = (threads ?? [])
    .filter((thread) => thread.pinned_at == null)
    .filter((thread, index) => index === 0 || Boolean(thread.title?.trim()))
    .slice(0, RECENT_LIMIT);
  const listed = [...pinned, ...recent];
  // The chats whose rows are drawn: a folded section's are not.
  const drawn = [...(pinnedFolded ? [] : pinned), ...(recentFolded ? [] : recent)];
  // Inside a thread the thread's own row is the current thing, not Home: two highlights said two
  // things (review 2026-11-23; the reference marks the thread only). Only while that row is drawn:
  // for a thread that is neither pinned nor among the recent ones, or whose section is folded, Home
  // keeps the mark, so something always says where the creator is. Hidden or open alike: the hidden
  // sidebar still holds its rows, so its one mark stays put while it slides.
  const chatOnScreen = threadOpen && pathname === "/home";
  const inThread = chatOnScreen && drawn.some((thread) => thread.id === activeThreadId);

  // Home is the way out of a chat, as in the drawer (`drawer-rows.tsx`'s `leaveChat`): a chat is shown
  // AT /home, so the link alone went nowhere and the creator stayed in the chat. Elsewhere Home is the
  // plain link; either way it lands on Home, never the empty new-chat screen ("New chat" is that).
  const goHome = (event: React.MouseEvent) => {
    if (chatOnScreen) {
      event.preventDefault();
      actions.newThread();
    }
    useShellStore.getState().setNewChat(false);
  };

  // A blank name must not render as nothing: fall back to the email, then "Account".
  const profileName = profile?.name?.trim() ?? "";
  const name = profileName || profile?.email?.trim() || "Account";
  // Until the profile has answered (profileLoading), a ghost name and an empty picture, not "Account"
  // and "?". A profile that failed to load falls back to "Account" as before.
  const initials = profileName
    ? profileName.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase()
    : "?";
  // The connected account (primary first): its platform's mark on the picture.
  const accountPlatform = platformIdOf(profile?.account?.platform);

  // Two toggles: the sidebar's own, and the strip's while it is hidden. Shutting makes the sidebar inert and opening
  // drops the strip, so focus there would fall to <body>: a toggle (a press or ⌘\) with the focus anywhere in the
  // sidebar hands it to the strip's toggle, and one with the focus on the strip's toggle hands it to the sidebar's.
  // With the focus elsewhere (the page) it stays where it is.
  const navRef = useRef<HTMLElement>(null);
  const navToggle = useRef<HTMLButtonElement>(null);
  const stripToggle = useRef<HTMLButtonElement>(null);
  // The strip's toggle as last drawn: once the sidebar opens it is gone (its ref is null), and compared with this.
  const drawnStripToggle = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const from = takeFocusAtToggle();
    if (collapsed) {
      if (from && navRef.current?.contains(from)) stripToggle.current?.focus();
      drawnStripToggle.current = stripToggle.current;
    } else if (from && from === drawnStripToggle.current) {
      navToggle.current?.focus();
    }
  }, [collapsed]);
  const toggleButton = (ref: React.RefObject<HTMLButtonElement | null>) => (
    <IconButton
      ref={ref}
      surface="quiet"
      aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      onClick={toggle}
    >
      <SidebarSimple size={18} aria-hidden />
    </IconButton>
  );

  const threadItem = (thread: ThreadSummary) => {
    // The open thread is on screen only on /home.
    const isActive = pathname === "/home" && thread.id === activeThreadId;
    return (
      <li key={thread.id}>
        <ThreadRow
          thread={thread}
          isActive={isActive}
          onOpen={() => actions.openThread(thread.id)}
          onDelete={() => {
            void actions.deleteThread(thread.id, isActive).then((deleted) => {
              if (deleted) libraryFollows();
            });
          }}
          onTogglePin={() =>
            // Each call's own promise: a per-call `onSuccess` is dropped when a second call follows quickly.
            void pinThread.mutateAsync({ id: thread.id, pinned: thread.pinned_at == null }).then(libraryFollows, () => {})
          }
          onRename={(title) => void renameThread.mutateAsync({ id: thread.id, title }).then(libraryFollows, () => {})}
        />
      </li>
    );
  };

  return (
    <>
      <nav
        ref={navRef}
        aria-label="App navigation"
        inert={collapsed}
        style={{ width: collapsed ? 0 : SIDE_NAV_WIDTH }}
        className={cn(
          "fixed inset-y-0 left-0 z-[var(--z-sidebar)] hidden overflow-hidden bg-[var(--color-sidebar)] md:flex",
          "transition-[width] duration-150 ease-[var(--ease-out-cubic)] motion-reduce:transition-none",
          !collapsed && "border-r border-border",
        )}
      >
        {/* Its own width, so the rows do not reflow while the sidebar slides shut: the sidebar's inside its 1px line
            (Claude's rows run 7 to 270 of its 278). From the constant, so the two cannot drift. */}
        <div style={{ width: SIDE_NAV_WIDTH - 1 }} className="flex h-full shrink-0 flex-col gap-0.5 px-[7px]">
          {/* The top strip, 44 as Claude's title bar: the mark where its window buttons are, the toggle at the right.
              The first row's box starts 5 under it (Claude: 49). */}
          <div className="mb-[3px] flex h-11 shrink-0 items-center justify-between pl-2.5">
            <Link href="/" aria-label="Attila home" className={cn("flex h-8 items-center rounded-lg text-foreground", SHELL_FOCUS)}>
              <MavenLogo size={16} wordmark="maven" />
            </Link>
            {toggleButton(navToggle)}
          </div>

          {/* New chat and Search, Claude's first two rows: plain rows, the plus and the glass as their icons. ⌘N and
              ⌘K still work and are announced; the letters are not written on the row (Claude's are not). */}
          <button type="button" onClick={actions.newThread} aria-keyshortcuts="Meta+N" className={rowClass(false)}>
            <Plus size={16} aria-hidden />
            <span>New chat</span>
          </button>
          <button type="button" onClick={() => setCommandOpen(true)} aria-keyshortcuts="Meta+K" className={rowClass(false)}>
            <MagnifyingGlass size={16} aria-hidden />
            <span>Search</span>
          </button>

          {/* The four places, in the desktop order */}
          {SIDE_NAV_ORDER.map((id) => {
            const place = PLACES.find((candidate) => candidate.id === id);
            if (!place) return null;
            const Glyph = place.icon;
            const active = current === place.id && !(place.id === "home" && inThread);
            if (place.id === "audience" && building && fr) {
              const lit = litOf(fr);
              return (
                <button key={place.id} type="button" onClick={firstRun.openSheet} data-first-run-nav="" className={rowClass(active)}>
                  <span aria-hidden className="flex size-4 shrink-0 items-center justify-center">
                    <TenArcs size={16} stroke={2} gapDeg={10} tone={(i) => ({ color: "var(--color-foreground)", opacity: i < lit ? 1 : 0.18 })} />
                  </span>
                  <span className="truncate">{place.label}</span>
                  <span className="ml-auto text-label text-foreground-secondary">{FIRST_RUN_WORDS.sidebar.building}</span>
                </button>
              );
            }
            return (
              <Link
                key={place.id}
                href={place.href}
                aria-current={active ? "page" : undefined}
                onClick={place.id === "home" ? goHome : undefined}
                className={rowClass(active)}
              >
                <Glyph size={16} aria-hidden />
                <span className="truncate">{place.label}</span>
              </Link>
            );
          })}

          {/* You (plan 2026-11-24-you) and Earn (plan 2026-11-24-earn): after the places, as the drawings
              have them; rows, not places. */}
          <OwnRow item={PROFILE} current={profileActive(pathname)} />
          <OwnRow item={EARN} current={earnActive(pathname)} />

          {/* Recent: while the list loads, ghost rows in its place, so the list does not pop in under a
              bare sidebar (loading audit L6). Nothing to read yet: hidden from a screen reader. */}
          {threadsLoading && <RecentGhosts />}
          {/* Pinned and Recent in one scroller, so the account stays at the foot however many chats there are. */}
          {!threadsLoading && listed.length > 0 && (
            <div className="-mx-[7px] flex min-h-0 flex-1 flex-col overflow-y-auto px-[7px]">
              {pinned.length > 0 && (
                <Section label="Pinned" folded={pinnedFolded} onFold={() => setFolded("pinned", !pinnedFolded)}>
                  {pinned.map(threadItem)}
                </Section>
              )}
              {recent.length > 0 && (
                <Section label="Recent" folded={recentFolded} onFold={() => setFolded("recent", !recentFolded)}>
                  {recent.map(threadItem)}
                  <li>
                    <Link
                      href="/library"
                      className={cn(
                        "flex h-8 items-center rounded-lg pl-[11px] text-reading text-foreground-secondary transition-colors duration-150 hover:bg-hover hover:text-foreground",
                        SHELL_FOCUS,
                      )}
                    >
                      View all
                    </Link>
                  </li>
                </Section>
              )}
            </div>
          )}

          {/* The account, Claude desktop's foot: 44 under a line that runs the sidebar's width; a 20 picture at 15, the
              name 8 after it, a chevron. One line (Claude's): the connected handle is not repeated here. */}
          <div className="-mx-[7px] mt-auto flex h-11 shrink-0 items-center border-t border-border px-[7px]">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  // The name is part of the label, so what a sighted creator reads is what they can say.
                  aria-label={profileLoading ? "Account" : `Account: ${name}`}
                  className={cn(
                    "flex h-8 w-full items-center gap-2 rounded-lg pl-2 pr-2 text-left transition-colors duration-150 hover:bg-hover",
                    SHELL_FOCUS,
                  )}
                >
                  {/* The creator's picture (owner 2026-11-26: their connected account's, when they have not
                      uploaded one; the profile read falls back to it) with the platform's mark at its corner. Claude's
                      filled circle, no ring (spec §3: 20, filled neutral): the shared Avatar's ring and fill dropped
                      here only, the circle the active tint (the open row's, never the accent), the initials in the ink
                      on a clear fallback; a picture covers it. Filled on the circle itself, so it is there while the
                      profile loads. */}
                  <span className="relative inline-flex shrink-0">
                    <Avatar
                      src={profile?.avatar ?? undefined}
                      alt=""
                      fallback={profileLoading ? "" : initials}
                      size="xs"
                      className="h-5 w-5 border-0 bg-active *:bg-transparent *:text-foreground"
                    />
                    {accountPlatform && <PlatformBadge platform={accountPlatform} size={10} className="absolute -bottom-0.5 -right-0.5" />}
                  </span>
                  {profileLoading ? (
                    <span aria-hidden data-part="ghost-name" className="ghost-bar my-[5px] block h-[11px] w-28 rounded-full" />
                  ) : (
                    <span className="min-w-0 truncate text-reading font-[480] text-foreground">{name}</span>
                  )}
                  <CaretDown data-part="chevron" size={10} weight="bold" aria-hidden className="shrink-0 text-foreground-secondary" />
                </button>
              </DropdownMenuTrigger>
              {/* The shared primitive's panel names `bg-popover`, which this app does not define, and
                  sits at z-50, under the sidebar (--z-sidebar 250). Given the menu's surface
                  (`DESKTOP_MENU`) and the modal layer here; as wide as its rows, never narrower than
                  Claude's small "…" menus (160). */}
              <DropdownMenuContent
                side="top"
                align="start"
                className={cn("z-[var(--z-modal)] min-w-[160px]", DESKTOP_MENU)}
              >
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => router.push("/settings")}>
                  <GearSix size={16} aria-hidden />
                  Settings
                </DropdownMenuItem>
                {/* AuthGuard's auth listener owns the redirect to /login; do not navigate here too. */}
                <DropdownMenuItem className={MENU_ITEM} onSelect={() => { void supabase.auth.signOut(); }}>
                  <SignOut size={16} aria-hidden />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </nav>
      {collapsed && (
        // Claude desktop keeps its toggle in the title bar when the sidebar is shut: here a 44-tall box at the
        // page's top-left, only as wide as the toggle and its 7 inset; the page beside and under it takes taps as usual.
        <div data-part="desk-strip" className="fixed left-0 top-0 z-[var(--z-sidebar)] hidden h-11 items-center pl-[7px] md:flex">
          {toggleButton(stripToggle)}
        </div>
      )}
    </>
  );
}
