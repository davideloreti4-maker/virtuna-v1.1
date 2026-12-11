"use client";

import * as React from "react";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DESKTOP_MENU } from "@/components/shell/desktop-menu";
import { PhoneSheetBar } from "@/components/shell/phone-sheet";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { DISCOVER_ORDERS, DISCOVER_PLATFORMS, type DiscoverOrder, type DiscoverPlatform } from "@/lib/discover-next/discover-view";
import { DISCOVER_STRINGS, showVideos } from "@/lib/discover-next/discover-words";
import type { NicheOption } from "@/lib/discover-next/niches";
import { cn } from "@/lib/utils";

import { useWide } from "./use-wide";

/**
 * The filter (spec 3.2; drawing frame 2): Niche, Platform and Order as rows of chips, and "Show N
 * videos". One body, two stands: on a phone the Claude app's sheet (opened from the mark at the field's end),
 * from 768 a menu standing on the Filter button (modal, as a row's menu in Library), without the Order
 * row there: the order's own menu stands beside Filter. Presentational: the container counts and applies.
 *
 * - What is tapped is held as a choice until "Show N videos", which counts that choice and applies it.
 *   A choice that would show nothing waits ("Show 0 videos", `aria-disabled`): it cannot be applied.
 * - The body, and so its count (a search over the whole library), is drawn only while the panel is:
 *   the hub renders on every key, and a closed panel counts nothing.
 *   Closed any other way, nothing changes, and the next opening starts from what is applied.
 * - Focus: on the first chip when it opens; back to what opened it when it closes.
 * - The desk's menu is Claude desktop's (`shell/desktop-menu.ts`): its surface and radius, the title 14 and the
 *   group labels 13; it keeps a padding of 16 and a width of 380, which its chips need. The phone's sheet is as
 *   it was.
 */

export interface FilterChoice {
  niche: string | null;
  platform: DiscoverPlatform | null;
  order: DiscoverOrder;
}

export interface FilterPanelProps {
  open: boolean;
  onOpenChange(next: boolean): void;
  /** The desk's Filter button: from 768 the menu stands on it (and it opens and closes it). */
  anchor: React.ReactElement;
  /** The niches that have videos, most first. */
  niches: readonly NicheOption[];
  /** What is applied now: the choice each opening starts from. */
  applied: FilterChoice;
  /** How many videos a choice would show. */
  countOf(choice: FilterChoice): number;
  onApply(choice: FilterChoice): void;
  /** Where the focus goes back when it closes: what opened it. */
  returnFocus(): HTMLElement | null;
}

/** The desk menu's title (the phone's is its sheet bar's). */
const TITLE = "text-sm font-[560] text-foreground";

/** A chip's keyboard focus on a desk: a tint, not the app's ring (the first chip takes the focus as the menu opens,
 *  and Claude desktop's menus show none there); the phone's chip is as it was. */
const chipFocus = (selected: boolean) =>
  cn("md:focus-visible:outline-none!", selected ? "md:focus-visible:bg-action/85" : "md:focus-visible:bg-active");

/** One group of chips, named by its label (a phone's: the Claude app's section label, 15 in the light grey,
 *  25 under what is above and 9 over its chips). */
function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="mt-4 max-md:mt-[25px]">
      <p id={id} className="mb-2 text-meta text-foreground-secondary max-md:mb-[9px] max-md:text-ui max-md:text-foreground/80">
        {label}
      </p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Body({
  choice,
  onChoice,
  niches,
  countOf,
  onShow,
  firstRef,
  withOrder,
}: {
  choice: FilterChoice;
  onChoice(next: FilterChoice): void;
  niches: readonly NicheOption[];
  countOf(choice: FilterChoice): number;
  onShow(): void;
  firstRef: React.RefObject<HTMLButtonElement | null>;
  /** The Order row: the phone's sheet only. From 768 the order has its own menu beside Filter, and a
   *  second order control in the menu was the same choice twice (2026-12-04). */
  withOrder: boolean;
}) {
  const S = DISCOVER_STRINGS;
  const count = countOf(choice);
  const none = count === 0;
  return (
    <>
      <Group label={S.filter.niche}>
        <Chip ref={firstRef} surface="card" selected={choice.niche === null} className={chipFocus(choice.niche === null)} onClick={() => onChoice({ ...choice, niche: null })}>
          {S.filter.all}
        </Chip>
        {niches.map((n) => (
          <Chip key={n.key} surface="card" selected={choice.niche === n.key} className={chipFocus(choice.niche === n.key)} onClick={() => onChoice({ ...choice, niche: n.key })}>
            {n.label}
          </Chip>
        ))}
      </Group>
      <Group label={S.filter.platform}>
        <Chip surface="card" selected={choice.platform === null} className={chipFocus(choice.platform === null)} onClick={() => onChoice({ ...choice, platform: null })}>
          {S.filter.all}
        </Chip>
        {DISCOVER_PLATFORMS.map((p) => (
          <Chip key={p} surface="card" selected={choice.platform === p} className={chipFocus(choice.platform === p)} onClick={() => onChoice({ ...choice, platform: p })}>
            {S.platforms[p]}
          </Chip>
        ))}
      </Group>
      {withOrder && (
        <Group label={S.filter.order}>
          {DISCOVER_ORDERS.map((o) => (
            <Chip key={o} surface="card" selected={choice.order === o} className={chipFocus(choice.order === o)} onClick={() => onChoice({ ...choice, order: o })}>
              {S.orders[o]}
            </Chip>
          ))}
        </Group>
      )}
      {/* `aria-disabled`, not `disabled`: the button keeps the focus, and says why it waits. */}
      <Button
        type="button"
        variant="primary"
        size="lg"
        aria-disabled={none || undefined}
        onClick={() => {
          if (!none) onShow();
        }}
        className="mt-6 w-full tabular-nums aria-disabled:cursor-default aria-disabled:opacity-40"
      >
        {showVideos(count)}
      </Button>
    </>
  );
}

export function FilterPanel({ open, onOpenChange, anchor, niches, applied, countOf, onApply, returnFocus }: FilterPanelProps): React.JSX.Element {
  const wide = useWide();
  const titleId = useId();
  const firstRef = useRef<HTMLButtonElement>(null);

  // The choice held until "Show N videos"; each opening starts again from what is applied.
  const [choice, setChoice] = useState(applied);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setChoice(applied);
  }

  const show = () => {
    onApply(choice);
    onOpenChange(false);
  };

  const focus = {
    onOpenAutoFocus: (e: Event) => {
      e.preventDefault();
      firstRef.current?.focus();
    },
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      const back = returnFocus();
      if (back?.isConnected) back.focus();
    },
  };

  // An element, not yet drawn: the sheet and the menu draw their content only while open.
  const body = <Body choice={choice} onChoice={setChoice} niches={niches} countOf={countOf} onShow={show} firstRef={firstRef} withOrder={!wide} />;

  if (wide) {
    return (
      <Popover open={open} onOpenChange={onOpenChange} modal>
        <PopoverTrigger asChild>{anchor}</PopoverTrigger>
        {/* Claude desktop's menu surface (`DESKTOP_MENU`) over the shared primitive's panel, with the room its
            chips need (`p-4` after it: tailwind-merge drops the menu's own padding). */}
        <PopoverContent
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-labelledby={titleId}
          {...focus}
          className={cn(
            "z-[var(--z-modal)] max-h-[min(640px,var(--radix-popover-content-available-height))] w-[380px] max-w-[calc(100vw-24px)] overflow-y-auto",
            DESKTOP_MENU,
            "p-4",
          )}
        >
          <h2 id={titleId} className={TITLE}>
            {DISCOVER_STRINGS.filter.title}
          </h2>
          {body}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <>
      {anchor}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          aria-describedby={undefined}
          onHandleDismiss={() => onOpenChange(false)}
          {...focus}
          // The Claude app's sheet (owner 2026-12-10): its bar, the groups from 26 under it.
          bar={<PhoneSheetBar title={DISCOVER_STRINGS.filter.title} />}
          bodyClassName="[&>:first-child]:mt-0"
        >
          {body}
        </SheetContent>
      </Sheet>
    </>
  );
}
