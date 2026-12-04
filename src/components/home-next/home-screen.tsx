"use client";

import * as React from "react";
import { useId, useRef } from "react";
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
import type { ShellIcon } from "@/components/shell/icons";
import { ChevronIcon, DocIcon, LoopIcon, MoreIcon, PenIcon, PulseIcon, ScissorsIcon } from "@/components/thread-next/field-icons";
import { creditsLabel } from "@/components/thread-next/thread-field";
import { Badge } from "@/components/ui/badge";
import { Chip } from "@/components/ui/chip";
import { Avatar } from "@/components/ui/avatar";
import { PlatformBadge, PlatformLogo, type PlatformId } from "@/components/brand/platform-logo";
import { cn } from "@/lib/utils";

/**
 * Home (spec 2026-11-23 §3; drawings `ax-p1.png`, `ax-p2.png`, `ax-d1.png`): what /home shows when
 * no chat is open. Presentational: the composer draws the field and hands it in, and the container
 * (`home-next.tsx`) reads the greeting's name, the chats and the sidebar's state.
 *
 *   phone                            desktop (beside the sidebar)
 *   opener ··········· 30 credits    (no top row: the sidebar has both)
 *   Good morning, Nia.               Good morning, Nia.   (centred, a fifth down)
 *   Money made ······· $0 / $65k ›   Money made, as wide as the field (Earn, step C; 2026-11-26)
 *   Proven videos … (a row of drops) the same row, inside the field's 720 (the remix carousel)
 *   the field                        the field, 720 wide
 *   the four skills, two by two      the four skills in one row (two by two under 760)
 *   More skills                      More skills (the More sheet: Ideas, Explore, Read my account)
 *
 * For an account the editor is open to (`editOpen`; plan 2026-11-24-editor-screens-a, drawing `editor-v2-row-A.png` screen 1)
 * the cards are six, two by two on a phone and three by two from 760: Simulate, Edit, Hooks, Script, Remix and More, which
 * takes the "More skills" line's place and opens the same sheet. Every other account keeps the four and the line.
 *   Recent ············· Library     Recent only while the sidebar is the rail, as wide as the field
 *
 * A recent chat is drawn as Library draws it: its tile, its title, its line
 * ("3 hooks · simulated 2h ago"; a posted chat's line as Library's phone draws it, "Posted 4d ago ·
 * 31K views" with the mark "1.8× your usual" on its own line in its tone's colour) and, with a number,
 * its gauge (a link to the result). Until
 * Library's summary is in (or when it failed), the same row with the plain chat mark and when it was
 * last written to as its line, so nothing moves when the summary lands.
 * Departure from the drawing (spec §6): no Recent in the page on desktop while the sidebar lists the
 * same chats.
 *
 * "Money made" (Earn plan 2026-11-24, step C; rulings 18 and 24): one row between the greeting and the
 * field, a link to Earn. See `HomeMoney`: with nothing passed Home is as it was before the row; while
 * it is loading its space is held (empty, silent), so nothing moves when it lands.
 */

export type HomeSkillId = "test" | "edit" | "hooks" | "script" | "remix";

/** The skills, in the drawn order. "Simulate" is the video test (`test`); Edit only for an account the editor is open to. */
export const HOME_SKILLS: ReadonlyArray<{ id: HomeSkillId; label: string; line: string }> = [
  { id: "test", label: "Simulate", line: "See who keeps watching" },
  { id: "edit", label: "Edit", line: "A raw take to a finished video" },
  { id: "hooks", label: "Hooks", line: "Openings for an idea" },
  { id: "script", label: "Script", line: "A full script, timed" },
  { id: "remix", label: "Remix", line: "Rebuild a proven video" },
];

const ICON_BY_SKILL: Record<HomeSkillId, ShellIcon> = {
  test: PulseIcon,
  edit: ScissorsIcon,
  hooks: PenIcon,
  script: DocIcon,
  remix: LoopIcon,
};

/** How long after a card pick Recent takes no click: the cards go on the pick and Recent slides up
 *  into their place, so the second tap of a double tap would land on a chat (as `SETTLE_MS` in
 *  `thread-next/answer-sheet.tsx`). */
export const PICK_SETTLE_MS = 320;

/** The clock that window is read from. Time is an outside thing: the window's test drives it by hand. */
export const pickClock = { now: (): number => performance.now() };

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
  /** "Money made" (see `HomeMoney`): not passed or null, no row and no space. */
  money?: HomeMoney | null;
  /** The remix carousel (`RemixCarousel`), drawn by the composer: above the field. Not given: nothing. */
  remixes?: React.ReactNode;
  /** The phone's way into the drawer (the creator's picture), first in the top row. Not given: none. */
  opener?: React.ReactNode;
  credits: number | null;                    // null: unlimited or not loaded, no pill
  field: React.ReactNode;                    // the field block
  picked: boolean;                           // a skill is picked: the cards are not shown
  onPickSkill(id: HomeSkillId): void;
  recent: HomeRecentRow[];
  onOpenThread(id: string): void;
  recentOnDesktop: boolean;                  // false while the sidebar lists the same chats
  onMore(): void;                            // "More skills": the More sheet (Ideas, Explore, Read my account)
  editOpen?: boolean;                        // the editor is open to this account: six cards, More the sixth (E3)
  /**
   * "home" (default): Home. "chat": the empty chat "New chat" opens (owner 2026-11-26): no greeting,
   * no Money made, no carousel, no Recent; a heading, the field and the quick actions under it.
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

/** The quick actions under the new chat's field: the skills, one tap each, and More. */
const QUICK_ACTIONS: ReadonlyArray<{ id: HomeSkillId; label: string }> = [
  { id: "test", label: "Simulate a video" },
  { id: "hooks", label: "Write hooks" },
  { id: "script", label: "Write a script" },
  { id: "remix", label: "Remix a proven video" },
  { id: "edit", label: "Edit a video" },
];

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

function HandleLine({ face }: { face: HomeFace }) {
  if (!face.handle) return null;
  return (
    <p data-part="handle" className="mt-1.5 flex items-center gap-1.5 px-1 text-ui text-foreground-secondary md:justify-center">
      {face.platform && <PlatformLogo platform={face.platform} size={14} />}
      <span className="truncate">@{face.handle}</span>
    </p>
  );
}

function SkillCard({ label, line, icon: Icon, onPick, popup = false }: { label: string; line: string; icon: ShellIcon; onPick(): void; popup?: boolean }) {
  // Named for the skill alone, so "tap Hooks" finds it; its line is the description. `popup`: the card opens a sheet (More).
  const uid = useId();
  return (
    <button
      type="button"
      aria-labelledby={`${uid}-name`}
      aria-describedby={`${uid}-line`}
      aria-haspopup={popup ? "dialog" : undefined}
      onClick={onPick}
      // As drawn: the tile radius (20) and padding 12 / 14 / 13, 16 / 18 in the row of four.
      className="flex w-full flex-col items-start rounded-2xl bg-surface px-3.5 pb-[13px] pt-3 text-left shadow-[var(--shadow-rest)] transition-shadow duration-150 hover:shadow-[var(--shadow-lift)] @min-[760px]:px-[18px] @min-[760px]:py-4"
    >
      <span className="flex size-[34px] items-center justify-center rounded-full bg-surface-sunken text-foreground">
        <Icon size={17} aria-hidden />
      </span>
      <span id={`${uid}-name`} className="mt-2 text-title font-[640] text-foreground">
        {label}
      </span>
      <span id={`${uid}-line`} className="text-meta text-foreground-secondary">
        {line}
      </span>
    </button>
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

/**
 * "Money made": one link to Earn, 48 tall, one line (ruling 18). The label at the left; at the right
 * the amount in Home's emphasis over the goal it counts toward ("$0 / $65k", owner 2026-11-26), then
 * a chevron. Drawn as Home's cards (the surface, the card radius, the resting shadow), in ink: nothing
 * coral, nothing green. The label gives way (truncates) before the figures do. With no amount (it
 * could not be read, ruling 24c) the right says the goal alone.
 */
function MoneyRow({ amount, goal }: { amount: string | null; goal: string }) {
  return (
    <Link
      href={EARN.href}
      aria-label={amount === null ? `${MONEY_MADE}. Goal ${goal}` : `${MONEY_MADE}: ${amount} of ${goal}`}
      className="flex h-12 w-full items-center gap-2 rounded-2xl bg-surface px-4 shadow-[var(--shadow-rest)] transition-shadow duration-150 hover:shadow-[var(--shadow-lift)] md:px-5"
    >
      <span className="min-w-0 truncate text-ui text-foreground-secondary">{MONEY_MADE}</span>
      <span data-part="money-figures" className="ml-auto flex shrink-0 items-center gap-1 pl-2">
        <span className="whitespace-nowrap text-ui tabular-nums">
          {amount !== null && <span className="font-[640] text-foreground">{amount}</span>}
          <span className="text-foreground-secondary">{amount !== null ? ` / ${goal}` : `Goal ${goal}`}</span>
        </span>
        <ChevronIcon size={18} aria-hidden className="shrink-0 text-foreground-muted" />
      </span>
    </Link>
  );
}

export function HomeScreen({
  greeting,
  money,
  remixes,
  opener,
  credits,
  field,
  picked,
  onPickSkill,
  recent,
  onOpenThread,
  recentOnDesktop,
  onMore,
  editOpen = false,
  mode = "home",
  face = null,
}: HomeScreenProps): React.JSX.Element {
  const recentId = useId();
  // When a card was last picked (see PICK_SETTLE_MS): a click on Recent inside the window is the
  // second tap of a double tap on the card, not a choice, and is dropped.
  const pickedAt = useRef(Number.NEGATIVE_INFINITY);
  const pickSkill = (id: HomeSkillId) => {
    pickedAt.current = pickClock.now();
    onPickSkill(id);
  };
  const dropEarlyClick = (event: React.MouseEvent) => {
    if (pickClock.now() - pickedAt.current >= PICK_SETTLE_MS) return;
    event.preventDefault();
    event.stopPropagation();
  };
  if (mode === "chat") {
    // An empty chat (owner 2026-11-27): the heading and the quick actions in the middle of the page,
    // the field docked at the bottom as it is inside a thread (the thread's 720 column, 30 above the
    // bottom on the phone, 24 from md up), on the page's own ground so nothing shows through it.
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
              New chat
            </h1>
            <p className="mt-1.5 px-1 text-ui text-foreground-secondary">Ask anything, or start from a quick action.</p>
            {!picked && (
              <ul aria-label="Quick actions" className="mt-6 flex max-w-[560px] flex-wrap justify-center gap-2">
                {QUICK_ACTIONS.filter((action) => action.id !== "edit" || editOpen).map((action) => {
                  const Icon = ICON_BY_SKILL[action.id];
                  return (
                    <li key={action.id}>
                      <Chip onClick={() => pickSkill(action.id)}>
                        <Icon size={15} aria-hidden />
                        {action.label}
                      </Chip>
                    </li>
                  );
                })}
                <li>
                  <Chip aria-haspopup="dialog" onClick={onMore}>
                    <MoreIcon size={15} aria-hidden />
                    More
                  </Chip>
                </li>
              </ul>
            )}
          </div>
          <div data-part="dock" className="sticky bottom-0 z-[1] -mx-4 bg-background px-4 pb-[30px] md:pb-[24px]">
            {field}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div
      data-testid="home-next"
      className="@container flex w-full flex-1 flex-col max-md:-mt-[var(--mobile-nav-band)] md:pt-[clamp(72px,24vh,240px)]"
    >
      <div className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 md:pb-12">
        {/* Phone only: in the band the shell keeps free above the page (10 + 36). */}
        <div className="flex h-[var(--mobile-nav-band)] items-end justify-between px-1 md:hidden">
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

        {face && <FaceBlock face={face} />}
        {/* The global h1 tracking is unlayered and beats a utility: set inline. */}
        <h1
          className="mt-4 px-1 text-3xl font-bold leading-[35px] text-foreground md:mt-0 md:text-center md:text-4xl md:leading-10"
          style={{ letterSpacing: "-0.035em" }}
          aria-busy={greeting === null || undefined}
        >
          {greeting ?? "\u00A0"}
        </h1>
        {face && <HandleLine face={face} />}

        {/* Nothing passed: nothing here (the place stays this child's, so the field is never remounted). */}
        {money && (
          // The same element held and shown: while it is loading, an empty row as tall as the row.
          <div
            data-part="money"
            aria-hidden={money.state === "loading" || undefined}
            className="mx-auto mt-3 w-full max-w-[720px] md:mt-7"
          >
            {money.state === "shown" ? <MoneyRow amount={money.amount} goal={money.goal} /> : <div className="h-12" />}
          </div>
        )}

        {/* The remix carousel, above the field (owner 2026-11-26), in the field's column. */}
        {remixes && <div className={cn("mx-auto mt-4 w-full max-w-[720px]", money ? "md:mt-5" : "md:mt-7")}>{remixes}</div>}

        {/* Under the row (held or shown) or the carousel, the field sits closer to it (16 from md up)
            than to the greeting; with neither it is where it always was (28). */}
        <div className={cn("mx-auto mt-3 w-full max-w-[720px]", money || remixes ? "md:mt-4" : "md:mt-7")}>{field}</div>

        {!picked && (
          <>
            {/* Six for an account the editor is open to (E3): Simulate, Edit, Hooks, Script, Remix, and More as the
                sixth card, three by two from 760; else the four and the "More skills" line, as before (no closed door, E11). */}
            <ul
              aria-label="Skills"
              // In the field's 720 column, as the carousel, Money made and Recent are (it ran the
              // page's full 980 before, 260 wider than the field above it).
              className={cn(
                "mx-auto mt-3 grid w-full max-w-[720px] grid-cols-2 gap-2 @min-[760px]:mt-[18px] @min-[760px]:gap-3",
                editOpen ? "@min-[760px]:grid-cols-3" : "@min-[760px]:grid-cols-4",
              )}
            >
              {HOME_SKILLS.filter((skill) => skill.id !== "edit" || editOpen).map((skill) => (
                <li key={skill.id} className="flex">
                  <SkillCard label={skill.label} line={skill.line} icon={ICON_BY_SKILL[skill.id]} onPick={() => pickSkill(skill.id)} />
                </li>
              ))}
              {editOpen && (
                <li className="flex">
                  <SkillCard label="More" line="Ideas, Explore, your account" icon={MoreIcon} popup onPick={onMore} />
                </li>
              )}
            </ul>
            {!editOpen && (
              // Ideas, Explore and Read my account: on Home otherwise only behind "/", which nobody
              // types on a phone. The thread's More sheet. `py-1` keeps the 44 px halo of
              // `.tap-44` off the cards above (8 px away).
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={onMore}
                className="tap-44 mt-2 self-center py-1 text-ui text-foreground-secondary hover:text-foreground"
              >
                More skills
              </button>
            )}
          </>
        )}

        {recent.length > 0 && (
          // From md up as wide as the field, so a title and its time are not a page apart.
          <section
            aria-labelledby={recentId}
            onClickCapture={dropEarlyClick}
            className={cn("mt-4 md:mx-auto md:mt-[26px] md:w-full md:max-w-[720px]", !recentOnDesktop && "md:hidden")}
          >
            <div className="flex h-9 items-center justify-between px-1 md:h-7">
              <h2 id={recentId} className="text-ui font-[640] text-foreground" style={{ letterSpacing: "normal" }}>
                Recent
              </h2>
              <Link href="/library" className="tap-44 text-meta font-[560] text-foreground-secondary hover:text-foreground">
                Library
              </Link>
            </div>
            <ul className="mt-1 divide-y divide-border rounded-3xl bg-surface px-4 shadow-[var(--shadow-rest)] md:mt-0">
              {recent.map((row) => (
                <RecentRow key={row.id} row={row} onOpen={onOpenThread} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
