"use client";

import * as React from "react";
import { useId, useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";

import { PlatformLogo } from "@/components/brand/platform-logo";
import { CoverFill } from "@/components/primitives/CoverFill";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { ChevronIcon, LoopIcon } from "@/components/thread-next/field-icons";
import { Button } from "@/components/ui/button";

import { SectionHead } from "./section-head";

/**
 * Remix carousel (owner 2026-11-26: "a remix video carousel above the composer on home as it used to
 * be on the old home"). The old Home's shelf (`app/home/v8/drop-shelf.tsx`) in the new look: the same
 * daily drops (proven videos, each with its hook adapted to the creator's niche), as one row that
 * scrolls sideways above the field.
 *
 * Presentational: the composer owns the warm (`useLazyWarm` over `/api/surfaces/drops`) and the
 * Remix handoff (it seeds a chat from the cached card, no model call, and opens it).
 *
 *   Proven videos to remix   ‹ › Discover ›  the steps: md up, only when the row overflows
 *   [still · ▶ 1.2M] [still] [still] …       a 4:5 still, its views on it
 *    the hook, two lines                     ┐ one button: the video's preview (`RemixPreview`)
 *    4.2× usual · @creator                   ┘
 *   [ ⟲ Remix ]                              the whole card's width, on every card
 *
 * 152 wide at every width (owner 2026-12-05: at 128 on a phone the hook read as a fragment and the
 * foot line cut "100×+ usual"); on a 390 phone two cards and the edge of a third. Every card has the
 * same rows whatever it carries (a row cached with no multiplier keeps its meta line, the creator), so
 * the feet line up and every Remix sits in the same place.
 *
 * A tap on the card opens its preview in the app (a bottom sheet on a phone, a dialog from md up): the
 * still at full height, the hook whole, its numbers and its creator, Remix, and the original on TikTok
 * as a link. It used to open TikTok in a new tab from the still, the card's largest part: the one tap
 * most people make left the app.
 *
 * While the drops warm: four ghost cards in the same place, so nothing moves when they land. Warmed
 * and empty (or failed): nothing, and no space.
 */

/** One drop as the carousel draws it: what `LiveDropCard` carries that a card shows. */
export interface RemixDrop {
  contentId: string;
  hook: string;
  coverUrl: string;
  /** The original post; null: the still is not a link. */
  videoUrl: string | null;
  /** Its views in words ("1.2M"). */
  views: string;
  /** The source's outlier factor against its own usual views; absent on rows cached before it existed. */
  multiplier?: number;
  /** The creator who posted it, without the "@"; absent on rows cached before it existed. */
  handle?: string;
}

/** Generic over the drop, so the caller gets its own card back from Remix (the composer's
 *  `LiveDropCard`) with no lookup. */
export interface RemixCarouselProps<T extends RemixDrop> {
  drops: T[];
  status: "warming" | "ready";
  onRemix(drop: T): void;
  /** The drop whose Remix is in flight: only its button waits. */
  remixingId?: string | null;
}

/** Discover's `EXTREME_FROM` (`lib/discover-next/pull.ts`), held here so this client part does not import
 *  that module's server reads; a test holds the two equal. */
export const CAROUSEL_EXTREME_FROM = 100;

/** "3.4×" under 10, "17×" from 10 up, as the old shelf says it; from 100 Discover's "100×+": past it a small
 *  account makes the number shaky (a curated row reads 10889.5×, owner 2026-12-04). */
export function multiplierWord(m: number): string {
  if (m >= CAROUSEL_EXTREME_FROM) return "100×+";
  return m >= 10 ? `${Math.round(m)}×` : `${m.toFixed(1)}×`;
}

const CARD = "flex w-[152px] shrink-0 snap-start flex-col";
const STILL = "relative block aspect-[4/5] w-full overflow-hidden rounded-2xl bg-surface-sunken";
const REMIX = "mt-2.5 h-8 w-full rounded-lg";

/** Which ways the row can still scroll. Measured off the list, again on scroll and on resize. */
function useScrollEnds(list: React.RefObject<HTMLUListElement | null>, count: number) {
  const [ends, setEnds] = React.useState({ back: false, on: false });
  React.useEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const back = el.scrollLeft > 1;
      const on = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEnds((was) => (was.back === back && was.on === on ? was : { back, on }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [list, count]);
  return ends;
}

const STEP = "inline-flex h-7 w-7 items-center justify-center rounded-md text-foreground-secondary transition-colors duration-150 hover:bg-hover hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

export function RemixCarousel<T extends RemixDrop>({ drops, status, onRemix, remixingId = null }: RemixCarouselProps<T>): React.JSX.Element | null {
  const labelId = useId();
  const listRef = React.useRef<HTMLUListElement>(null);
  const warming = status === "warming";
  const ends = useScrollEnds(listRef, warming ? 0 : drops.length);
  // The previewed drop stays drawn while its sheet closes (`open` goes first), so it fades out whole.
  const [preview, setPreview] = useState<{ drop: T; from: HTMLElement | null } | null>(null);
  const [open, setOpen] = useState(false);
  if (status === "ready" && drops.length === 0) return null;

  // A mouse has no sideways wheel: from md up, two steps page the row (a phone swipes it).
  const step = (dir: 1 | -1) => {
    const el = listRef.current;
    if (!el) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: still ? "auto" : "smooth" });
  };
  const paged = !warming && (ends.back || ends.on);

  return (
    <section data-part="remix-carousel" aria-labelledby={labelId} aria-busy={warming || undefined}>
      {/* Headed as Recent is (the same title, the same way to the rest), so Home reads as one list of
          parts. Discover is where the whole collection lives. */}
      <SectionHead id={labelId} title="Proven videos to remix" link={{ href: "/feed", label: "Discover" }}>
        {paged && (
          <div data-part="remix-steps" className="flex shrink-0 gap-0.5 max-md:hidden">
            <button type="button" aria-label="Earlier videos" disabled={!ends.back} onClick={() => step(-1)} className={STEP}>
              <ChevronIcon size={16} aria-hidden className="-scale-x-100" />
            </button>
            <button type="button" aria-label="More videos" disabled={!ends.on} onClick={() => step(1)} className={STEP}>
              <ChevronIcon size={16} aria-hidden />
            </button>
          </div>
        )}
      </SectionHead>
      {/* Edge to edge on a phone (the page's 16 taken back), so a card cut at the edge says "more
          this way"; inside the 720 column from md up. The 4 above and below keep the focus ring. */}
      <ul ref={listRef} className="-mx-4 mt-1 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 py-1 [scrollbar-width:none] md:mx-0 md:scroll-px-0 md:px-0">
        {warming
          ? Array.from({ length: 4 }, (_, i) => (
              // The card's rows at their heights (still, two hook lines, the meta line, Remix), so
              // nothing moves when the drops land.
              <li key={i} data-part="remix-ghost" aria-hidden className={CARD}>
                <span className={`${STILL} motion-safe:animate-pulse`} />
                <span className="mt-2.5 h-[18px] py-[2px] pl-0.5">
                  <span className="block h-full w-11/12 rounded-sm bg-surface-sunken" />
                </span>
                <span className="h-[18px] py-[2px] pl-0.5">
                  <span className="block h-full w-3/5 rounded-sm bg-surface-sunken" />
                </span>
                <span className="mt-1 h-[18px] py-[3px] pl-0.5">
                  <span className="block h-full w-1/2 rounded-sm bg-surface-sunken" />
                </span>
                <span className={`${REMIX} block bg-surface-sunken`} />
              </li>
            ))
          : drops.map((drop) => (
              <li key={drop.contentId} className={CARD}>
                <DropCard
                  drop={drop}
                  onPreview={(from) => {
                    setPreview({ drop, from });
                    setOpen(true);
                  }}
                  onRemix={onRemix}
                  remixing={remixingId === drop.contentId}
                />
              </li>
            ))}
      </ul>
      {preview && (
        <RemixPreview
          drop={preview.drop}
          open={open}
          onOpenChange={setOpen}
          returnFocus={preview.from}
          remixing={remixingId === preview.drop.contentId}
          onRemix={(drop) => {
            setOpen(false);
            onRemix(drop);
          }}
        />
      )}
    </section>
  );
}

/** "4.2× usual · @creator": the receipt (only when it was measured against the creator's usual views)
 *  and who posted it. Neither: an empty line of the same height, so the cards' feet still line up. */
function MetaLine({ drop }: { drop: RemixDrop }) {
  const { multiplier, handle } = drop;
  return (
    <span className="mt-1 block h-[18px] truncate px-0.5 text-label leading-[18px] tabular-nums text-foreground-secondary">
      {multiplier !== undefined && (
        <span data-part="remix-multiplier">
          <span className="font-[640] text-foreground">{multiplierWord(multiplier)}</span> usual
        </span>
      )}
      {multiplier !== undefined && handle && <span aria-hidden> · </span>}
      {handle && <span data-part="remix-handle">@{handle}</span>}
      {multiplier === undefined && !handle && "\u00A0"}
    </span>
  );
}

/** A hairline inside the still's edge, so a dark frame does not melt into the dark ground (nor a light
 *  one into the light). */
const HAIRLINE = "pointer-events-none absolute inset-0 shadow-[inset_0_0_0_1px_var(--color-border)]";

function DropCard<T extends RemixDrop>({
  drop,
  onPreview,
  onRemix,
  remixing,
}: {
  drop: T;
  onPreview(from: HTMLElement): void;
  onRemix(drop: T): void;
  remixing: boolean;
}) {
  const uid = useId();
  // What the meta line and the still say, as one sentence for a screen reader.
  const about = [
    `${drop.views} views`,
    drop.multiplier !== undefined && `${multiplierWord(drop.multiplier)} their usual views`,
    drop.handle && `by @${drop.handle}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <>
      {/* The still, the hook and the meta line are one button: the video's preview. A press sinks it a
          little (on a phone there is no hover to say "this is a control"). Positioned, so its sr-only
          description is placed inside it: otherwise its containing block is <main>, past the row's
          clip, and a card off to the right made the whole page scroll sideways (836 wide on a 390
          phone, measured 2026-12-05). */}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={drop.hook}
        aria-describedby={`${uid}-about`}
        onClick={(event) => onPreview(event.currentTarget)}
        className="group relative flex w-full flex-col rounded-2xl text-left transition-transform duration-150 motion-safe:active:scale-[0.98]"
      >
        <span className={`${STILL} transition-shadow duration-150 group-hover:shadow-[var(--shadow-lift)]`}>
          <CoverFill coverUrl={drop.coverUrl} playSize={16} thumb />
          {/* A low fade at the foot of the still, so a caption burned into the video never collides
              with the figure (seen live 2026-12-04: "showcasing dex ai" across "▶ 4K"). */}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-scrim to-transparent" />
          <span aria-hidden className={`${HAIRLINE} rounded-2xl`} />
          {/* Its real reach, on the scrim, as the field's video tile shows it. */}
          <span className="absolute bottom-2 left-2 rounded-md bg-scrim px-1.5 py-0.5 text-label font-[560] leading-4 tabular-nums text-action-foreground dark:text-foreground">
            <span aria-hidden>▶ </span>
            {drop.views}
          </span>
        </span>
        {/* Two lines, always exactly as tall as two (2 × 18), so the cards' feet line up and no third
            line shows through. */}
        <span className="mt-2.5 line-clamp-2 h-9 px-0.5 text-meta font-[560] text-foreground">{drop.hook}</span>
        <MetaLine drop={drop} />
        <span id={`${uid}-about`} className="sr-only">
          {about}
        </span>
      </button>
      <button
        type="button"
        aria-label={`Remix: ${drop.hook}`}
        aria-busy={remixing || undefined}
        disabled={remixing}
        onClick={() => onRemix(drop)}
        className={`${REMIX} tap-44 inline-flex items-center justify-center gap-1.5 bg-surface-sunken text-label font-[560] text-foreground transition-colors duration-150 hover:bg-active disabled:opacity-60`}
      >
        <LoopIcon size={14} aria-hidden />
        {remixing ? "Opening…" : "Remix"}
      </button>
    </>
  );
}

/**
 * A video's preview (owner 2026-12-05): the look's own sheet (`AnswerSheet`: a bottom sheet on a phone,
 * a dialog from md up), named by the hook in quotes, the creator's words. The still at the height of a
 * phone screen beside its numbers and its creator, the original on TikTok as a link (a new tab, said),
 * then Remix: the same handoff as the card's (it arms the field with the link; nothing runs until the
 * creator sends, and the line under it says so).
 */
function RemixPreview<T extends RemixDrop>({
  drop,
  open,
  onOpenChange,
  returnFocus,
  remixing,
  onRemix,
}: {
  drop: T;
  open: boolean;
  onOpenChange(open: boolean): void;
  returnFocus: HTMLElement | null;
  remixing: boolean;
  onRemix(drop: T): void;
}) {
  return (
    <AnswerSheet open={open} onOpenChange={onOpenChange} title={`\u201C${drop.hook}\u201D`} returnFocus={returnFocus}>
      <div data-part="remix-preview" className="mt-4 flex gap-4">
        <span className="relative block aspect-[9/16] w-[124px] shrink-0 overflow-hidden rounded-xl bg-surface-sunken">
          <CoverFill coverUrl={drop.coverUrl} playSize={20} />
          <span aria-hidden className={`${HAIRLINE} rounded-xl`} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col py-0.5">
          <dl className="flex flex-col gap-3">
            <div className="flex flex-col">
              <dt className="order-2 text-label text-foreground-secondary">views</dt>
              <dd className="text-ui font-[640] tabular-nums text-foreground">{drop.views}</dd>
            </div>
            {drop.multiplier !== undefined && (
              <div className="flex flex-col">
                <dt className="order-2 text-label text-foreground-secondary">their usual views</dt>
                <dd className="text-ui font-[640] tabular-nums text-foreground">{multiplierWord(drop.multiplier)}</dd>
              </div>
            )}
            {drop.handle && (
              <div className="flex flex-col">
                <dt className="order-2 text-label text-foreground-secondary">creator</dt>
                <dd className="flex min-w-0 items-center gap-1.5 text-ui font-[560] text-foreground">
                  <PlatformLogo platform="tiktok" size={14} />
                  <span className="truncate">@{drop.handle}</span>
                </dd>
              </div>
            )}
          </dl>
          {drop.videoUrl && (
            <a
              href={drop.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tap-44 mt-auto inline-flex items-center gap-1 self-start pt-3 text-meta font-[560] text-foreground-secondary transition-colors duration-150 hover:text-foreground"
            >
              Open on TikTok
              <ArrowUpRight size={13} weight="bold" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </div>
      </div>
      <Button
        type="button"
        variant="primary"
        size="lg"
        aria-busy={remixing || undefined}
        disabled={remixing}
        onClick={() => onRemix(drop)}
        className="mt-6 w-full gap-2"
      >
        <LoopIcon size={18} aria-hidden />
        {remixing ? "Opening…" : "Remix this video"}
      </Button>
      <p className="mt-2.5 text-center text-label text-foreground-secondary">Its structure, your subject. Nothing runs until you send.</p>
    </AnswerSheet>
  );
}
