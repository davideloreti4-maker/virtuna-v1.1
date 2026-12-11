"use client";

import * as React from "react";
import { useId } from "react";
import { PushPin } from "@phosphor-icons/react";

import type { ShellIcon } from "@/components/shell/icons";
import { SmallGauge } from "@/components/thread-next/answer-gauge";
import { VideoIcon } from "@/components/thread-next/answer-icons";
import { BulbIcon, DocIcon, LoopIcon, PenIcon, ScissorsIcon } from "@/components/thread-next/field-icons";
import { StoredStill, VideoThumb } from "@/components/thread-next/video-answer";
import type { PieceKind } from "@/lib/library/chat-summary";
import type { PostedUsual } from "@/lib/posted/posted";
import { LIST_LINE, LIST_MARK, LIST_NAME, LIST_ROW } from "@/components/shell/phone-list";
import { cn } from "@/lib/utils";

import { ChatIcon } from "./library-icons";

export { fallbackTitle, rowLine } from "./row-line";

/**
 * One chat in Library (spec 2026-11-23 §3.1, §3.2; reference v11 Library A, `lbRow`, and the
 * desktop table, `Dk.lib`):
 *
 *   phone   [mark] Title, one line, cut              (46 gauge)  …
 *                  3 hooks · tested 2h ago
 *           (Claude's Recents list, `shell/phone-list`: no card, no lines, rows 71, the 24 mark beside the
 *           title, a video's picture in it too)
 *   desk    [tile] | Title / its line | gauge  would stop to watch | After posting   (`TABLE_GRID`)
 *
 * - ONE button, named by the title and described by the line (and "Pinned," first for a pinned
 *   chat), opens the chat. Its `::after` covers the whole row, so a tap anywhere but the gauge and
 *   the More control opens it (the thread's pack rows do the same).
 * - The tile, 42 × 56 (44 × 58 in the table): a video's picture (its stored frame, else the stored
 *   video's own first frame, through the thread's `VideoThumb`), else the mark of what the chat
 *   holds. Most chats have no picture, so the marks are the list's rhythm: one size, one ink.
 * - The gauge, only for a chat with a number: the piece simulated last, ink. With its result page it
 *   is a link named by its number first, as every result link is ("66% would stop to watch: open the
 *   result for <title>", `resultLinkName`); without one, a picture of the number, and a tap on it opens
 *   the row.
 * - The stage word ("Draft", "Tested", "Posted") is not drawn: the line says it, on the phone and the
 *   table alike (the table's Stage column went 2026-12-05). The chips filter by it.
 * - After posting (plan 2026-11-24-after-posting, ruling 30): a posted chat's line by width. On a phone
 *   "Posted 4d ago · 31K views", the numbers one unbroken piece, and the mark "1.8× your usual" on its
 *   own line under it, in its tone's colour (green above, coral below, the line's own ink around), with
 *   no separator before it (`PostedPhoneLine`, Home's too). From 768 the column "After posting" has the
 *   numbers and the mark, so the line is what the row said before with "posted" for "tested"
 *   ("3 hooks · posted 4d ago"). Each fact is heard once: the line on a phone, the line and the column
 *   on a desk. Nothing else in the row changes colour, and the gauge stays what Attila said.
 * - `menu`: the row's More control (`RowMenu`, handed in by the container); never inside the button,
 *   and above its `::after`, so a tap on it never opens the row.
 */

/** The mark under a posted row's phone line: "1.8× your usual", in its tone (after posting). */
export interface RowMark {
  text: string;
  tone: PostedUsual["tone"];
}

/** A posted chat's line as a phone draws it, in parts (ruling 30): "Posted 4d ago" · "31K views" (the
 *  numbers, one unbroken piece) or the state's words, and the mark on its own line. */
export interface PhoneLine {
  lead: string;
  rest: string;
  /** `rest` is the numbers: never broken across lines. */
  numbers: boolean;
  /** "1.8× your usual" in its tone; null until the numbers are final with a usual. */
  mark: RowMark | null;
}

/** A posted chat's part of its row (plan 2026-11-24-after-posting). */
export interface RowPosted {
  /** The phone's line (Home's at every width). From 768 the row's `line` says what is inside and when
   *  it was posted, and the column has the numbers. */
  phone: PhoneLine;
  /** The desktop column "After posting": "31K views" over "1.8× your usual" (`tone`: the usual's, only
   *  when the under line is the usual), "so far", or nothing; "Reading"; "Not read". */
  cell: { top: string; under: string | null; tone: PostedUsual["tone"] | null };
}

export interface ChatRowData {
  id: string;
  title: string;
  pinned: boolean;
  /** "3 hooks · tested 2h ago" (`rowLine`); a posted chat's "3 hooks · posted 4d ago", the table's
   *  line from 768 (the phone's is `posted.phone`). */
  line: string;
  lead: PieceKind;
  stageWord: "Draft" | "Tested" | "Posted" | null;
  /** A stored frame of the chat's video. */
  frame: string | null;
  /** The stored path of the chat's own video: its first frame, when there is no `frame`. */
  still: string | null;
  /** describes: "66% would stop to watch" | "38% watch to the end". What Attila said, posted or not.
   *  measure: the same without the number ("would stop to watch"), shown beside the gauge in the roomy
   *  table; absent, nothing is shown there. */
  gauge: { number: number; describes: string; measure?: string; href: string | null } | null;
  /** After posting; null or absent for a chat with no posted piece. */
  posted?: RowPosted | null;
}

/**
 * The table's columns from 768: tile, title and line, the gauge, After posting (and More, when given).
 * Picked by the width of Library's card (its `@container`), not the window's: with the sidebar open at
 * 768 the card is 440 inside, at 1440 it is 932. Under 720 inside, tight columns (the gauge alone, the
 * head's labels just fit) and the 12 gap of the row's own button; from 720, roomier ones, where the gauge
 * says what it measures beside it ("would stop to watch").
 *
 * No Stage column (2026-12-05, the open point of spec 2026-11-23 §11): the row's line already says it
 * ("tested 1d ago", "posted 4d ago"; a draft is the row with things made and no gauge), as the phone has
 * always said it, and a "Tested" word beside a "Tested" head read twice. Its room went to the gauge's
 * words, so the title keeps the width it had: 446 at 1440.
 */
const TABLE_TIGHT = "md:@max-[720px]:gap-x-3";
const TABLE_ROOMY = "md:@min-[720px]:gap-x-3.5";
export const TABLE_GRID = cn(
  "md:@max-[720px]:grid-cols-[44px_minmax(0,1fr)_60px_92px]",
  "md:@min-[720px]:grid-cols-[56px_minmax(0,1fr)_200px_128px]",
  TABLE_TIGHT,
  TABLE_ROOMY,
);
export const TABLE_GRID_MENU = cn(
  "md:@max-[720px]:grid-cols-[44px_minmax(0,1fr)_60px_92px_38px]",
  "md:@min-[720px]:grid-cols-[56px_minmax(0,1fr)_200px_128px_44px]",
  TABLE_TIGHT,
  TABLE_ROOMY,
);
/** The same without "After posting": while no chat listed has a posted piece, its head would stand
 *  over an empty column (2026-12-04: no one had posted one yet), and the title takes its room. */
const TABLE_GRID_NO_AFTER = cn(
  "md:@max-[720px]:grid-cols-[44px_minmax(0,1fr)_60px]",
  "md:@min-[720px]:grid-cols-[56px_minmax(0,1fr)_200px]",
  TABLE_TIGHT,
  TABLE_ROOMY,
);
const TABLE_GRID_MENU_NO_AFTER = cn(
  "md:@max-[720px]:grid-cols-[44px_minmax(0,1fr)_60px_38px]",
  "md:@min-[720px]:grid-cols-[56px_minmax(0,1fr)_200px_44px]",
  TABLE_TIGHT,
  TABLE_ROOMY,
);

/** The table's grid: with More or not, with "After posting" or not. */
export function tableGridOf({ menu, after }: { menu: boolean; after: boolean }): string {
  if (after) return menu ? TABLE_GRID_MENU : TABLE_GRID;
  return menu ? TABLE_GRID_MENU_NO_AFTER : TABLE_GRID_NO_AFTER;
}

/**
 * A list row's tint, Library's chat and saved rows alike: on a desk's hover, and while the row's menu is
 * open, a rounded `bg-hover` behind the row, 8 wider than it either side (Audience's group rows' tint). Drawn
 * by the `<li>`'s ::before, under the row's own parts (`isolate`), so the row's grid and its hit area
 * (the button's ::after) are untouched.
 */
export const ROW_TINT =
  "isolate before:pointer-events-none before:absolute before:inset-y-0 before:-inset-x-2 before:-z-10 before:rounded-xl before:bg-hover before:opacity-0 before:transition-opacity before:duration-150 [@media(hover:hover)]:hover:before:opacity-100 has-[[aria-expanded=true]]:before:opacity-100";

/** The tile's box: 42 × 56, the drawing's hairline. */
const TILE = "h-14 w-[42px] shrink-0 rounded-lg bg-surface-sunken shadow-[0_0_0_1px_var(--color-border)]";
/** In Library's table from 768: 44 × 58. */
/** In Library's table from 768: 44 × 58. On a phone Library's list is Claude's (`phone-list`): the
 *  24 mark, a video's picture in it too. */
const TILE_TABLE = cn("md:h-[58px] md:w-11", LIST_MARK);

const MARK: Record<PieceKind, ShellIcon> = {
  video: VideoIcon,
  script: DocIcon,
  remix: LoopIcon,
  hooks: PenIcon,
  ideas: BulbIcon,
  text: DocIcon,
  chat: ChatIcon,
  edit: ScissorsIcon,
};

/**
 * The mark of a kind in its tile: Home's skill glyphs (Hooks, Script, Remix), the bulb, the video, a
 * bubble. `table` (the default): it grows to the table's 44 × 58 from 768; without, 42 × 56 at every
 * width (Home's Recent).
 */
export function MarkTile({ kind, table = true }: { kind: PieceKind; table?: boolean }) {
  const Icon = MARK[kind];
  return (
    <span
      aria-hidden
      data-part="mark"
      data-kind={kind}
      className={cn("flex items-center justify-center text-foreground-secondary", TILE, table && TILE_TABLE)}
    >
      <Icon size={18} />
    </span>
  );
}

/** What a chat's tile draws: the kind it is marked with, and a video's picture. */
export type ChatTileData = Pick<ChatRowData, "lead" | "frame" | "still">;

/**
 * A chat's tile, Library's rows and Home's Recent alike: a video's picture (its stored frame, else
 * the stored video's own first frame), else the mark of what the chat holds. `table` as `MarkTile`.
 */
export function ChatTile({ lead, frame, still, table = true }: ChatTileData & { table?: boolean }) {
  if (lead !== "video") return <MarkTile kind={lead} table={table} />;
  return (
    <VideoThumb
      src={frame}
      still={still ? <StoredStill path={still} /> : undefined}
      // The thread's tile, at the row's size; its video mark drawn as the other marks are.
      className={cn(
        TILE,
        table && TILE_TABLE,
        "aspect-auto [&_[data-part=video-mark]]:size-[18px] [&_[data-part=video-mark]]:text-foreground-secondary",
        table && "max-md:[&_[data-part=video-mark]]:size-4",
      )}
    />
  );
}

/**
 * A chat's gauge, Library's rows and Home's Recent alike: the number of the piece simulated last,
 * ink. With its result page a link named by the number first ("38% watch to the end: open the result
 * for <title>"); without one, a picture of the number. `size`: 46 in Library, 40 on Home.
 */
export function ChatGauge({ gauge, title, size }: { gauge: NonNullable<ChatRowData["gauge"]>; title: string; size?: number }) {
  return <SmallGauge state={{ kind: "done", value: gauge.number }} size={size} label={title} href={gauge.href} words={gauge.describes} />;
}

/** The usual's colour: green and coral say only "against your usual"; around it, no colour of its own. */
const TONE: Record<RowMark["tone"], string | undefined> = {
  above: "text-above",
  below: "text-below-text",
  around: undefined,
};

/** The quiet line ("3 hooks · tested 2h ago"): on a phone in pieces that wrap only between them
 *  (`QuietLine`), so the "when" at its end is never the part cut off; from 768 (the table) one line,
 *  cut. Measured 2026-12-05 at 360: one cut line made a row with a gauge read "2 scripts · tested
 *  1d …" (its wrap was set for `max-[360px]`, which is `width < 360`: 360 was left out). */
const LINE = cn("mt-px block overflow-hidden text-meta text-foreground-secondary tabular-nums md:truncate", LIST_LINE);
/** A posted chat's line: its phone form wraps (two or three lines, as drawn); from 768 one line, cut. */
const POSTED_LINE = cn("mt-px block text-meta text-foreground-secondary tabular-nums md:truncate", LIST_LINE);
/** Home's posted line: the phone form at every width. */
export const POSTED_LINE_HOME = "mt-px block text-meta text-foreground-secondary tabular-nums";

/** The sidebar's pin (filled), ahead of a line: a title cut at two lines cannot take it along. */
function LinePin() {
  return <PushPin data-part="pin" size={12} weight="fill" aria-hidden className="mr-1.5 inline-block align-baseline text-foreground-secondary" />;
}

/**
 * One unbroken piece of a phone's posted line, led by its own "·" in a 14 wide box. The pieces stand 14
 * to the left inside a box that cuts off what is outside it, so a piece that starts a line (the first, or
 * one that wrapped) has its "·" cut off: no "·" is ever left at the end of a line or at its start.
 * `said`: a reader hears " · " before it.
 */
function Piece({ said = false, children }: { said?: boolean; children: React.ReactNode }) {
  return (
    <span data-part="piece" className="whitespace-nowrap">
      <span aria-hidden className="inline-block w-3.5 text-center">
        ·
      </span>
      {said && <span className="sr-only"> · </span>}
      {children}
    </span>
  );
}

/**
 * The quiet line, one form at every width. On a phone (under 768) its pieces ("3 hooks", "tested
 * 1d ago") are each unbroken and the line breaks only between them (`<wbr>`); each later piece leads
 * with its " · " in a 14 wide box, and the pieces stand 14 to the left inside a box that cuts off what
 * is outside it, so a piece that starts a line has its "·" cut off: none is left at a line's end or
 * start (the posted line's `Piece`, without a second copy of the words). From 768 it is the plain line,
 * cut. Its text is the line as written, so a reader hears "3 hooks · tested 1d ago".
 */
function QuietLine({ line, pinned }: { line: string; pinned: boolean }) {
  const [first, ...rest] = line.split(" · ");
  return (
    <span className="-ml-3.5 block md:ml-0 md:inline">
      <span data-part="piece" className="whitespace-nowrap">
        <span aria-hidden className="inline-block w-3.5 md:hidden" />
        {pinned && <LinePin />}
        {first}
      </span>
      {rest.map((part, i) => (
        <React.Fragment key={i}>
          <wbr />
          <span data-part="piece" className="whitespace-nowrap">
            <span className="inline-block w-3.5 whitespace-pre text-center md:inline md:w-auto">{" · "}</span>
            {part}
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

/**
 * A posted chat's line as a phone draws it (Library under 768; Home's Recent at every width), ruling 30:
 * "Posted 4d ago · 31K views" with the numbers one unbroken piece, then the mark "1.8× your usual" on its
 * own line, in its tone's colour, with no separator before it. Reading and not read are plain words
 * ("Posted · reading the post"), wrapping as words. A reader hears "Posted 4d ago · 31K views 1.8× your
 * usual".
 */
export function PostedPhoneLine({ line, pinned = false, className }: { line: PhoneLine; pinned?: boolean; className?: string }) {
  return (
    <span data-part="phone-line" className={cn("block", className)}>
      {line.numbers ? (
        <span className="block overflow-hidden">
          <span className="-ml-3.5 block">
            <Piece>
              {pinned && <LinePin />}
              {line.lead}
            </Piece>
            {/* Where the line may break: between the two pieces, nowhere inside them. */}
            <span aria-hidden>{"\u200b"}</span>
            <Piece said>{line.rest}</Piece>
          </span>
        </span>
      ) : (
        <span className="block">
          {pinned && <LinePin />}
          {line.lead} · {line.rest}
        </span>
      )}
      {line.mark && (
        <>
          {/* A reader's space before the mark; nothing drawn. */}{" "}
          <span data-part="usual" className={cn("block whitespace-nowrap", TONE[line.mark.tone])}>
            {line.mark.text}
          </span>
        </>
      )}
    </span>
  );
}

/** The table's column "After posting": the views, and under them the usual (in its tone), "so far" or
 *  nothing. Empty for a chat with no posted piece, so More keeps its column. A reader hears the numbers
 *  here, once: from 768 the row's line no longer says them. */
function AfterCell({ posted }: { posted: RowPosted | null | undefined }) {
  return (
    <span data-part="after" className="pointer-events-none hidden min-w-0 md:block">
      {posted && (
        <>
          <span className="block text-ui text-foreground tabular-nums">{posted.cell.top}</span>
          {posted.cell.under && (
            <span className={cn("block text-meta text-foreground-secondary tabular-nums", posted.cell.tone && TONE[posted.cell.tone])}>
              {posted.cell.under}
            </span>
          )}
        </>
      )}
    </span>
  );
}

export function ChatRow({
  chat,
  onOpen,
  menu,
  after = true,
}: {
  chat: ChatRowData;
  onOpen(id: string): void;
  menu?: React.ReactNode;
  /** The table's column "After posting" (`tableGridOf`); off while no chat listed has a posted piece. */
  after?: boolean;
}) {
  const uid = useId();
  const described = chat.pinned ? `${uid}-pin ${uid}-line` : `${uid}-line`;
  const { posted } = chat;
  return (
    // `group/row`: the More control (RowMenu) shows on a desk while the row is hovered or focused.
    <li className={cn("group/row relative flex items-center gap-3 md:grid", ROW_TINT, tableGridOf({ menu: Boolean(menu), after }))}>
      <button
        type="button"
        aria-labelledby={`${uid}-title`}
        aria-describedby={described}
        onClick={() => onOpen(chat.id)}
        className={cn(
          "flex min-h-[72px] min-w-0 flex-1 items-center gap-3 rounded-xl py-2 text-left after:absolute after:inset-0 md:col-span-2 md:grid md:min-h-[76px] md:grid-cols-subgrid md:py-[9px]",
          LIST_ROW,
        )}
      >
        <ChatTile lead={chat.lead} frame={chat.frame} still={chat.still} />
        <span className="min-w-0 flex-1">
          <span id={`${uid}-title`} className={cn("line-clamp-2 text-ui font-[600] tracking-[-0.012em] text-foreground max-md:line-clamp-1", LIST_NAME)}>
            {chat.title}
          </span>
          {chat.pinned && (
            <span id={`${uid}-pin`} className="sr-only">
              Pinned,
            </span>
          )}
          {posted ? (
            // Ruling 30: the phone's form under 768, the table's from 768 (the column has the numbers).
            <span id={`${uid}-line`} className={POSTED_LINE}>
              <PostedPhoneLine line={posted.phone} pinned={chat.pinned} className="md:hidden" />
              <span data-part="desk-line" className="max-md:hidden">
                {chat.pinned && <LinePin />}
                {chat.line}
              </span>
            </span>
          ) : (
            <span id={`${uid}-line`} className={LINE}>
              <QuietLine line={chat.line} pinned={Boolean(chat.pinned)} />
            </span>
          )}
        </span>
      </button>
      {/* Above the row's ::after; every tap but the gauge link's goes through to the row. In the roomy
          table the gauge's words stand beside it; a reader hears them once, as the gauge's description. */}
      <span data-part="gauge" className={cn("pointer-events-none relative z-[1] flex shrink-0 items-center gap-2.5", !chat.gauge && "max-md:hidden")}>
        {chat.gauge && <ChatGauge gauge={chat.gauge} title={chat.title} />}
        {chat.gauge?.measure && (
          <span aria-hidden data-part="measure" className="hidden min-w-0 text-meta text-foreground-secondary md:@min-[720px]:block">
            {chat.gauge.measure}
          </span>
        )}
      </span>
      {after && <AfterCell posted={chat.posted} />}
      {/* On the phone its dots centred 38 in from the screen's right edge, where Claude's list ends a row
          (`phone-list`). */}
      {menu && <span className="relative z-[1] flex shrink-0 max-md:mr-2.5">{menu}</span>}
    </li>
  );
}
