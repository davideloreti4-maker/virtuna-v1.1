"use client";

import * as React from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { SearchIcon } from "@/components/library-next/library-icons";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

/**
 * A place's bar on a phone (owner ruling 2026-12-05, mobile review of Discover and Library): the
 * place's own header (the opener, the heading, the search, the chips) scrolls away with the list, so
 * once it has, the first run of scrolling up brings this bar in at the top, and scrolling down takes
 * it away again, as Instagram's and YouTube's do. It holds what the header holds, compact:
 *
 *   (ET) Discover ···················· (⌕)
 *   Videos · Collections · Watchlist
 *
 * - The heading is a button: a tap takes the page back to its top (iOS's tap on the clock does not:
 *   the page scrolls inside <main>, not the document).
 * - Search takes the page to its top and hands the focus to the place's own search, inside the tap
 *   (iOS opens the keyboard only then).
 * - The chips are the place's own, given by the screen; a row wider than the phone scrolls sideways,
 *   with the chosen chip kept in view.
 * - Mounted only once the header has left the screen (so a page that never scrolls has none, and a
 *   test that never scrolls sees one header). While hidden it is `inert`: no focus, no taps, not read.
 * - Opaque, as the pushed header's band, with the band's 16 fade below it. No glass. Phone only.
 */

/** How far one run of scrolling up (px) brings the bar; one run down, takes it away. */
export const REVEAL_RUN = 24;
export const HIDE_RUN = 8;

/** The room the chosen chip keeps from either end of a sideways row (its 16 inset), as Library's own. */
const CHIP_ROOM = 16;

/**
 * Where the bar stands, read from the scrolling <main> the header sits in. `past`: the header's last
 * part (`anchor`, its chips' row) is above the screen's top. `shown`: past, and the latest run of
 * scrolling went up by `REVEAL_RUN`. Mounted from the first time past, so it can slide away again.
 */
function useBarOnScrollUp(anchor: React.RefObject<HTMLElement | null>): { mounted: boolean; shown: boolean } {
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = anchor.current;
    const scroller = el?.closest("main");
    if (!el || !scroller) return;
    let last = scroller.scrollTop;
    // Where the current run of scrolling started, and which way it goes.
    let turn = last;
    let up = false;
    const onScroll = () => {
      const top = scroller.scrollTop;
      if (top === last) return;
      if (top < last !== up) {
        up = top < last;
        turn = last;
      }
      last = top;
      const past = el.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().top;
      if (past) setMounted(true);
      if (!past) setShown(false);
      else if (up && turn - top >= REVEAL_RUN) setShown(true);
      else if (!up && top - turn >= HIDE_RUN) setShown(false);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [anchor]);
  return { mounted, shown };
}

export interface PlaceBarProps {
  /** The place's name ("Discover"), as its heading says it. */
  title: string;
  /** The header's last part, its chips' row: the bar comes once it has scrolled away. */
  anchor: React.RefObject<HTMLElement | null>;
  /** The way into the drawer (the creator's picture), as the header's. */
  opener?: React.ReactNode;
  /** Search: the page is at its top when this runs; it hands the focus to the place's search. */
  onSearch(): void;
  /** The chips' group name, as the header's row is named. */
  chipsLabel: string;
  /** The place's chips. */
  children: React.ReactNode;
}

export function PlaceBar({ title, anchor, opener, onSearch, chipsLabel, children }: PlaceBarProps): React.JSX.Element | null {
  const { mounted, shown } = useBarOnScrollUp(anchor);
  const chipsRef = useRef<HTMLDivElement>(null);

  // The chosen chip in view when the bar comes, and whenever the choice changes while it is there.
  useLayoutEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!shown || !row || !chip || row.scrollWidth <= row.clientWidth) return;
    const box = row.getBoundingClientRect();
    const at = chip.getBoundingClientRect();
    if (at.left < box.left + CHIP_ROOM) row.scrollLeft -= box.left + CHIP_ROOM - at.left;
    else if (at.right > box.right - CHIP_ROOM) row.scrollLeft += at.right - (box.right - CHIP_ROOM);
  });

  if (!mounted) return null;

  const scroller = () => anchor.current?.closest("main") ?? null;
  const toTop = () => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scroller()?.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };
  const search = () => {
    const main = scroller();
    if (main) main.scrollTop = 0;
    onSearch();
  };

  return (
    <div
      data-part="place-bar"
      inert={!shown}
      aria-hidden={!shown || undefined}
      className={cn(
        "fixed inset-x-0 top-0 z-[var(--z-sidebar)] bg-background px-4 pb-2 pt-[calc(env(safe-area-inset-top)+6px)] md:hidden",
        "transition-[translate,opacity] duration-200 ease-[var(--ease-out-cubic)] motion-reduce:transition-opacity",
        shown ? "translate-y-0 opacity-100" : "-translate-y-full opacity-0 motion-reduce:translate-y-0",
      )}
    >
      <div className="flex h-11 items-center gap-3 pl-1">
        {opener && <div className="flex shrink-0">{opener}</div>}
        {/* Named for what it does, starting with what it shows. */}
        <button
          type="button"
          aria-label={`${title}, back to top`}
          onClick={toTop}
          className="min-w-0 flex-1 truncate py-2.5 text-left text-title font-[640] text-foreground"
        >
          {title}
        </button>
        <IconButton aria-label="Search" onClick={search}>
          <SearchIcon />
        </IconButton>
      </div>
      {/* As the header's row: edge to edge when it scrolls sideways, 16 of room kept at its end. */}
      <div
        ref={chipsRef}
        role="group"
        aria-label={chipsLabel}
        className="-mx-4 mt-1 flex gap-2 overflow-x-auto py-1.5 pl-4 [scrollbar-width:none] after:w-2 after:shrink-0 after:content-[''] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {/* The band's fade: 16 below the bar, the page colour masked to clear. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-full h-4 bg-background [-webkit-mask-image:linear-gradient(to_bottom,black,transparent)] [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />
    </div>
  );
}
