"use client";

import * as React from "react";
import { useId, useState } from "react";
import { ArrowUpRight } from "@phosphor-icons/react";

import { PlatformLogo, platformIdOf } from "@/components/brand/platform-logo";
import { CARD_BOX, CoverImage, VideoCardFace, VideoCardOutline, cardDescribedBy } from "@/components/discover-next/video-card";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { ChevronIcon, LoopIcon } from "@/components/thread-next/field-icons";
import { Button } from "@/components/ui/button";
import { badgeOf, cardName, handleOf, lineOf, shownViews } from "@/lib/discover-next/card";
import type { CardVideo } from "@/lib/discover-next/hub-data";
import { basisOf, viewsLabel } from "@/lib/multiple-words";
import { platformLabel } from "@/lib/platforms";

import { SectionHead } from "./section-head";

/**
 * Remix carousel (owner 2026-11-26: "a remix video carousel above the composer on home as it used to
 * be on the old home"): the day's proven videos from the collection, as one row that scrolls sideways.
 *
 * Presentational: the composer reads the picks (`/api/surfaces/outlier-picks`) and owns the Remix
 * handoff (it arms the Remix skill with the video's link; nothing runs until the creator sends).
 *
 *   Proven videos to remix   ‹ › Discover ›  the steps: md up, only when the row overflows
 *   ┌▲ 100×+───┐ ┌▲ 27×────┐ ┌──             Discover's own card (owner 2026-12-05): the cover, 2 by 3,
 *   │          │ │         │ │                the score at its top left, the spoken line and
 *   │ the line │ │         │ │                "@handle · views" at its foot; a tap opens the preview
 *   │ @h · 229K│ │         │ │
 *   └──────────┘ └─────────┘ └──
 *   [ ⟲ Remix ]  [ ⟲ Remix ]                  the card's width, on every card
 *
 * The card is Discover's (`VideoCardFace`), drawn from Discover's own read of the same row, so the two
 * never differ: the score is Discover's badge ("▲ 27×", "100×+" past 100), shown for a multiple
 * against the creator's average or their followers, never the niche's (owner 2026-12-04). It replaced
 * the carousel's own card, which said only "N× usual" and so showed no score on a follower-measured
 * video: 4 of the day's 6 on 2026-12-05 ("it doesn't show the outlier score"). 152 wide at every
 * width: on a 390 phone two cards and the edge of a third.
 *
 * A tap on the card opens its preview in the app (a bottom sheet on a phone, a dialog from md up): the
 * line whole, the still, its numbers and its creator, Remix, and the original on its platform as a link.
 *
 * While the picks load: four outlines in the same place, so nothing moves when they land. Loaded and
 * empty (or failed): nothing, and no space.
 */

/** One drop as the carousel draws it. */
export interface RemixDrop {
  contentId: string;
  /** The original post; null: no way out to it. */
  videoUrl: string | null;
  /** The video as Discover's card draws it. */
  card: CardVideo;
}

/** Generic over the drop, so the caller gets its own pick back from Remix with no lookup. */
export interface RemixCarouselProps<T extends RemixDrop> {
  drops: T[];
  status: "warming" | "ready";
  onRemix(drop: T): void;
  /** The drop whose Remix is in flight: only its button waits. */
  remixingId?: string | null;
}

/** 152 wide, or what the page gives it (`--remix-card-w`: the phone's Home, which sizes the cards to its room). */
const CARD = "flex w-[var(--remix-card-w,152px)] shrink-0 snap-start flex-col";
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
              // The card's box and its Remix, so nothing moves when the picks land.
              <li key={i} data-part="remix-ghost" aria-hidden className={CARD}>
                <span className="motion-safe:animate-pulse">
                  <VideoCardOutline />
                </span>
                <span data-part="remix-go" className={`${REMIX} block bg-surface-sunken`} />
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
  const name = cardName(drop.card);
  return (
    <>
      {/* Discover's card face in Discover's box (which is positioned, so nothing drawn inside it can
          widen the page past the row's clip), as a button: the video's preview. */}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={name}
        aria-describedby={cardDescribedBy(uid, drop.card)}
        onClick={(event) => onPreview(event.currentTarget)}
        className={`${CARD_BOX} w-full text-left`}
      >
        <VideoCardFace video={drop.card} id={uid} />
      </button>
      <button
        type="button"
        data-part="remix-go"
        aria-label={`Remix: ${name}`}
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
 * a dialog from md up), named by the spoken line in quotes. The still at the height of a phone screen
 * beside its numbers (the views; the score and what it is measured against) and its creator, the
 * original as a link (a new tab, said) named for its platform, then — given `onRemix` — Remix: the same
 * handoff as the card's (it arms the field with the link; nothing runs until the creator sends, and the
 * line under it says so). Also the skills' source strip's preview (spec 2026-12-07 §2.1), with no Remix:
 * a run's source is already remixed.
 */
export function RemixPreview<T extends RemixDrop>({
  drop,
  open,
  onOpenChange,
  returnFocus,
  remixing = false,
  onRemix,
  nested = false,
}: {
  drop: T;
  open: boolean;
  onOpenChange(open: boolean): void;
  returnFocus: HTMLElement | null;
  /** Opened from inside another sheet (the detail sheet's "Built on"): it stands a layer above it. */
  nested?: boolean;
  /** Its Remix is in flight. */
  remixing?: boolean;
  /** Remix this video. None: no Remix button and no line under it. */
  onRemix?(drop: T): void;
}) {
  const { card } = drop;
  const line = lineOf(card);
  const views = shownViews(card.views);
  const score = badgeOf(card);
  const handle = handleOf(card.handle);
  // Read as Remix's gate reads it (`remixOffered`: trimmed, any case), so a card Home may remix
  // always names its platform.
  const platform = platformIdOf(card.platform?.trim().toLowerCase());
  return (
    <AnswerSheet open={open} onOpenChange={onOpenChange} title={line ? `\u201C${line}\u201D` : cardName(card)} returnFocus={returnFocus} nested={nested}>
      <div data-part="remix-preview" className="mt-4 flex gap-4">
        <span className="relative block aspect-[9/16] w-[124px] shrink-0 overflow-hidden rounded-xl bg-surface-sunken after:pointer-events-none after:absolute after:inset-0 after:rounded-xl after:shadow-[inset_0_0_0_1px_var(--color-border)]">
          <CoverImage src={card.coverUrl} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col py-0.5">
          <dl className="flex flex-col gap-3">
            {views !== null && (
              <div className="flex flex-col">
                <dt className="order-2 text-label text-foreground-secondary">views</dt>
                <dd className="text-ui font-[640] tabular-nums text-foreground">{viewsLabel(views)}</dd>
              </div>
            )}
            {score && (
              <div className="flex flex-col">
                {/* What the score is measured against: "their average", "their followers". */}
                <dt className="order-2 text-label text-foreground-secondary">{basisOf(card.baselineLabel) ?? "outlier"}</dt>
                <dd className="text-ui font-[640] tabular-nums text-foreground">{score}</dd>
              </div>
            )}
            {handle && (
              <div className="flex flex-col">
                <dt className="order-2 text-label text-foreground-secondary">creator</dt>
                <dd className="flex min-w-0 items-center gap-1.5 text-ui font-[560] text-foreground">
                  {platform && <PlatformLogo platform={platform} size={14} />}
                  <span className="truncate">@{handle}</span>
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
              {platform ? `Open on ${platformLabel(platform)}` : "Open the original"}
              <ArrowUpRight size={13} weight="bold" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </div>
      </div>
      {onRemix && (
        <>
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
        </>
      )}
    </AnswerSheet>
  );
}
