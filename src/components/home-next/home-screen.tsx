"use client";

import * as React from "react";
import { useId } from "react";

import {
  ChatGauge,
  ChatTile,
  POSTED_LINE_HOME,
  PostedPhoneLine,
  type ChatRowData,
  type ChatTileData,
  type RowPosted,
} from "@/components/library-next/chat-row";
import { Avatar } from "@/components/ui/avatar";
import { PlatformBadge, type PlatformId } from "@/components/brand/platform-logo";
import { ScrollEdge } from "@/components/shell/glass";
import type { AccountStats } from "@/hooks/queries/use-account-stats";
import { PlaceTopBar } from "@/components/shell/place-top-bar";
import { cn } from "@/lib/utils";

import { HomeStats } from "./home-stats";
import { SectionHead } from "./section-head";
import { SkillGuide, type HomeSkillId } from "./skill-chips";

export type { HomeSkillId } from "./skill-chips";

/**
 * Home (spec 2026-11-23 §3; refined by the owner's rulings of 2026-12-04, spec
 * `2026-12-04-home-newchat-chat-mark-design.md`): what /home shows when no chat is open.
 * Presentational: the composer draws the field and hands it in, and the container (`home-next.tsx`)
 * reads the greeting's name, the chats and the sidebar's state.
 *
 *   phone                                desktop (beside the sidebar; Claude desktop's new chat, item 10)
 *   (≡) ················ (new chat)     (none: the sidebar)
 *   (face) Good morning, Nia.            the face, the greeting, the figures under it, centred
 *   ┌ [1 Find | 2 Plan | 3 Post] ──────┐ the field, 720 wide, in the page (not docked), 24 under them, at y 370 of 860
 *   │ ◎ Explore · what it does       ›  │ the card, 28 under the field, in the field's 720
 *   │ ⟲ Remix · what it does         ›  │  a row arms its skill: the card becomes it
 *   └──────────────────────────────────┘
 *   Proven videos to remix · Discover ›  the same row, in the field's 720
 *   (no Recent on a phone)               Recent only while the sidebar is hidden
 *   ───────── the dock (sticky, at the bottom of the screen, no ground: the page passes under) ─────────
 *   the field                            (from md the field is the third line above, by `order`; the DOM is the phone's)
 *
 * The phone's Home is the Claude app's new chat (owner 2026-12-10): its top bar (the menu's glass button at the
 * left, New chat at the right, no title: the greeting is the heading), and one screen that does not scroll
 * ("users shouldn't be able to scroll up on home page"): the greeting, the card and the carousel above the
 * field, the carousel's cards sized to the room left (`HOME_DOCK_ROOM`); no Recent (the menu lists the chats).
 *
 * The field is docked as it is on New chat and in a thread (owner 2026-12-04: on Home it was part of
 * the page and scrolled away). The skills are one card in the page, by stage, each skill saying what it
 * does (`SkillGuide`; owner 2026-12-05: "as a new user I feel a bit lost"), at every width: on a phone
 * first (in the dock the chips covered a fifth of the screen and cut Recent), then on a desk too, where
 * the dock's chip row had the same jargon, hid five skills behind More and crowded Recent. So the dock
 * is the field alone everywhere; the field's own Skills button still opens the Skills sheet. New chat
 * shows the same card.
 *
 * A recent chat is drawn as Library draws it: its tile, its title, its line
 * ("3 hooks · tested 2h ago"; a posted chat's line as Library's phone draws it, "Posted 4d ago ·
 * 31K views" with the mark "1.8× your usual" on its own line in its tone's colour) and, with a number,
 * its gauge (a link to the result). Until
 * Library's summary is in (or when it failed), the same row with the plain chat mark and when it was
 * last written to as its line, so nothing moves when the summary lands.
 * Departure from the drawing (spec §6): no Recent in the page on desktop while the sidebar lists the
 * same chats.
 */

export interface HomeRecentRow {
  id: string;
  title: string;
  /** When it was last written to ("2h ago"): the line under the title until the summary is in; null for none. */
  when: string | null;
  /** Library's summary of the chat, once it is in: the row's tile, its line under the title, and its
   *  gauge (only with a number); a posted chat's mark (after posting). Without it, the plain chat mark
   *  and `when`. */
  summary?: { tile: ChatTileData; line: string; gauge: NonNullable<ChatRowData["gauge"]> | null; posted?: RowPosted | null };
}

export interface HomeScreenProps {
  greeting: string | null;                   // null: not known yet (the profile is loading); the line holds its place
  /** The remix carousel (`RemixCarousel`), drawn by the composer. Not given: nothing. */
  remixes?: React.ReactNode;
  /** The phone's way into the drawer (the menu's glass button), at the left of its top bar. Not given: no top
   *  bar (dev previews without the shell). */
  opener?: React.ReactNode;
  /** The phone's top bar's right side: New chat. */
  trailing?: React.ReactNode;
  field: React.ReactNode;                    // the field block
  /** The armed skill (its chip pressed, its starters shown), or null for plain chat. */
  activeSkill: HomeSkillId | null;
  /** The "/" list is open over the field: the chips and starters step aside. */
  slashOpen?: boolean;
  onPickSkill(id: HomeSkillId): void;
  /** The armed skill's chip tapped again: back to plain chat. */
  onClearSkill(): void;
  /** A starter's text into the field. */
  onFill(text: string): void;
  /** The upload starter: the video picker, inside the tap. */
  onUpload(): void;
  recent: HomeRecentRow[];
  onOpenThread(id: string): void;
  recentOnDesktop: boolean;                  // false while the sidebar lists the same chats
  editOpen?: boolean;                        // the editor is open to this account: the Edit chip
  /**
   * "home" (default): Home. "chat": the empty chat "New chat" opens (owner 2026-11-26): no greeting,
   * no carousel, no Recent; a heading, the chips and their starters, the field docked.
   */
  mode?: "home" | "chat";
  /** The creator's connected account (owner 2026-11-26: their picture and name on Home). Null: none known. */
  face?: HomeFace | null;
  /**
   * Funnel v3's first run (spec 2026-12-10 part 2): the face with its build ring and the status line in the greeting's
   * row, and the first Test card in the carousel's place (the phone has no room for both; the carousel returns with
   * the usual Home). Null or absent: the usual Home.
   */
  firstRun?: { face: React.ReactNode; status: React.ReactNode; card: React.ReactNode } | null;
  /** A quiet line over the field (the "Confirm your email" line). */
  aboveField?: React.ReactNode;
  /** The current account's figures, drawn under the greeting (plan 2026-12-11-home-stats-line). Null or absent: no
   *  line, Home as before. */
  stats?: AccountStats | null;
  /** An account's figures are on their way: the line holds its place, unseen, so nothing moves when they land. */
  statsPending?: boolean;
}

/** The creator as Home shows them: their picture (or initials), and the account's platform and handle. */
export interface HomeFace {
  picture: string | null;
  initials: string;
  platform: PlatformId | null;
  handle: string | null;
}

function FaceBlock({ face, className }: { face: HomeFace; className?: string }) {
  // The picture above the heading, centred, with the platform's mark at its corner, on Home and on New chat, at
  // every width (owner 2026-12-11: "add the profile pic in the center above the headline", "home and new chat";
  // it had stood beside the greeting on a phone, where it read as a second top bar). 48 on a phone, 56 from md.
  return (
    <div data-part="face" aria-hidden className={cn("mb-4 flex justify-center", className)}>
      <span className="relative inline-flex">
        <Avatar src={face.picture ?? undefined} alt="" fallback={face.initials} size="lg" className="size-12 md:size-14" />
        {face.platform && <PlatformBadge platform={face.platform} size={20} className="absolute -bottom-0.5 -right-0.5" />}
      </span>
    </div>
  );
}

/**
 * Home and the empty chat never scroll on a phone, the keyboard up or not (owner 2026-12-11, "the composer or the page
 * bugs out / moves around" in Safari). The dock's ground under the raised field (`[data-keyboard-dock]::after`,
 * globals.css) hangs below the dock by what the keyboard covers; inside the page that was overflow, so `<main>` scrolled
 * by the keyboard's height and one swipe carried the page and its field away under the top bar (measured in the iOS
 * 26.2 simulator: 337 of scroll). Clipped here, not hidden, so no scroll container is made (the dock stays sticky to
 * `<main>`); the raised field and its ground lie inside the clip.
 */
const HOME_NO_SCROLL = "max-md:[overflow-y:clip]";
/** Home's dock: the field alone, the Claude app's 8 at the phone's sides and foot. `-mt-5 pt-5` on a phone: the
 *  bottom edge starts 20 above the field (`EDGE_LEAD`) and must lie inside the dock's box (Safari blurs a
 *  backdrop only there), with the layout as before. */
const DOCK = "pointer-events-none sticky bottom-0 z-[1] -mx-4 -mt-5 px-2 pt-5 pb-[8px] md:mt-0 md:px-4 md:pt-0 md:pb-[24px]";
/** Home's dock on a phone, where the page does not scroll: placed over the screen's foot, out of the page's
 *  flow, so the field opening for typing (one row to two) covers the page's foot instead of squeezing it. */
const HOME_DOCK_PHONE = "max-md:absolute max-md:inset-x-0 max-md:bottom-0 max-md:mx-0 max-md:mt-0";
/** Home's dock from md (item 10, Claude desktop's new chat): in the page's flow, not docked, and put between the
 *  greeting and the card by `order` (the page's own box is `md:contents`, so its parts and the dock share one column).
 *  The DOM stays the phone's: a keyboard meets the card before the field there (accepted, spec §3.5). */
const HOME_DOCK_DESK = "md:static md:-order-1";
/** The page's top from md: the greeting's capitals about 312 down an 860 window (Claude #03's "Welcome" at ~313), the
 *  field's box from y 370 (Claude's 369.5), less on a shorter window. The greeting's 40 line starts at the column's
 *  top (its capitals 7 into it): 120 over half the window, at most 306 (at 860 the max governs: 50vh-120 is 310). With
 *  the face above it (56 and its 16) 72 less, so the greeting stands where it stands without one. Tuned in the browser
 *  (plan Task 7; 6 lower in the fix wave, measured at 1470 × 860). */
const HOME_TOP = "md:pt-[clamp(40px,calc(50vh-120px),306px)]";
const HOME_TOP_FACE = "md:pt-[clamp(40px,calc(50vh-192px),234px)]";
/** With the account's figures under the greeting (drawn, or holding their place while on their way): their row's 39
 *  (`home-stats.tsx`: a `text-ui` 21 number over a `text-meta` 18 label) and its 8 above (`mt-2`), 47 less again, so
 *  the field's box stays at y 370 (an estimate from the classes, to be measured in the browser). */
const HOME_TOP_STATS = "md:pt-[clamp(40px,calc(50vh-167px),259px)]";
const HOME_TOP_FACE_STATS = "md:pt-[clamp(40px,calc(50vh-239px),187px)]";
/** The room the phone's Home keeps under its page for the field at rest (the closed field's one 52 row, the dock's
 *  8 under it and 12 of air above it), so the carousel's last row is never under the field. */
const HOME_DOCK_ROOM = "max-md:pb-[72px]";
/** The same room with a quiet line over the field (`aboveField`, its 44 row): the line never lies over the page. */
const HOME_DOCK_ROOM_LINE = "max-md:pb-[116px]";
/**
 * The first run's page on a phone. Its card does not give way as the carousel does, so the page centres only what
 * fits (`safe`): taller than the room, it starts at the top, under the band <main> keeps free for the top bar, and
 * what does not fit is cut at its foot, above the field (the skills card, which clips its own content), never under
 * the menu. It is the room the result card's tiles ask about (`first-test-card.tsx`, `first-run-page`).
 */
const FIRST_RUN_PAGE = "max-md:justify-center-safe max-md:[container-type:size] max-md:[container-name:first-run-page]";
/**
 * The skills card under a first-run task card (the niche, `data-first-run-task="niche"`; the account step inline,
 * `"account"`), on a phone too short for both whole: not drawn, rather than cut at its foot under the task (a task card
 * on top and a cut menu under it is worse than the task alone; 375×667, 2026-12-11). Queries on the first-run page's
 * room; the card's wrapper is the `peer` (`peer-has`). The rooms both need, whole: the head (68; 101 with a thin
 * build's status line on three), the card's 24 above it, the skills card (256) and the task: the niche card 239 (587 to
 * 620), the account step about 310 (658 to 691). The other first-run cards fit with it at 375×667 (538 of room).
 */
const SKILLS_UNDER_TASK_TIGHT = [
  "[@container_first-run-page_(max-height:639.98px)]:peer-has-[[data-first-run-task=niche]]:hidden",
  "[@container_first-run-page_(max-height:699.98px)]:peer-has-[[data-first-run-task=account]]:hidden",
].join(" ");
/** The carousel's card width on the phone's Home: what the room left under the card allows (the card is 2 by 3;
 *  92 = the section's head, its row's padding and the card's Remix under it), 120 to 152 (its width elsewhere). The
 *  room grows to 320 at most, what a 152 card needs (a cap, not a basis: from 0, so it never squeezes the card above
 *  it): on a tall phone the page centres what it holds in what is left (owner 2026-12-10, the card and the carousel
 *  sat high over a gap above the field).
 *
 *  With less room than a 120 card and its Remix need (272), the cards shrink, down to 88, and lose the Remix under
 *  them (50 around them: the head and the row's padding; the card's preview still has Remix). The carousel is never
 *  hidden for height (owner 2026-12-11: "carousel ad back on mobile and desktop always"): the page gives it at least
 *  182, what an 88 card needs (132 + 50), by its own compact form (`HOME_PAGE`). Queries on the room the carousel sits
 *  in (`home-room`), so they are on its own box. */
/**
 * The phone's Home page, a size container (`home-page`; the first run's is `first-run-page`). It is one screen that
 * does not scroll, and the carousel shows at every common size (owner 2026-12-11): what the page holds above the
 * carousel's room gives way, in this order, so the room keeps 182 (an 88 card):
 *   1. the cards shrink to 88 (above, `CAROUSEL_TIGHT`);
 *   2. the skills card goes compact (`COMPACT`): each row its title alone (44 instead of 60; the second line, and an
 *      armed skill's promise line and hint, kept for a screen reader), the stage tabs stay; and the card's 24 above
 *      becomes 16, the room's 20 becomes 12. The card is 192 instead of 240: the page holds 64 less;
 *   3. without the figures, the picture above the greeting (`FACE_GIVES_WAY`; the menu still shows it), the
 *      greeting's own 16 back;
 *   4. the header's top (16), the card's (16) and the room's (12) all become 8: 20 less;
 *   5. the card's own top and foot (8 each) become 4, its stage tabs (an armed skill's back button) 40 become 32 (the
 *      tap area stays 44, `tap-44`), and its list sits right under them (4): 20 less, the card 172.
 * With the account's figures (`profileRow`) the phone draws no greeting (it stays the page's heading for a screen
 * reader): the picture and the figures are the header.
 *
 * What the page holds above the room (the greeting is 28 to 35 tall with the width; 35 here, the widest phone's, so
 * the room is never short of 182 on a narrower one):
 *                  header               card        room    held   +182 = the next step under
 *   figures   1    16 + 48 (picture)    24 + 240    20      348    530
 *             2    16 + 48              16 + 192    12      284    466
 *             4     8 + 48               8 + 192     8      264    446
 *             5     8 + 48               8 + 172     8      244    426 (the floor)
 *   picture   1    16 + 48 + 16 + 35    24 + 240    20      399    581
 *             2    16 + 48 + 16 + 35    16 + 192    12      335    517 (3: the picture goes)
 *   neither   1    16 + 35              24 + 240    20      335    517
 *             2,3  16 + 35              16 + 192    12      271    453
 *             4     8 + 35               8 + 192     8      251    433
 *             5     8 + 35               8 + 172     8      231    413 (the floor)
 * The page is the window less the top band (57) and the field's room under it (72; 116 with the quiet line over the
 * field, "Confirm your email"): 390×844 715 of page, 393×659 530, 375×667 538, 375×600 471 (427 with the line),
 * 320×568 439, an iPhone SE in Safari (about 375×550) about 421. Under the floor the carousel's foot goes under the
 * field (never hidden). A greeting on two lines (a long name on a narrow phone, without the figures) needs about 31
 * more than this counts. On a phone under about 352 wide the picture leaves the figures' row (`PROFILE_FACE`): the
 * row is the figures' 39, 9 less.
 */
const HOME_PAGE = "max-md:[container-type:size] max-md:[container-name:home-page]";
/** Steps 2, 4 and 5 (`HOME_PAGE`) on the skills card, the room and the greeting, at the page heights its header asks
 *  for. Written out per threshold: Tailwind reads whole class names. Step 4's 8 is marked important (`!`): it must win
 *  over step 2's 16 / 12 and the header's own 16, which match on the same pages. */
const COMPACT = {
  /** The figures' row: steps under 530, 466, 446. */
  figures: {
    guide:
      "max-md:[@container_home-page_(max-height:529.98px)]:mt-4 max-md:[@container_home-page_(max-height:529.98px)]:[&_[data-part=skill-line]]:sr-only max-md:[@container_home-page_(max-height:529.98px)]:[&_[data-part=skill-row]]:min-h-11 max-md:[@container_home-page_(max-height:529.98px)]:[&_[data-part=skill-row]]:py-1 max-md:[@container_home-page_(max-height:465.98px)]:mt-2! max-md:[@container_home-page_(max-height:445.98px)]:py-1 max-md:[@container_home-page_(max-height:445.98px)]:[&_[data-part=skill-bar]]:h-8 max-md:[@container_home-page_(max-height:445.98px)]:[&_ul]:mt-0",
    room: "max-md:[@container_home-page_(max-height:529.98px)]:mt-3 max-md:[@container_home-page_(max-height:465.98px)]:mt-2!",
    head: "",
  },
  /** The picture above the greeting: step 2 under 581 (3 under 517), 4 under 453, 5 under 433. */
  picture: {
    guide:
      "max-md:[@container_home-page_(max-height:580.98px)]:mt-4 max-md:[@container_home-page_(max-height:580.98px)]:[&_[data-part=skill-line]]:sr-only max-md:[@container_home-page_(max-height:580.98px)]:[&_[data-part=skill-row]]:min-h-11 max-md:[@container_home-page_(max-height:580.98px)]:[&_[data-part=skill-row]]:py-1 max-md:[@container_home-page_(max-height:452.98px)]:mt-2! max-md:[@container_home-page_(max-height:432.98px)]:py-1 max-md:[@container_home-page_(max-height:432.98px)]:[&_[data-part=skill-bar]]:h-8 max-md:[@container_home-page_(max-height:432.98px)]:[&_ul]:mt-0",
    room: "max-md:[@container_home-page_(max-height:580.98px)]:mt-3 max-md:[@container_home-page_(max-height:452.98px)]:mt-2!",
    head: "max-md:[@container_home-page_(max-height:452.98px)]:mt-2!",
  },
  /** Neither, the greeting alone: steps under 517, 453, 433. */
  greeting: {
    guide:
      "max-md:[@container_home-page_(max-height:516.98px)]:mt-4 max-md:[@container_home-page_(max-height:516.98px)]:[&_[data-part=skill-line]]:sr-only max-md:[@container_home-page_(max-height:516.98px)]:[&_[data-part=skill-row]]:min-h-11 max-md:[@container_home-page_(max-height:516.98px)]:[&_[data-part=skill-row]]:py-1 max-md:[@container_home-page_(max-height:452.98px)]:mt-2! max-md:[@container_home-page_(max-height:432.98px)]:py-1 max-md:[@container_home-page_(max-height:432.98px)]:[&_[data-part=skill-bar]]:h-8 max-md:[@container_home-page_(max-height:432.98px)]:[&_ul]:mt-0",
    room: "max-md:[@container_home-page_(max-height:516.98px)]:mt-3 max-md:[@container_home-page_(max-height:452.98px)]:mt-2!",
    head: "max-md:[@container_home-page_(max-height:452.98px)]:mt-2!",
  },
} as const;
/** Without the figures, the picture above the greeting gives way under 517 of page (step 3 above); the greeting then
 *  takes its own 16 under the top bar. */
const FACE_GIVES_WAY = "max-md:[@container_home-page_(max-height:516.98px)]:hidden";
const HEAD_AFTER_FACE_GAVE_WAY = "max-md:[@container_home-page_(max-height:516.98px)]:mt-4";
/** The picture, the greeting and the figures (`data-part="profile"`). Desktop: a column, as the page drew them before
 *  (the picture, the greeting, the figures under it). Phone: the picture (order 1) and the figures (order 2) in one
 *  row, centred as a group, 16 apart, 16 under the top bar (8 at step 4, `HOME_PAGE`); the greeting is not drawn there
 *  (`max-md:sr-only`, still the page's heading). */
const PROFILE_ROW =
  "flex flex-col max-md:mt-4 max-md:flex-row max-md:flex-wrap max-md:items-center max-md:justify-center max-md:gap-x-4 max-md:gap-y-4 max-md:[@container_home-page_(max-height:465.98px)]:mt-2!";
/** The picture in that row gives way on a page under 320 wide (a phone under about 352): the row needs the picture's 48,
 *  16 and the figures' 255 at their widest (YouTube's "Subscribers"), and wrapped the figures would add a line the
 *  page's arithmetic does not count. The figures stay; the menu still shows the picture. */
const PROFILE_FACE = "max-md:order-1 max-md:mb-0 max-md:@max-[320px]:hidden";
/** The block from md (item 10): one item of the page's column, before the field (`order`, so the figures go with the
 *  greeting), the field's box 24 under the figures (this 16 and the field's own 8). */
const PROFILE_DESK = "md:-order-2 md:mb-4";
/** The room gone only when the carousel draws nothing (no proven videos came back: `RemixCarousel` renders nothing,
 *  the room's inner box is empty). Never for height. */
const CAROUSEL_ROOM_GONE = "max-md:has-[>:empty]:hidden";
const CAROUSEL_TIGHT = [
  "[@container_home-room_(max-height:271.98px)]:[--remix-card-w:clamp(88px,calc((100cqh_-_50px)*2/3),120px)]",
  "[@container_home-room_(max-height:271.98px)]:[&_[data-part=remix-go]]:hidden",
].join(" ");
const CAROUSEL_FIT =
  "max-md:flex max-md:min-h-0 max-md:flex-1 max-md:max-h-[320px] max-md:flex-col max-md:[container-type:size] max-md:[container-name:home-room] max-md:[--remix-card-w:clamp(120px,calc((100cqh_-_92px)*2/3),152px)] " +
  CAROUSEL_ROOM_GONE;

/** The tile of a row whose summary is not in yet: the plain chat mark. */
const PLAIN_TILE: ChatTileData = { lead: "chat", frame: null, still: null };

function RecentRow({ row, onOpen }: { row: HomeRecentRow; onOpen(id: string): void }) {
  // Named for the chat's title; its line (or when it was last written to) is the description.
  const uid = useId();
  // One shape with or without Library's summary: when the summary lands, only the
  // tile's picture, the line and the gauge change; the row keeps its place and its height.
  const tile = row.summary?.tile ?? PLAIN_TILE;
  const line = row.summary ? row.summary.line : row.when;
  const gauge = row.summary?.gauge ?? null;
  const posted = row.summary?.posted ?? null;
  return (
    // As a Library row: the button's ::after covers the row, so a tap anywhere but the gauge opens
    // the chat; the gauge is outside the button (a link in a button is not allowed).
    <li data-chat={row.id} className="relative flex items-center gap-3">
      <button
        type="button"
        aria-labelledby={`${uid}-title`}
        aria-describedby={line ? `${uid}-line` : undefined}
        onClick={() => onOpen(row.id)}
        className="flex min-h-[72px] min-w-0 flex-1 items-center gap-3 py-2 text-left after:absolute after:inset-0"
      >
        {/* 42 × 56 at every width: Home's rows are not Library's table. */}
        <ChatTile {...tile} table={false} />
        <span className="min-w-0 flex-1">
          <span id={`${uid}-title`} className="block truncate text-ui font-[560] text-foreground">
            {row.title}
          </span>
          {posted ? (
            // A posted chat: Library's phone line at every width (Home has no column): the numbers one
            // unbroken piece, the mark on its own line (ruling 30).
            <span id={`${uid}-line`} className={POSTED_LINE_HOME}>
              <PostedPhoneLine line={posted.phone} />
            </span>
          ) : (
            line && (
              <span id={`${uid}-line`} className="mt-px block truncate text-meta text-foreground-secondary tabular-nums">
                {line}
              </span>
            )
          )}
        </span>
      </button>
      {gauge && (
        // Above the row's ::after; every tap but the gauge link's goes through to the row.
        <span data-part="gauge" className="pointer-events-none relative z-[1] flex shrink-0">
          <ChatGauge gauge={gauge} title={row.title} size={40} />
        </span>
      )}
    </li>
  );
}

export function HomeScreen({
  greeting,
  remixes,
  opener,
  trailing,
  field,
  activeSkill,
  slashOpen = false,
  onPickSkill,
  onClearSkill,
  onFill,
  onUpload,
  recent,
  onOpenThread,
  recentOnDesktop,
  editOpen = false,
  mode = "home",
  face = null,
  firstRun = null,
  aboveField = null,
  stats = null,
  statsPending = false,
}: HomeScreenProps): React.JSX.Element {
  const recentId = useId();
  // Every skill, by stage, as one card; the armed one in its place (phone Home and New chat).
  const guide = (className: string) => (
    <SkillGuide
      className={className}
      active={activeSkill}
      onPick={onPickSkill}
      onClear={onClearSkill}
      onFill={onFill}
      onUpload={onUpload}
      editOpen={editOpen}
    />
  );

  if (mode === "chat") {
    // An empty chat (owner 2026-11-27; refined 2026-12-04): the heading, the skill chips and the armed
    // skill's starters in the middle of the page, the field docked at the bottom as it is inside a
    // thread (the thread's 720 column, 8 above the bottom on the phone, 24 from md up).
    return (
      <div data-testid="home-next" data-mode="chat" className={cn("flex w-full flex-1 flex-col", HOME_NO_SCROLL)}>
        {/* Phone: the Claude app's top bar (owner 2026-12-10): the menu, no title (the heading is the page's). */}
        {opener && <PlaceTopBar leading={opener} trailing={trailing} />}
        <div className="mx-auto flex w-full max-w-[752px] flex-1 flex-col px-4">
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            {face && <FaceBlock face={face} />}
            <h1 className="px-1 text-3xl font-bold leading-[35px] text-foreground md:text-4xl md:leading-10" style={{ letterSpacing: "-0.035em" }}>
              What are we making?
            </h1>
            {/* Every skill by stage (owner 2026-12-05), in the starters' 560. */}
            {!slashOpen && guide("mt-8 max-w-[560px]")}
          </div>
          {/* As Home's dock: the field alone, the Claude app's 8 at the phone's sides and foot, the
              page fading out under it on a phone (`ScrollEdge`, owner 2026-12-10). */}
          <div data-part="dock" data-keyboard-dock="" className={DOCK}>
            <div className="pointer-events-auto relative">
              {field}
              <ScrollEdge side="bottom" foot="8px" className="absolute -inset-x-2 -top-5 -bottom-2 -z-10 md:hidden" />
            </div>
          </div>
        </div>
      </div>
    );
  }
  // The global h1 tracking is unlayered and beats a utility: set inline (from md an important class beats it: Claude
  // desktop's regular greeting, -0.02em). On a phone the size
  // follows the screen (22 to 30): at a flat 30 "Good afternoon, Alexandra." took two lines
  // on a 390 phone (measured 2026-12-05), and the second line pushed Recent below the fold.
  // The size is the width a 26-character greeting needs across the page, so a usual name stays on one line; a
  // longer one wraps, balanced. The first run's face (52) beside it takes the smaller size (the v6 board's 24 on a
  // 390 phone).
  const heading = (
    <h1
      className={`min-w-0 flex-1 font-bold leading-[1.17] text-balance text-foreground md:text-4xl md:leading-10 md:font-normal md:tracking-[-0.02em]! ${
        firstRun
          ? "text-[length:clamp(22px,calc((100vw-88px)*0.08),30px)] md:text-center"
          : "text-[length:clamp(24px,calc((100vw-40px)*0.08),30px)] text-center"
      }`}
      style={{ letterSpacing: "-0.035em" }}
      aria-busy={greeting === null || undefined}
    >
      {greeting ?? "\u00A0"}
    </h1>
  );
  // The account's figures are drawn (or hold their place): on a phone the picture and the figures share one row
  // (`PROFILE_ROW`). Not in the first run (its status line is under the greeting).
  const profileRow = !firstRun && (stats !== null || statsPending);
  // From md the page's top gives back the room the picture and the figures' row take above the field (`HOME_TOP`).
  const deskTop = face || firstRun ? (profileRow ? HOME_TOP_FACE_STATS : HOME_TOP_FACE) : profileRow ? HOME_TOP_STATS : HOME_TOP;
  // The skills card's compact form, at the page height this header asks for (`HOME_PAGE`). Not in the first run.
  const compact = firstRun ? null : profileRow ? COMPACT.figures : face ? COMPACT.picture : COMPACT.greeting;
  // On a phone 16 under the top bar (the picture's 16 when it is there). No line under the greeting (owner 2026-12-10:
  // "remove the earned line"); in the first run, its status line.
  const head = (
    <div
      data-part="head"
      className={cn(
        "flex items-center gap-3 px-1",
        // In the figures' row: not drawn on a phone (the picture and the figures are the header; still the page's
        // heading for a screen reader), drawn from md up. Under the picture: its own 16 back when the picture gives way.
        // From md alone (no figures): an item of the page's column before the field (`order`), the field's box 24
        // under it (its 16 and the field's own 8); in the figures' block the block carries both (`PROFILE_DESK`).
        profileRow
          ? "max-md:sr-only"
          : ["md:-order-2 md:mb-4 md:mt-0", firstRun || !face ? "mt-4" : HEAD_AFTER_FACE_GAVE_WAY, compact?.head],
      )}
    >
      {/* Phone: the greeting alone, centred (owner 2026-12-11: "center the headline"). The creator's picture
          stood beside it (owner 2026-12-09) until, under the top bar's two round buttons, it read as a second
          top bar (owner 2026-12-11: "a doubled top navigation ... make this better and clean"); Profile is in
          the menu. In the first run, the face with its build ring stays beside it: it is a button (the build
          sheet). */}
      {firstRun && (
        <span data-part="face-phone" className="flex shrink-0 md:hidden">
          {firstRun.face}
        </span>
      )}
      {firstRun ? (
        <div className="min-w-0 flex-1">
          {heading}
          {firstRun.status}
        </div>
      ) : (
        heading
      )}
    </div>
  );
  return (
    <div data-testid="home-next" className={cn("@container relative flex w-full flex-1 flex-col max-md:min-h-0", HOME_NO_SCROLL)}>
      {/* Phone: the Claude app's top bar (owner 2026-12-10): the menu at the left, New chat at the right, no
          title (the greeting is the heading). */}
      {opener && <PlaceTopBar leading={opener} trailing={trailing} />}
      <div
        className={cn(
          "mx-auto flex w-full max-w-[1012px] flex-1 flex-col px-4 max-md:min-h-0 md:pb-12",
          deskTop,
        )}
      >
        {/* The page: everything but the field. On a phone it grows, so the dock sits at the bottom of the screen
            when the page is shorter than it, and it starts in the band the shell keeps free. From md it draws no box
            (`md:contents`): its parts and the dock are items of the column above, ordered greeting, field, card. */}
        <div data-part="page" className={cn("flex flex-1 flex-col md:contents max-md:min-h-0 max-md:justify-center max-md:[overflow-y:clip]", aboveField ? HOME_DOCK_ROOM_LINE : HOME_DOCK_ROOM, firstRun ? FIRST_RUN_PAGE : HOME_PAGE)}>
          {/* The first run: its face (the build ring round the picture, a button that opens the build sheet) above
              the greeting from md up, as the face is. */}
          {firstRun ? (
            <div data-part="face" className="mb-4 hidden justify-center md:-order-2 md:flex">
              {firstRun.face}
            </div>
          ) : (
            !profileRow && face && <FaceBlock face={face} className={cn("max-md:mt-4 md:-order-2", FACE_GIVES_WAY)} />
          )}
          {profileRow ? (
            // The account's figures (plan 2026-12-11-home-stats-line). Phone: the picture at the left of the three
            // figures in one row, centred as a group (owner 2026-12-11, a TikTok / Instagram profile's header), in place
            // of the picture's own row, and no greeting drawn (owner 2026-12-11: the carousel always; it stays the
            // page's heading). Desktop: as without them, the picture above the greeting, then the figures under it. One
            // order in the page (picture, greeting, figures), so a screen reader hears the greeting first. From md the
            // block is one item of the column, before the field (`order`), the 16 under its last line (`PROFILE_DESK`).
            <div data-part="profile" className={cn(PROFILE_ROW, PROFILE_DESK)}>
              {face && <FaceBlock face={face} className={PROFILE_FACE} />}
              {head}
              <HomeStats stats={stats} pending={statsPending} className="mt-2 max-md:order-2 max-md:mt-0" />
            </div>
          ) : (
            head
          )}

          {/* The first run's first Test card, in the carousel's place, under the greeting (the v6 board). */}
          {firstRun && <div className="peer mt-6 md:mx-auto md:mt-1 md:w-full md:max-w-[720px]">{firstRun.card}</div>}

          {/* Every skill, by stage, under the greeting, scrolling with the page; from md up in the
              field's 720. It stays while the "/" list is open: that opens over the field. */}
          {guide(firstRun ? `mt-4 md:mx-auto md:mt-4 md:max-w-[720px] ${SKILLS_UNDER_TASK_TIGHT}` : `mt-6 md:mx-auto md:mt-1 md:max-w-[720px] ${compact?.guide ?? ""}`)}

          {/* The remix carousel (owner 2026-11-26), in the field's column. On a phone it takes the room left above
              the field, its cards sized to it (`CAROUSEL_FIT`). Not in the first run: its card is in its place. */}
          {remixes && !firstRun && (
            <div className={cn("mx-auto mt-5 w-full max-w-[720px] md:mt-8", CAROUSEL_FIT, compact?.room)}>
              <div className={CAROUSEL_TIGHT}>{remixes}</div>
            </div>
          )}

          {recent.length > 0 && (
            // From md up as wide as the field, so a title and its time are not a page apart.
            <section
              aria-labelledby={recentId}
              // Not on a phone (owner 2026-12-10): Home is one screen there, and the menu lists the chats.
              className={cn("mt-7 max-md:hidden md:mx-auto md:mt-8 md:w-full md:max-w-[720px]", !recentOnDesktop && "md:hidden")}
            >
              <SectionHead id={recentId} title="Recent" link={{ href: "/library", label: "Library" }} />
              <ul className="mt-1 divide-y divide-border rounded-3xl bg-surface px-4 shadow-[var(--shadow-rest)] md:mt-0">
                {recent.map((row) => (
                  <RecentRow key={row.id} row={row} onOpen={onOpenThread} />
                ))}
              </ul>
            </section>
          )}
          {/* No room for the keyboard at the page's end: the phone's Home does not scroll (owner 2026-12-10). The
              raised field and the keyboard cover its foot; under the field the page's ground (globals.css). */}
        </div>

        {/* The dock: the field alone, floating. No band behind it (owner 2026-12-09: the band cut the
            carousel off). As the Claude app's (owner 2026-12-10, measured on its screenshots): the
            page stays sharp right up to the field, shows soft through the field's light glass, and
            under the field on a phone fading out to the page's foot, so no card shows sharp there and no
            line shows (`ScrollEdge`). Taps outside the field go through to the page. `data-keyboard-dock`: a tap
            on the field brings the keyboard up without Safari panning the page (use-keyboard-viewport). */}
        <div data-part="dock" data-keyboard-dock="" className={cn(DOCK, HOME_DOCK_PHONE, HOME_DOCK_DESK)}>
          <div className="pointer-events-auto relative mx-auto mt-2 w-full max-w-[720px]">
            {/* A quiet line over the field when given (the first run's "Confirm your email"). */}
            {aboveField}
            {field}
            <ScrollEdge side="bottom" foot="8px" className="absolute -inset-x-2 -top-5 -bottom-2 -z-10 md:hidden" />
          </div>
        </div>
      </div>
    </div>
  );
}
