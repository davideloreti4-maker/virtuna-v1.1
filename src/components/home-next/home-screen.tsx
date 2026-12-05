"use client";

import * as React from "react";
import { useId, useSyncExternalStore } from "react";
import Link from "next/link";

import {
  ChatGauge,
  ChatTile,
  POSTED_LINE_HOME,
  PostedPhoneLine,
  type ChatRowData,
  type ChatTileData,
  type RowPosted,
} from "@/components/library-next/chat-row";
import { EARN } from "@/components/shell/nav-config";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { creditsLabel } from "@/components/thread-next/thread-field";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { PlatformBadge, PlatformLogo, type PlatformId } from "@/components/brand/platform-logo";
import { cn } from "@/lib/utils";

import { SectionHead } from "./section-head";
import { SkillChips, SkillGuide, SkillStarters, type HomeSkillId } from "./skill-chips";

export type { HomeSkillId } from "./skill-chips";

/**
 * Whether Home is drawn for a desk (md up) or a phone, read from the store `matchMedia` keeps, so the
 * first client render already knows it and the chips are never drawn in one place and then moved.
 * The chips live in one place or the other, never both (one "Skills" list for a screen reader).
 * The server gets the desk's layout.
 */
const WIDE = "(min-width: 768px)";
function subscribeWide(onChange: () => void) {
  const list = window.matchMedia(WIDE);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}
const wideNow = () => window.matchMedia(WIDE).matches;
const wideOnServer = () => true;
function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, wideNow, wideOnServer);
}

/**
 * Home (spec 2026-11-23 §3; refined by the owner's rulings of 2026-12-04, spec
 * `2026-12-04-home-newchat-chat-mark-design.md`): what /home shows when no chat is open.
 * Presentational: the composer draws the field and hands it in, and the container (`home-next.tsx`)
 * reads the greeting's name, the chats and the sidebar's state.
 *
 *   phone                                desktop (beside the sidebar)
 *   opener ··············· 30 credits    (no top row: the sidebar has both)
 *   Good morning, Nia.                   the face, then the greeting, centred
 *   ♪ @nia · $0 of $65k earned ›         the same line, centred (the money part links to Earn)
 *   ┌ [Find what works|Plan a video|…] ┐ (the chips are in the dock)
 *   │ ◎ Explore · what it does       ›  │
 *   │ ⟲ Remix · what it does         ›  │  a row arms its skill: the card becomes it
 *   └──────────────────────────────────┘
 *   Proven videos to remix · Discover ›  the same row, in the field's 720
 *   Recent ··········· Library ›         Recent only while the sidebar is the rail
 *   ───────── the dock (sticky, at the bottom of the screen) ─────────
 *                                        the armed skill's starters (only with a skill armed)
 *                                        [Simulate][Hooks][Script][Remix][…] one row
 *   the field                            the field, 720 wide
 *
 * The field is docked as it is on New chat and in a thread (owner 2026-12-04: on Home it was part of
 * the page and scrolled away), and the six skill cards became the chip row above it. On a phone the
 * skills sit under the greeting and scroll with the page (owner 2026-12-05: in the dock they covered a
 * fifth of the screen and cut Recent; the field's own Skills button is in the dock), so the phone's
 * dock is the field alone; and they are one card, by stage, each skill saying what it does
 * (`SkillGuide`, owner 2026-12-05: "as a new user I feel a bit lost"). New chat shows the same card.
 *
 * A recent chat is drawn as Library draws it: its tile, its title, its line
 * ("3 hooks · simulated 2h ago"; a posted chat's line as Library's phone draws it, "Posted 4d ago ·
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

/** The row's label (ruling 18). */
export const MONEY_MADE = "Money made";

/**
 * What feeds the "Money made" row (ruling 24b). Not passed, or null: no row and no space, Home as it was
 * before the row.
 * - `loading`: not known yet; the row's space is kept, empty and silent.
 * - `shown`: the row. `amount` in money words ("$0"), or null when it could not be read (an enrolled
 *   creator is not told "$0" for that: the row then says the goal alone); `goal` is what it counts
 *   toward ("$65k"). Owner 2026-11-26: the amount and the goal sit at the right, "$0 / $65k", where
 *   the rate ("Earn 50%") was; the rate is Earn's to say.
 */
export type HomeMoney = { state: "loading" } | { state: "shown"; amount: string | null; goal: string };

export interface HomeScreenProps {
  greeting: string | null;                   // null: not known yet (the profile is loading); the line holds its place
  /** "Money made" (see `HomeMoney`): not passed or null, no money in the line under the greeting. */
  money?: HomeMoney | null;
  /** The remix carousel (`RemixCarousel`), drawn by the composer. Not given: nothing. */
  remixes?: React.ReactNode;
  /** The phone's way into the drawer (the creator's picture), first in the top row. Not given: none. */
  opener?: React.ReactNode;
  credits: number | null;                    // null: unlimited or not loaded, no pill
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
  onMore(): void;                            // the More chip: the More sheet (Ideas, Explore, Read my account)
  editOpen?: boolean;                        // the editor is open to this account: the Edit chip
  /**
   * "home" (default): Home. "chat": the empty chat "New chat" opens (owner 2026-11-26): no greeting,
   * no money, no carousel, no Recent; a heading, the chips and their starters, the field docked.
   */
  mode?: "home" | "chat";
  /** The creator's connected account (owner 2026-11-26: their picture and name on Home). Null: none known. */
  face?: HomeFace | null;
}

/** The creator as Home shows them: their picture (or initials), and the account's platform and handle. */
export interface HomeFace {
  picture: string | null;
  initials: string;
  platform: PlatformId | null;
  handle: string | null;
}

function FaceBlock({ face }: { face: HomeFace }) {
  // Desktop: the picture above the greeting, centred, with the platform's mark at its corner; the
  // handle under the greeting. The phone shows the picture in its top row (the opener) already.
  return (
    <div data-part="face" aria-hidden className="mb-4 hidden justify-center md:flex">
      <span className="relative inline-flex">
        <Avatar src={face.picture ?? undefined} alt="" fallback={face.initials} size="lg" className="size-14" />
        {face.platform && <PlatformBadge platform={face.platform} size={20} className="absolute -bottom-0.5 -right-0.5" />}
      </span>
    </div>
  );
}

/**
 * The line under the greeting: the connected account, then what it has earned toward the goal, as a
 * link to Earn (owner 2026-12-04: the "Money made" card folded into this line). Ink only: nothing
 * coral, nothing green. With neither, no line.
 */
function IdentityLine({ face, money }: { face: HomeFace | null; money: HomeMoney | null | undefined }) {
  const handle = face?.handle ?? null;
  const shown = money?.state === "shown" ? money : null;
  if (!handle && !shown) return null;
  return (
    <p data-part="identity" className="mt-1.5 flex min-w-0 items-center gap-1.5 px-1 text-ui text-foreground-secondary md:justify-center">
      {handle && (
        <span data-part="handle" className="flex min-w-0 items-center gap-1.5">
          {face?.platform && <PlatformLogo platform={face.platform} size={14} />}
          <span className="truncate">@{handle}</span>
        </span>
      )}
      {handle && shown && (
        <span aria-hidden className="text-foreground-muted">
          ·
        </span>
      )}
      {shown && <MoneyLink amount={shown.amount} goal={shown.goal} />}
    </p>
  );
}

/** What the creator has earned through us toward the goal, as a link to Earn ("$0 of $65k earned ›").
 *  With no amount (it could not be read, ruling 24c) the goal alone. */
function MoneyLink({ amount, goal }: { amount: string | null; goal: string }) {
  return (
    <Link
      href={EARN.href}
      data-part="money"
      aria-label={amount === null ? `${MONEY_MADE}. Goal ${goal}` : `${MONEY_MADE}: ${amount} of ${goal}`}
      className="tap-44 inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap tabular-nums hover:text-foreground"
    >
      {amount !== null ? (
        <>
          <span className="font-[560] text-foreground">{amount}</span>&nbsp;of {goal} earned
        </>
      ) : (
        <>Goal {goal}</>
      )}
      <ChevronIcon size={14} aria-hidden className="text-foreground-muted" />
    </Link>
  );
}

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
  money,
  remixes,
  opener,
  credits,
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
  onMore,
  editOpen = false,
  mode = "home",
  face = null,
}: HomeScreenProps): React.JSX.Element {
  const recentId = useId();
  const wide = useWide();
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
    // thread (the thread's 720 column, 30 above the bottom on the phone, 24 from md up), on the page's
    // own ground so nothing shows through it.
    return (
      <div data-testid="home-next" data-mode="chat" className="flex w-full flex-1 flex-col max-md:-mt-[var(--mobile-nav-band)]">
        <div className="mx-auto flex w-full max-w-[752px] flex-1 flex-col px-4">
          <div className="flex h-[var(--mobile-nav-band)] shrink-0 items-end px-1 md:hidden">
            {opener && (
              <div data-part="opener" className="flex shrink-0">
                {opener}
              </div>
            )}
          </div>
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <h1 className="px-1 text-3xl font-bold leading-[35px] text-foreground md:text-4xl md:leading-10" style={{ letterSpacing: "-0.035em" }}>
              What are we making?
            </h1>
            {/* Every skill by stage (owner 2026-12-05), in the starters' 560. */}
            {!slashOpen && guide("mt-8 max-w-[560px]")}
          </div>
          <div data-part="dock" className="sticky bottom-0 z-[1] -mx-4 bg-background px-4 pb-[30px] md:pb-[24px]">
            {field}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div data-testid="home-next" className="@container flex w-full flex-1 flex-col max-md:-mt-[var(--mobile-nav-band)]">
      <div className="mx-auto flex w-full max-w-[1012px] flex-1 flex-col px-4">
        {/* Phone only: in the band the shell keeps free above the page (10 + 36). */}
        <div className="flex h-[var(--mobile-nav-band)] shrink-0 items-end justify-between px-1 md:hidden">
          {/* The picture opens the drawer, which carries You, Earn and Settings as the sidebar does. */}
          {opener && (
            <div data-part="opener" className="flex shrink-0 md:hidden">
              {opener}
            </div>
          )}
          {credits !== null && (
            // The tag part, as the sidebar's balance is drawn; centred on the picture ((36 - 24) / 2).
            // At the right with or without an opener beside it.
            <Badge data-part="credits" className="mb-1.5 ml-auto tabular-nums">
              {creditsLabel(credits)}
            </Badge>
          )}
        </div>

        {/* The page: everything but the field, scrolling above the dock. It grows, so the dock sits at
            the bottom of the screen when the page is shorter than it. */}
        <div data-part="page" className="flex flex-1 flex-col pb-6 md:pt-[clamp(40px,12vh,140px)]">
          {face && <FaceBlock face={face} />}
          {/* The global h1 tracking is unlayered and beats a utility: set inline. On a phone the size
              follows the screen (24 to 30): at a flat 30 "Good afternoon, Alexandra." took two lines on
              a 390 phone (measured 2026-12-05), and the second line pushed Recent below the fold. The
              size is the width a 26-character greeting needs, so a usual name stays on one line; a
              longer one wraps, balanced. */}
          <h1
            className="mt-4 px-1 text-[length:clamp(24px,calc((100vw-40px)*0.08),30px)] font-bold leading-[1.17] text-balance text-foreground md:mt-0 md:text-center md:text-4xl md:leading-10"
            style={{ letterSpacing: "-0.035em" }}
            aria-busy={greeting === null || undefined}
          >
            {greeting ?? "\u00A0"}
          </h1>
          <IdentityLine face={face} money={money} />

          {/* Phone: every skill, by stage, under the greeting, scrolling with the page. It stays while
              the "/" list is open: that opens over the field, far from here. */}
          {!wide && guide("mt-6")}

          {/* The remix carousel (owner 2026-11-26), in the field's column. */}
          {remixes && <div className="mx-auto mt-7 w-full max-w-[720px] md:mt-8">{remixes}</div>}

          {recent.length > 0 && (
            // From md up as wide as the field, so a title and its time are not a page apart.
            <section
              aria-labelledby={recentId}
              className={cn("mt-7 md:mx-auto md:mt-8 md:w-full md:max-w-[720px]", !recentOnDesktop && "md:hidden")}
            >
              <SectionHead id={recentId} title="Recent" link={{ href: "/library", label: "Library" }} />
              <ul className="mt-1 divide-y divide-border rounded-3xl bg-surface px-4 shadow-[var(--shadow-rest)] md:mt-0">
                {recent.map((row) => (
                  <RecentRow key={row.id} row={row} onOpen={onOpenThread} />
                ))}
              </ul>
            </section>
          )}
        </div>

        {/* The dock: on the page's ground, with a short fade above it so the page passes under it
            rather than being cut. From md up the armed skill's starters and the chips, then the
            field; on a phone the field alone. */}
        <div
          data-part="dock"
          className="sticky bottom-0 z-[1] -mx-4 bg-background px-4 pb-[30px] before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-gradient-to-b before:from-transparent before:to-background md:pb-[24px]"
        >
          <div className="mx-auto flex w-full max-w-[720px] flex-col">
            {wide && !slashOpen && (
              <>
                <SkillStarters skill={activeSkill} onFill={onFill} onUpload={onUpload} className="mb-2" />
                <SkillChips active={activeSkill} onPick={onPickSkill} onClear={onClearSkill} onMore={onMore} editOpen={editOpen} />
              </>
            )}
            <div className="mt-2">{field}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
