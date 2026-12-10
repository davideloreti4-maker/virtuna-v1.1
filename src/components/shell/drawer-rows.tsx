"use client";

import { useId, useRef, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GearSix, SignOut } from "@phosphor-icons/react";
import { MavenLogo } from "@/components/brand/maven-logo";
import { PlatformBadge, type PlatformId } from "@/components/brand/platform-logo";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { useThreadList } from "@/hooks/queries";
import { createClient } from "@/lib/supabase/client";
import { leftRunFor, subscribeLeftRuns } from "@/lib/thread-next/left-runs";
import { cn } from "@/lib/utils";
import { useBoardStore } from "@/stores/board-store";
import { useShellStore } from "@/stores/shell-store";
import { useSidebarStore } from "@/stores/sidebar-store";
import { BAR_ROOM, PHONE_BAND } from "./band";
import { DRAWER_WORDS } from "./drawer-words";
import { GlassButton } from "./glass";
import { ChatIcon, ForwardIcon, PlusIcon, SearchIcon } from "./icons";
import {
  EARN,
  PLACES,
  RECENT_LIMIT,
  SHELL_FOCUS,
  SIDE_NAV_ORDER,
  PROFILE,
  activePlace,
  earnActive,
  profileActive,
} from "./nav-config";
import type { ThreadActions } from "./use-thread-actions";

/**
 * What a row tells the drawer once tapped, so the drawer knows where the focus goes as it closes:
 * - `stay`: the row leads where the creator already is; the focus goes back to the opener.
 * - `go`: it leads elsewhere (a link, another chat, a new chat, the search, Log out); the new screen
 *   keeps the focus (on a blank Home, New chat's field).
 */
export type DrawerChoice = { kind: "stay" } | { kind: "go" };

/** The account as the drawer draws it. */
export interface DrawerAccount {
  name: string;
  picture: string | null;
  initials: string;
  /** The connected account's platform: its mark at the picture's corner. Absent: none. */
  platform?: PlatformId | null;
}

export interface DrawerRowsProps {
  actions: ThreadActions;
  account: DrawerAccount;
  choose(choice: DrawerChoice): void;
}

/**
 * A row as the Claude app's menu draws it (measured 2026-12-09 on its 414 screen): 50 a row, the glyph
 * at 22 and the words at 17 in the full ink, no fill at rest; a press tints it. SHELL_FOCUS: the rows
 * sit in a scroll box.
 */
const ROW = cn(
  "flex h-[50px] w-full shrink-0 items-center gap-3.5 rounded-2xl px-2.5 text-left text-lead leading-[22px] font-[430] text-foreground",
  "transition-colors duration-150 active:bg-hover",
  SHELL_FOCUS,
);
/** A recent chat: 47 tall, 3 apart; the open one is a lit rounded row (the selected tint). */
const CHAT_ROW = cn(
  "flex h-[47px] w-full items-center gap-3.5 rounded-2xl px-2.5 text-left text-lead leading-[22px] font-[430] text-foreground",
  "transition-colors duration-150",
  SHELL_FOCUS,
);
/** An account menu row: the desktop account menu's (side-nav.tsx `MENU_ITEM`), at the phone's 44. */
const MENU_ITEM = "h-11 gap-3 rounded-xl px-3 text-ui text-foreground focus:bg-active [&_svg]:size-[18px]! [&_svg]:text-foreground!";

function LinkRow({
  href,
  label,
  icon,
  lit = false,
  choose,
  instead,
}: {
  href: string;
  label: string;
  icon?: React.ReactNode;
  lit?: boolean;
  choose: DrawerRowsProps["choose"];
  /** Run in the tap instead of the link's own navigation (it stays a link to `href`). */
  instead?: () => void;
}) {
  const pathname = usePathname();
  return (
    <Link
      href={href}
      aria-current={lit ? "page" : undefined}
      onClick={(event) => {
        // Home is Home, never the empty new-chat screen ("New chat" is that).
        if (href === "/home") useShellStore.getState().setNewChat(false);
        if (instead) {
          event.preventDefault();
          instead();
          return;
        }
        choose(pathname === href ? { kind: "stay" } : { kind: "go" });
      }}
      className={ROW}
    >
      {icon}
      <span className="min-w-0 truncate">{label}</span>
    </Link>
  );
}

/** A chat whose run this tab let go goes on in the background (`left-runs.ts`): a small spinner. */
function useRunning(threadId: string): boolean {
  return useSyncExternalStore(
    subscribeLeftRuns,
    () => leftRunFor(threadId) !== null,
    () => false,
  );
}

function RecentRow({
  title,
  threadId,
  isActive,
  onOpen,
}: {
  title: string;
  threadId: string;
  isActive: boolean;
  onOpen: () => void;
}) {
  const running = useRunning(threadId);
  return (
    <button
      type="button"
      aria-current={isActive ? "page" : undefined}
      onClick={onOpen}
      className={cn(CHAT_ROW, isActive ? "bg-active" : "active:bg-hover")}
    >
      <ChatIcon size={22} aria-hidden className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {running && (
        <>
          <Spinner size="sm" aria-hidden className="shrink-0 text-foreground-secondary" data-part="running" />
          <span className="sr-only">, {DRAWER_WORDS.running}</span>
        </>
      )}
    </button>
  );
}

/**
 * The account behind its picture (owner 2026-12-09, as the Claude app's account button): a tap opens a
 * small menu above it with the name, then Profile, Earn, Settings and Log out.
 */
function AccountMenu({ account, choose }: { account: DrawerAccount; choose: DrawerRowsProps["choose"] }) {
  const pathname = usePathname();
  // An item was chosen: the menu does not give the focus back to the picture as it closes (the drawer
  // closes with it and puts the focus where the choice says).
  const picked = useRef(false);
  const pick = (choice: DrawerChoice) => {
    picked.current = true;
    choose(choice);
  };
  const linkItem = (href: string, label: string, icon: React.ReactNode, lit: boolean) => (
    <DropdownMenuItem asChild className={MENU_ITEM} onSelect={() => pick(pathname === href ? { kind: "stay" } : { kind: "go" })}>
      <Link href={href} aria-current={lit ? "page" : undefined}>
        {icon}
        {label}
      </Link>
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) picked.current = false;
      }}
    >
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-part="account"
          // The name is part of the label, as on the desktop sidebar's account button; with no name to
          // say (still reading, or none known: the "?" face), just "Account".
          aria-label={account.initials && account.initials !== "?" ? `Account: ${account.name}` : "Account"}
          className="relative flex shrink-0 rounded-full transition-[scale] duration-150 motion-safe:active:scale-[0.98]"
        >
          {/* The initials in the full ink on the raised fill, as the Claude app's account circle. */}
          <Avatar
            src={account.picture ?? undefined}
            alt=""
            fallback={account.initials}
            size="lg"
            className="font-[560] *:bg-surface-elevated *:text-foreground"
          />
          {account.platform && <PlatformBadge platform={account.platform} size={15} className="absolute -bottom-0.5 -right-0.5" />}
        </button>
      </DropdownMenuTrigger>
      {/* Over the drawer (the same layer, drawn after it). The primitive's own fill and layer are not
          the new look's: given here, as the desktop account menu does. */}
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        onCloseAutoFocus={(event) => {
          if (picked.current) event.preventDefault();
        }}
        className="z-[var(--z-modal)] min-w-[220px] rounded-2xl border-0 bg-float p-1.5 text-foreground shadow-[var(--shadow-float)]!"
      >
        <DropdownMenuLabel className="truncate px-3 pt-2 pb-1.5 text-meta font-[560] text-foreground-secondary">{account.name}</DropdownMenuLabel>
        {linkItem(PROFILE.href, PROFILE.label, <PROFILE.icon aria-hidden />, profileActive(pathname))}
        {linkItem(EARN.href, EARN.label, <EARN.icon aria-hidden />, earnActive(pathname))}
        {linkItem("/settings", "Settings", <GearSix aria-hidden />, pathname === "/settings")}
        <DropdownMenuSeparator className="mx-1.5 my-1 bg-border" />
        <DropdownMenuItem
          className={MENU_ITEM}
          onSelect={() => {
            pick({ kind: "go" });
            // The app's auth guard leads to the sign-in page; nothing navigates here.
            void createClient().auth.signOut();
          }}
        >
          <SignOut aria-hidden />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * What the phone's drawer holds, as the Claude app's menu (owner 2026-12-09): Attila and the search at
 * the top, the places, Recent (the open chat lit, "View all" to Library), and at the foot the account's
 * picture (Profile, Earn, Settings and Log out behind it) and New chat. The middle scrolls when it does
 * not fit; the top row and the foot stay.
 */
export function DrawerRows({ actions, account, choose }: DrawerRowsProps): React.JSX.Element {
  const pathname = usePathname();
  const recentLabelId = useId();
  const threadOpen = useShellStore((s) => s.threadOpen);
  const activeThreadId = useBoardStore((s) => s.activeThreadId);
  const { data: threads } = useThreadList();
  const current = activePlace(pathname);

  // The sidebar's rules (it has a rail; the drawer has none). The newest chat always shows (it may be
  // the open, still untitled one); beyond it only named ones.
  const recent = (threads ?? [])
    .filter((thread, index) => index === 0 || Boolean(thread.title?.trim()))
    .slice(0, RECENT_LIMIT);
  const chatOnScreen = threadOpen && pathname === "/home";
  // Inside a chat its own row is where the creator is, not Home: one mark, while that row is listed.
  const inThread = chatOnScreen && recent.some((thread) => thread.id === activeThreadId);

  // Inside a chat Home is the way out of it, to the blank Home, as New chat from the chat's header
  // (no cursor sent to the field). Elsewhere Home is the plain link.
  const leaveChat = () => {
    actions.newThread();
    // Out of a chat by Home lands on Home, not the empty new-chat screen `newThread` opens.
    useShellStore.getState().setNewChat(false);
    choose({ kind: "go" });
  };

  const newChat = () => {
    // The drawer closes first, in this tap: its dialog is closed in this commit, so the focus trap is
    // off when a blank Home puts the cursor in the field (a phone raises its keyboard only for a
    // focus inside the tap). Then at once, as the header's New chat; anywhere else it
    // navigates, and the new screen keeps the focus.
    flushSync(() => choose({ kind: "go" }));
    actions.newThread();
  };

  const search = () => {
    // Closed first, so the menu's focus trap and its hold on the page are let go; the palette then
    // takes the focus (its field).
    flushSync(() => choose({ kind: "go" }));
    useSidebarStore.getState().setCommandOpen(true);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* The head, the page's band (owner 2026-12-10, measured on the Claude app's menu): Search's glass button
          where the page's own bar buttons are (`BAR_ROOM` under the top, 16 from the side), the mark 16 from
          the other side, centred on it. */}
      <div
        data-part="drawer-head"
        className="flex shrink-0 items-start justify-between px-4 text-foreground"
        style={{ height: PHONE_BAND, paddingTop: BAR_ROOM }}
      >
        <span className="flex h-11 items-center">
          <MavenLogo size={20} />
        </span>
        <GlassButton aria-label={DRAWER_WORDS.search} onClick={search}>
          <SearchIcon aria-hidden />
        </GlassButton>
      </div>

      {/* The first row's centre 58 under Search's, as the app's (10 under the head). */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pt-2.5 pb-3">
        {SIDE_NAV_ORDER.map((id) => {
          const place = PLACES.find((candidate) => candidate.id === id);
          if (!place) return null;
          const Glyph = place.icon;
          return (
            <LinkRow
              key={place.id}
              href={place.href}
              label={place.label}
              icon={<Glyph size={22} aria-hidden className="shrink-0" />}
              lit={current === place.id && !(place.id === "home" && inThread)}
              choose={choose}
              instead={place.id === "home" && chatOnScreen ? leaveChat : undefined}
            />
          );
        })}

        {recent.length > 0 && (
          <div className="mt-3.5 flex shrink-0 flex-col">
            {/* The app's secondary ink here is a light warm grey (#c2c2b8 on its #111), lighter than the
                page's secondary: 80% of the ink on the menu's ground. */}
            <p id={recentLabelId} className="mb-2.5 px-2.5 text-ui leading-[21px] text-foreground/80">
              Recent
            </p>
            <ul aria-labelledby={recentLabelId} className="flex flex-col gap-[3px]">
              {recent.map((thread) => {
                const isActive = pathname === "/home" && thread.id === activeThreadId;
                const isOpenChat = threadOpen && isActive;
                return (
                  <li key={thread.id}>
                    <RecentRow
                      title={thread.title?.trim() || "New chat"}
                      threadId={thread.id}
                      isActive={isActive}
                      onOpen={() => {
                        // The open chat's own row: it is on screen already, nothing to open again.
                        if (isOpenChat) {
                          choose({ kind: "stay" });
                          return;
                        }
                        choose({ kind: "go" });
                        // No way back recorded: its header then shows the menu, not Back.
                        actions.openThread(thread.id);
                      }}
                    />
                  </li>
                );
              })}
            </ul>
            <Link
              href="/library"
              onClick={() => choose(pathname === "/library" ? { kind: "stay" } : { kind: "go" })}
              className={cn(
                "mt-[3px] flex h-11 w-fit items-center gap-1 rounded-xl px-2.5 text-ui text-foreground/80 transition-colors duration-150 active:text-foreground",
                SHELL_FOCUS,
              )}
            >
              {DRAWER_WORDS.viewAll}
              <ForwardIcon size={16} aria-hidden />
            </Link>
          </div>
        )}
      </div>

      {/* The foot: the account's picture at the left, New chat at the right. New chat is the one ink
          action here, a pill as the Claude app's "New session" (owner 2026-12-09; phone only, so not the
          new look's `next:` pill the button guard refuses). 28 from the sides and the foot, the pill's words
          15 medium (`font-[560]`, 500 in dark) beside a 13 plus, as the app's (measured 2026-12-10). */}
      <div className="flex shrink-0 items-center justify-between gap-3 px-7 pt-2 pb-7">
        <AccountMenu account={account} choose={choose} />
        <button
          type="button"
          onClick={newChat}
          className={cn(
            "flex h-12 shrink-0 items-center gap-2 rounded-full bg-action pr-[15px] pl-[9px] text-ui leading-[21px] font-[560] text-action-foreground",
            "transition-[scale] duration-150 motion-safe:active:scale-[0.98]",
          )}
        >
          <PlusIcon size={22} aria-hidden />
          <span>New chat</span>
        </button>
      </div>
    </div>
  );
}
