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
import { cn } from "@/lib/utils";

import { SectionHead } from "./section-head";
import { SkillGuide, type HomeSkillId } from "./skill-chips";

export type { HomeSkillId } from "./skill-chips";

/**
 * Home (spec 2026-11-23 §3; refined by the owner's rulings of 2026-12-04, spec
 * `2026-12-04-home-newchat-chat-mark-design.md`): what /home shows when no chat is open.
 * Presentational: the composer draws the field and hands it in, and the container (`home-next.tsx`)
 * reads the greeting's name, the chats and the sidebar's state.
 *
 *   phone                                desktop (beside the sidebar)
 *   (opener) Good morning, Nia.          the face, then the greeting, centred (no opener: the sidebar)
 *   ┌ [1 Find | 2 Plan | 3 Post] ──────┐ the same card, in the field's 720
 *   │ ◎ Explore · what it does       ›  │
 *   │ ⟲ Remix · what it does         ›  │  a row arms its skill: the card becomes it
 *   └──────────────────────────────────┘
 *   Proven videos to remix · Discover ›  the same row, in the field's 720
 *   Recent ··········· Library ›         Recent only while the sidebar is the rail
 *   ───────── the dock (sticky, at the bottom of the screen, no ground: the page passes under) ─────────
 *   the field                            the field, 720 wide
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
  /** The phone's way into the drawer (the creator's picture), first in the top row. Not given: none. */
  opener?: React.ReactNode;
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

/** Home's dock: the field alone, the Claude app's 8 at the phone's sides and foot. `-mt-5 pt-5` on a phone: the
 *  bottom edge starts 20 above the field (`EDGE_LEAD`) and must lie inside the dock's box (Safari blurs a
 *  backdrop only there), with the layout as before. */
const DOCK = "pointer-events-none sticky bottom-0 z-[1] -mx-4 -mt-5 px-2 pt-5 pb-[8px] md:mt-0 md:px-4 md:pt-0 md:pb-[24px]";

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
  return (
    <div data-testid="home-next" className="@container flex w-full flex-1 flex-col max-md:-mt-[var(--mobile-nav-band)]">
      <div className="mx-auto flex w-full max-w-[1012px] flex-1 flex-col px-4">
        {/* The page: everything but the field, scrolling under the dock. It grows, so the dock sits at
            the bottom of the screen when the page is shorter than it. On a phone it starts in the band
            the shell keeps free (the root's negative margin): the picture is in the greeting's row now,
            not in a row of its own above it (owner 2026-12-09). */}
        <div data-part="page" className="flex flex-1 flex-col pb-6 md:pt-[clamp(40px,12vh,140px)]">
          {face && <FaceBlock face={face} />}
          {/* On a phone 20 under the page's top, the picture's own distance from the side (16 + 4), owner
              2026-12-10: "move the headline and profile pic a bit down so it matches the margin on the
              sides". No line under the greeting any more (the same day: "remove the earned line"). */}
          <div data-part="head" className="mt-5 flex items-center gap-3 px-1 md:mt-0">
            {/* Phone only: the picture opens the drawer, which carries You, Earn and Settings as the
                sidebar does. */}
            {opener && (
              <div data-part="opener" className="flex shrink-0 md:hidden">
                {opener}
              </div>
            )}
            {/* The global h1 tracking is unlayered and beats a utility: set inline. On a phone the size
                follows the screen (22 to 30): at a flat 30 "Good afternoon, Alexandra." took two lines
                on a 390 phone (measured 2026-12-05), and the second line pushed Recent below the fold.
                The size is the width a 26-character greeting needs beside the picture (36 + 12), so a
                usual name stays on one line; a longer one wraps, balanced. */}
            <h1
              className={`min-w-0 flex-1 font-bold leading-[1.17] text-balance text-foreground md:text-center md:text-4xl md:leading-10 ${
                opener ? "text-[length:clamp(22px,calc((100vw-88px)*0.08),30px)]" : "text-[length:clamp(24px,calc((100vw-40px)*0.08),30px)]"
              }`}
              style={{ letterSpacing: "-0.035em" }}
              aria-busy={greeting === null || undefined}
            >
              {greeting ?? "\u00A0"}
            </h1>
          </div>

          {/* Every skill, by stage, under the greeting, scrolling with the page; from md up in the
              field's 720. It stays while the "/" list is open: that opens over the field. */}
          {guide("mt-6 md:mx-auto md:mt-8 md:max-w-[720px]")}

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
          {/* Phone: room at the page's end for the keyboard (owner 2026-12-10): the page goes on under the
              raised field and the keyboard, so its last row can still scroll up above the field
              (`--kb-inset`, use-keyboard-viewport; none without the keyboard). */}
          <div aria-hidden data-part="keyboard-room" className="shrink-0 md:hidden" style={{ height: "var(--kb-inset, 0px)" }} />
        </div>

        {/* The dock: the field alone, floating. No band behind it (owner 2026-12-09: the band cut the
            carousel off). As the Claude app's (owner 2026-12-10, measured on its screenshots): the
            page stays sharp right up to the field, shows soft through the field's light glass, and
            under the field on a phone fading out to the page's foot, so no card shows sharp there and no
            line shows (`ScrollEdge`). Taps outside the field go through to the page. `data-keyboard-dock`: a tap
            on the field brings the keyboard up without Safari panning the page (use-keyboard-viewport). */}
        <div data-part="dock" data-keyboard-dock="" className={DOCK}>
          <div className="pointer-events-auto relative mx-auto mt-2 w-full max-w-[720px]">
            {field}
            <ScrollEdge side="bottom" foot="8px" className="absolute -inset-x-2 -top-5 -bottom-2 -z-10 md:hidden" />
          </div>
        </div>
      </div>
    </div>
  );
}
