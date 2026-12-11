"use client";

import { Suspense, useEffect, useLayoutEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AuthGuard } from "@/components/app/auth-guard";
import { NextShellSkeleton } from "./shell-ghosts";
import { useCommandItems } from "@/components/app/use-command-items";
import { GuideBuildProvider } from "@/components/guide/guide-build-provider";
import { BuildSheet } from "@/components/home-next/first-run/build-sheet";
import { FirstRunProvider } from "@/components/home-next/first-run/first-run-provider";
import { GuideLayer } from "@/components/guide/guide-layer";
import { CommandPalette } from "@/components/primitives/CommandPalette";
import { useIsMobileHydrated } from "@/hooks/useIsMobile";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { useKeyboardViewport } from "@/lib/shell/use-keyboard-viewport";
import { useThemeSync } from "@/lib/theme/use-theme";
import { cn } from "@/lib/utils";
import { useShellStore } from "@/stores/shell-store";
import { useSidebarStore } from "@/stores/sidebar-store";
import { BAR_ROOM, PHONE_BAND } from "./band";
import { DRAWER_WIDTH, Drawer } from "./drawer";
import { EDGE_REACH, GlassButton, ScrollEdge } from "./glass";
import { ComposeIcon } from "./icons";
import { MenuButton } from "./menu-button";
import { DESK_LEAD, EARN, PROFILE, SIDE_NAV_WIDTH, backInHistory, backTarget, onPlaceScreen } from "./nav-config";
import { PushedHeader } from "./pushed-header";
import { SideNav } from "./side-nav";
import { useShellShortcuts } from "./use-shell-shortcuts";
import { useSideNavCollapse } from "./use-side-nav-collapse";
import { useThreadActions } from "./use-thread-actions";
import { useThreadTitle } from "./use-thread-title";

/**
 * A page a chat opens from one of its cards: a simulation's result, a remix's page (remix page spec §1: a pushed page
 * like the result). Back returns to the chat, and the chat keeps its way back to Library while it is open.
 */
const openedFromThread = (pathname: string) => pathname.startsWith("/simulation/") || pathname.startsWith("/remix/");

/**
 * The app frame of the new look (spec §6). Desktop: the sidebar, content beside it. Phone: no
 * bottom bar; the left drawer (mounted here once) is the one way around. The four places draw their
 * own top row, with the drawer's opener at its left; every other screen gets a band with Back, so
 * no screen is a dead end. A chat not opened from Library has nowhere to go back to: its band shows
 * the menu that opens the drawer in Back's place.
 *
 * Legacy pages still render inside this frame until their own build part replaces them. They
 * are laid out against the phone's top band through `--mobile-nav-band` (which the composer
 * cancels with a negative margin), so <main> sets it to the new look's band (`PHONE_BAND`, with room
 * above the bar's buttons: owner 2026-12-10) and every page follows; the Back header sits in it.
 *
 * The phone, as the Claude app (owner 2026-12-09): the header is three pieces of glass with nothing
 * behind them, so the screen scrolls under it (at rest it still starts below the band); and the menu
 * pushes the page aside: the page slides right by the drawer's width and stays in view at the right as
 * a rounded card, its hairline edge drawn, its content faded towards the ground, the menu's colour
 * round its corners. A tap on the card closes the menu (the drawer's cover takes it).
 */
export function NextShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const actions = useThreadActions();
  const commandItems = useCommandItems();
  const threadOpen = useShellStore((s) => s.threadOpen);
  const pushedTitle = useShellStore((s) => s.pushedTitle);
  // The audience the open thread is for, published by the composer (thread answers step 1).
  const threadAudience = useShellStore((s) => s.threadAudience);
  // The sidebar's width as it is drawn: the creator's choice, or the hidden sidebar the app starts
  // with on a narrow window. The same hook drives SideNav, so the two cannot disagree.
  const { collapsed: isCollapsed } = useSideNavCollapse();
  const commandOpen = useSidebarStore((s) => s.commandOpen);
  const setCommandOpen = useSidebarStore((s) => s.setCommandOpen);
  const { isMobile, hydrated } = useIsMobileHydrated();
  const reducedMotion = usePrefersReducedMotion();
  useShellShortcuts(actions);
  useThemeSync();
  // The phone's keyboard: the frame takes the part above it (`data-app-frame`, owner 2026-12-09).
  useKeyboardViewport();

  const inThread = pathname === "/home" && threadOpen;
  // Library (plan 2026-11-23): a chat opened from Library goes back there; a chat opened any
  // other way shows the drawer's menu where Back was (`menuInBand`). The marker lives while the
  // creator is in the thread or one of its results (a result's Back returns to the thread);
  // arriving anywhere else drops it, so a chat found open again later (the Home tab, a system Back)
  // is not taken for one opened from Library. A layout effect: it runs in the commit that changes
  // the route, before the browser paints, so no tap on the new screen (a Library row setting the
  // marker) can come before it. The row's name for an untitled chat and Library's scroll go with
  // the marker. After the Back below there is nothing to drop: Library takes its scroll on arrival.
  // An edit opened from the chat keeps it too (plan 2026-11-24-editor-screens-a).
  const threadBack = useShellStore((s) => s.threadBack);
  useLayoutEffect(() => {
    if (pathname === "/home" || openedFromThread(pathname) || pathname.startsWith("/edit/")) return;
    const shell = useShellStore.getState();
    if (shell.threadBack !== null || shell.threadTitleHint !== null) shell.setThreadBack(null);
  }, [pathname]);
  // A result is opened from a thread, a card or Library: Back returns there. Opened directly
  // (a fresh tab, a pasted link) there is nothing to go back to, so it goes Home.
  // A chat opened from Library goes back in history to the Library entry it was opened from, with
  // its chip and search in the address; with no entry to go back to, to Library. A chat with no
  // marker is no longer drawn with Back: its band shows the menu there (`menuInBand`), so the
  // `actions.newThread` branch is not reached from the screen; it keeps `back` a function.
  const back = inThread
    ? threadBack
      ? () => {
          useShellStore.getState().backFromThread();
          if (window.history.length > 1) router.back();
          else router.push(threadBack);
        }
      : actions.newThread
    : openedFromThread(pathname)
      ? () => (window.history.length > 1 ? router.back() : router.push("/home"))
      : // A page Discover pushes goes back to the grid as it was left (its filter, search and scroll
        // are in the hub's history entry); opened directly, up to Discover.
        backInHistory(pathname)
        ? () => (window.history.length > 1 ? router.back() : router.push(backTarget(pathname)))
        : () => router.push(backTarget(pathname));
  // A chat not opened from Library has nowhere to go back to: its band shows the drawer's menu in
  // Back's place (New chat stays at the right). The exact opposite of the marker test in `back`, so
  // a chat's Back only ever returns to Library. Every other pushed page keeps Back.
  const menuInBand = inThread && !threadBack;
  const onPlace = onPlaceScreen(pathname, threadOpen);
  // The editor draws its own header in the band: Back, Undo, Redo and Export (E19), more than the pushed header's one action.
  const ownHeader = pathname.startsWith("/edit/");
  // The settings family (Profile, Settings, Earn): the Claude app's settings screens' bar, the name as plain text
  // and no New chat (owner 2026-12-10).
  const settingsPage = pathname === PROFILE.href || pathname === "/settings" || pathname === EARN.href;
  // While the list loads the title stays empty, so the header does not flash "New chat" first.
  const threadTitle = useThreadTitle();

  // Until the viewport is measured assume desktop, as the legacy shell does, so the first paint
  // does not start at 0 and jump by the sidebar's width.
  const treatAsMobile = hydrated && isMobile;
  // The page starts beside the open sidebar, else at the window's left edge. While the desktop sidebar is
  // hidden its toggle sits in the top strip, so a page's top-left words take `--desk-lead` to clear it.
  const deskHidden = !treatAsMobile && isCollapsed;
  const offset = treatAsMobile || isCollapsed ? 0 : SIDE_NAV_WIDTH;
  // The menu is open on a phone: the page is pushed aside, a card at the right (the drawer opens only
  // below 768, by the same measure).
  const drawerOpen = useShellStore((s) => s.drawerOpen);
  const pushedAside = treatAsMobile && drawerOpen;

  // The top scroll edge shows only while something is under the header (owner 2026-12-10, the Claude app: its
  // page at rest is not dimmed under its bar; iOS draws the edge once the content scrolls under it). Read off
  // <main>'s scroll and a chat's own scroller (`data-page-scroller`, a chat scrolls inside the composer), caught
  // on the way down to them (a scroll does not bubble), and again on every new screen. <main> held in state, not a
  // ref: on a fresh load AuthGuard draws the skeleton first, so <main> is not there when the shell mounts, and with
  // a ref the listener was never set until the next screen (the edge stayed off on the first page).
  const [main, setMain] = useState<HTMLElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!main) return;
    const read = () => {
      const inner = main.querySelector<HTMLElement>("[data-page-scroller]");
      setScrolled(main.scrollTop > 0 || (inner?.scrollTop ?? 0) > 0);
    };
    read();
    main.addEventListener("scroll", read, { passive: true, capture: true });
    return () => main.removeEventListener("scroll", read, { capture: true });
  }, [main, pathname, threadOpen]);

  return (
    <AuthGuard fallback={<NextShellSkeleton />}>
      <GuideBuildProvider>
        {/* Funnel v3's first run after paying (its read, the first Test, the toasts), above every page so it outlives
            one. With v3 off for this browser it reads nothing and every field is inert. */}
        <FirstRunProvider>
          {/* `h-dvh`, not `h-screen` (owner 2026-12-09, iPhone Safari): 100vh is the window with the
              browser's toolbar hidden, but the page scrolls inside <main>, so the toolbar never hides and
              a field docked at the foot sat under it, cut off. 100dvh is the part the browser shows. */}
          {/* On a phone the frame's own ground is the menu's colour: it shows round the page's corners
              while the menu holds the page aside. At rest the page covers it whole. */}
          <div data-app-frame="" className="h-dvh overflow-hidden bg-background max-md:bg-[var(--color-sidebar)]">
            <SideNav actions={actions} />

            {/* The page. Pushed aside on a phone while the menu is open: moved right by the drawer's width
                (the panel slides in beside it, the same 300 ms and curve), its corners rounded. A transform
                only while aside, so at rest nothing here holds the fixed header or makes a stacking
                context. Clipped on a phone, so the rounded corners cut the header and the screen; it is
                the window's size, so at rest the clip cuts nothing. */}
            <div
              data-part="page"
              data-aside={pushedAside ? "" : undefined}
              className={cn(
                "relative h-full bg-background max-md:overflow-hidden",
                "max-md:motion-safe:transition-[transform,border-radius] max-md:motion-safe:duration-300 max-md:motion-safe:ease-[var(--ease-out-quart)]",
                pushedAside && "rounded-[var(--radius-aside)]",
              )}
              style={pushedAside ? { transform: `translateX(${DRAWER_WIDTH})` } : undefined}
            >
              {!ownHeader && (
                // The page dims and blurs toward the top under the header, the Claude app's top scroll edge
                // (owner 2026-12-10, measured): its own fixed layer just under the band, the band's height
                // and the edge's reach below it (inside the band it would be cut at the band's foot, glass.tsx).
                // Under a place's top bar too (`PlaceTopBar`, since the same day). Only while the page is scrolled.
                <ScrollEdge
                  side="top"
                  foot={`calc(env(safe-area-inset-top) + ${PHONE_BAND}px)`}
                  className={cn(
                    "fixed inset-x-0 top-0 md:hidden motion-safe:transition-opacity motion-safe:duration-200",
                    scrolled ? "opacity-100" : "opacity-0",
                  )}
                  style={{
                    height: `calc(env(safe-area-inset-top) + ${PHONE_BAND + EDGE_REACH}px)`,
                    zIndex: "calc(var(--z-sidebar) - 1)",
                  }}
                />
              )}
              {!onPlace && !ownHeader && (
                // The band is exactly what <main> reserves (PHONE_BAND below the safe area), from the
                // same constant, so the two cannot drift; the 44 row stands BAR_ROOM under its top. A column
                // flex, not a row: as a row item the header would shrink to its content and lose its width.
                // Nothing is drawn behind the header (owner 2026-12-09, the Claude app's header): the
                // screen scrolls under its glass, and a tap between its parts reaches the screen (only
                // its buttons and its title take taps).
                <div
                  data-part="band"
                  className="pointer-events-none fixed inset-x-0 top-0 z-[var(--z-sidebar)] flex flex-col px-5 md:hidden [&_button]:pointer-events-auto"
                  style={{
                    height: `calc(env(safe-area-inset-top) + ${PHONE_BAND}px)`,
                    paddingTop: `calc(env(safe-area-inset-top) + ${BAR_ROOM}px)`,
                  }}
                >
                  <PushedHeader
                    // A thread's title names the screen; a screen that names itself from its data sets
                    // `pushedTitle` (the result page); the others carry their own heading.
                    title={inThread ? threadTitle : pushedTitle}
                    // Under the title in a thread: who it is for (thread answers step 1, Task 6).
                    subtitle={inThread && threadAudience ? `For ${threadAudience}` : undefined}
                    // A screen named through `pushedTitle` has no heading of its own on the phone: this is
                    // it. Nor does a thread any more: its page heading is the desktop thread header's
                    // title, which is not shown on a phone (and this band is not shown from md up).
                    titleAs={inThread || pushedTitle ? "h1" : "div"}
                    onBack={back}
                    leading={menuInBand ? <MenuButton variant="lines" /> : undefined}
                    plain={settingsPage}
                    // As in the reference: a new chat is one tap away on every pushed screen but the settings
                    // family's (the Claude app's settings have none).
                    trailing={
                      settingsPage ? undefined : (
                        <GlassButton aria-label="New chat" onClick={actions.newThread}>
                          <ComposeIcon aria-hidden />
                        </GlassButton>
                      )
                    }
                  />
                </div>
              )}

              <main
                ref={setMain}
                className={cn(
                  "relative h-full overflow-auto pt-[calc(env(safe-area-inset-top)+var(--mobile-nav-band))] md:pt-0",
                  // A place's last row scrolls clear of the phone's home indicator: the four screens pad
                  // their foot 24px, not for the safe area. Every other screen keeps what it had (a chat
                  // docks its field over the safe area).
                  // And while the guide's coach card floats at the foot, the room it covers (`useGuideReserve`),
                  // so the last row scrolls clear of it, on a phone as on a desk. Unset: none, as before.
                  onPlace
                    ? "max-md:pb-[calc(env(safe-area-inset-bottom)+var(--guide-reserve,0px))]"
                    : "max-md:pb-[var(--guide-reserve,0px)]",
                  "md:pb-[var(--guide-reserve,0px)]",
                )}
                style={
                  {
                    marginLeft: `${offset}px`,
                    "--desk-lead": `${deskHidden ? DESK_LEAD : 0}px`,
                    "--mobile-nav-band": `${PHONE_BAND}px`,
                    // The room above the band's row, for a screen that draws its own row in the band (the editor).
                    "--bar-room": `${BAR_ROOM}px`,
                    transition: reducedMotion ? undefined : "margin-left 150ms var(--ease-out-cubic)",
                  } as React.CSSProperties
                }
              >
                {children}
              </main>

              {/* The guided first look's coach card and build pill (funnel spec 3.3), on the page, so it
                  moves aside with it. It reads the address's search, so it waits in its own boundary. */}
              <Suspense fallback={null}>
                <GuideLayer />
              </Suspense>

              {/* The card's face while the menu holds the page aside: the page's ground at 60% over the
                  screen (its words fade to 40% and its ground stays, as the Claude app's card does) and
                  the card's hairline edge. It takes no taps: the drawer's cover above it closes the menu. */}
              <div
                aria-hidden
                data-part="page-veil"
                className={cn(
                  "pointer-events-none absolute inset-0 z-[var(--z-modal-backdrop)] rounded-[var(--radius-aside)] bg-background/60 shadow-[inset_0_0_0_1px_var(--color-border-hover)] md:hidden",
                  "motion-safe:transition-[opacity,visibility] motion-safe:duration-300",
                  pushedAside ? "visible opacity-100" : "invisible opacity-0",
                )}
              />
            </div>

            {/* Once, for every opener: the four places' pictures and a chat's menu open it through the
                shell store. Phone only; it closes itself from 768. */}
            <Drawer actions={actions} />

            <CommandPalette
              open={commandOpen}
              onOpenChange={setCommandOpen}
              items={commandItems}
              placeholder="Search threads…"
              // A place named exactly comes first: "You" + Enter opens You, not a chat titled "…you…".
              exactFirst
            />
          </div>
          {/* The build sheet, once: the status line, the face and a toast open it on any page. */}
          <BuildSheet />
        </FirstRunProvider>
      </GuideBuildProvider>
    </AuthGuard>
  );
}
