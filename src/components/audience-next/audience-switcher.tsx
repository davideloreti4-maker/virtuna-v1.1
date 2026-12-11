"use client";

import * as React from "react";
import { useCallback, useId, useRef } from "react";

import { DESKTOP_MENU, DESKTOP_MENU_SEPARATOR, MD_DESKTOP_MENU_ITEM_TWO } from "@/components/shell/desktop-menu";
import { PlusIcon } from "@/components/shell/icons";
import { PhoneSheetBar, SHEET_LEAD, SheetGroup } from "@/components/shell/phone-sheet";
import { CheckIcon } from "@/components/thread-next/answer-icons";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import type { Face as FaceModel, SwitcherChoice } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS, pillLabel } from "@/lib/audience-next/audience-words";
import { cn } from "@/lib/utils";

import { Face, PlatformLine } from "./face";

/**
 * The switch between a creator's audiences, as a pill and the list it opens: on a phone a bottom sheet, from
 * 768 a menu under the pill. Compare's two pickers use it (spec 2026-12-05-audience-overview, 3.4); its words,
 * the pill's face and the last row are the caller's. Presentational: the container picks.
 *
 *   Audience                               (×)
 *   Whose viewers Attila simulates
 *   (N) @nia.tests                          ✓     the one new chats use is checked
 *       TikTok · 12 videos read
 *   (L) @leo.makes
 *       Another creator · TikTok
 *   (+) New audience                        ›
 *       From an account or a description
 *
 * - The rows are the audience sheet's in the message field (`thread-next/audience-sheet.tsx`): each named
 *   for the audience alone, described by its line, `aria-pressed` on the checked one; here with the face in
 *   front, so the "+" of the last row stands where the faces are.
 * - Focus: on opening, the checked row (else the first), so a keyboard starts where the creator is. Every
 *   close hands it back to the pill, unless something already took it.
 * - The pill shrinks before the heading does: its name is cut on one line, at most 180 wide.
 * - While a switch is on its way (`busy`) the pill says so: `aria-busy`, its name dimmed.
 * - The pill is drawn again under the other layer when the width crosses 768 (and once after the first
 *   frame, before the width is known): one that had the focus keeps it.
 * - From 768 the menu is Claude desktop's rich menu (`shell/desktop-menu.ts`; its model picker): its surface,
 *   two-line rows of about 46 (the name 14 regular over its line in 13 grey) with a 28 face, a line between the
 *   audiences and New audience, the header in 14 and 13 as a plain label (no cross: Escape or a press outside
 *   closes it). The phone's sheet is as it was.
 */

const S = AUDIENCE_STRINGS;

/** The width from which the layer is a menu under the pill (Tailwind's `md`). */
const DESK = "(min-width: 768px)";

export interface AudienceSwitcherProps {
  /** The audience on the page: the pill's words. */
  name: string;
  /** The creator's audiences in order; the checked one is the one new chats use. */
  choices: readonly SwitcherChoice[];
  open: boolean;
  onOpenChange(open: boolean): void;
  /** A row. The caller closes the layer. */
  onPick(choice: SwitcherChoice): void;
  /** The last row, New audience. The caller closes the layer. */
  onNew(): void;
  /** A switch on its way: the pill says so. */
  busy?: boolean;
  /** The layer's title and line (defaults: "Audience", "Whose viewers Attila simulates"). */
  title?: string;
  subtitle?: string;
  /** The pill's spoken name (default `pillLabel(name)`). */
  label?: string;
  /** A face before the name in the pill. */
  face?: FaceModel;
  /** The last row's words (default "New audience", "From an account or a description"). */
  newRow?: { name: string; line: string };
}

/** One shape for every row; the last column holds the check, or New audience's chevron. A phone's: the Claude
 *  app's model picker row (owner 2026-12-10, measured): 72, 20 in, the name 17 regular (`!`: the dark weights'
 *  unlayered rule), the line 13 in the light grey 3 under it; tinted while pressed, its focus ring inside. A
 *  desk's: Claude desktop's two-line menu row (`MD_DESKTOP_MENU_ITEM_TWO`). */
const ROW = cn(
  "flex min-h-[60px] w-full items-center gap-3 px-1 py-2.5 text-left transition-colors duration-150",
  "max-md:min-h-[72px] max-md:px-5 max-md:pb-[14px] max-md:pt-[15px] max-md:focus-visible:-outline-offset-2! max-md:active:bg-hover",
  MD_DESKTOP_MENU_ITEM_TWO,
);
/** The name: on a desk 14 regular (`!`: the dark weights' unlayered rule, as the phone's). */
const NAME =
  "block truncate text-ui font-[560] text-foreground max-md:text-lead max-md:font-normal! max-md:leading-[22px] md:text-sm md:font-normal!";
const LINE = "block truncate text-meta text-foreground-secondary max-md:mt-[3px] max-md:leading-[18px] max-md:text-foreground/80";
const END = "flex w-5 shrink-0 items-center justify-center";

/** A face's size in a row: 36 on the phone's sheet, 28 in the desk's menu (its rows are about 46). */
const FACE_PHONE = 36;
const FACE_DESK = 28;

function ChoiceRow({ choice, onPick, faceSize }: { choice: SwitcherChoice; onPick(choice: SwitcherChoice): void; faceSize: number }) {
  // Named for the audience alone, so "tap @nia.tests" finds it; its line describes it.
  const id = useId();
  const line = choice.line.length > 0;
  return (
    <button
      type="button"
      aria-pressed={choice.selected}
      aria-labelledby={`${id}-name`}
      aria-describedby={line ? `${id}-line` : undefined}
      onClick={() => onPick(choice)}
      className={ROW}
    >
      <Face face={choice.face} size={faceSize} />
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className={NAME}>
          {choice.name}
        </span>
        {line && (
          <span id={`${id}-line`} className={LINE}>
            <PlatformLine line={choice.line} platform={choice.face.platform} />
          </span>
        )}
      </span>
      <span className={END}>
        {choice.selected && <CheckIcon data-check="" size={18} aria-hidden className="text-foreground md:size-4 md:text-foreground/80" />}
      </span>
    </button>
  );
}

function NewRow({ onNew, name, line }: { onNew(): void; name: string; line: string }) {
  const id = useId();
  return (
    <button type="button" aria-labelledby={`${id}-name`} aria-describedby={`${id}-line`} onClick={onNew} className={ROW}>
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-foreground-secondary md:size-7">
        <PlusIcon size={18} strokeWidth={2} className="md:size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span id={`${id}-name`} className={NAME}>
          {name}
        </span>
        <span id={`${id}-line`} className={LINE}>
          {line}
        </span>
      </span>
      <span className={END}>
        <ChevronIcon size={16} strokeWidth={2.1} aria-hidden className="text-foreground-muted md:text-foreground-secondary" />
      </span>
    </button>
  );
}

export function AudienceSwitcher({
  name,
  choices,
  open,
  onOpenChange,
  onPick,
  onNew,
  busy = false,
  title = S.switcherTitle,
  subtitle = S.switcherLine,
  label,
  face,
  newRow = { name: S.newAudience, line: S.newAudienceLine },
}: AudienceSwitcherProps): React.JSX.Element {
  const wide = useMediaQuery(DESK);
  const titleId = useId();
  const lineId = useId();
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Whether the pill that just left had the focus: the one drawn in its place takes it.
  const pillHadFocus = useRef(false);
  const holdPill = useCallback((node: HTMLButtonElement | null) => {
    if (!node) {
      const old = pillRef.current;
      pillHadFocus.current = old !== null && document.activeElement === old;
      pillRef.current = null;
      return;
    }
    pillRef.current = node;
    if (pillHadFocus.current) {
      pillHadFocus.current = false;
      if (document.activeElement !== node) node.focus();
    }
  }, []);

  const focus = {
    onOpenAutoFocus: (e: Event) => {
      e.preventDefault();
      const list = listRef.current;
      const checked = list?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
      (checked ?? list?.querySelector<HTMLButtonElement>("button"))?.focus();
    },
    // Back to the pill once the layer is gone, unless something already took the focus.
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      const active = document.activeElement;
      if (active && active !== document.body) return;
      if (pillRef.current?.isConnected) pillRef.current.focus();
    },
  };

  const pill = (
    <button
      ref={holdPill}
      type="button"
      data-audience-pill=""
      aria-label={label ?? pillLabel(name)}
      aria-busy={busy || undefined}
      // Safari does not focus a button on a tap: focused here, so the focus has a place to come back to.
      onClick={(e) => e.currentTarget.focus()}
      className={cn(
        "tap-44 inline-flex h-[38px] min-w-0 items-center gap-1.5 rounded-lg bg-surface-sunken pl-3.5 pr-3 text-ui font-[560] text-foreground",
        // Under 360 wide a little padding and gap go, so a ten-letter handle stays whole beside Audience and More.
        "max-[359px]:gap-1 max-[359px]:pl-3 max-[359px]:pr-2.5",
        "transition-colors duration-150 hover:bg-active aria-expanded:bg-active aria-busy:cursor-progress",
      )}
    >
      {face && <Face face={face} size={22} />}
      <span className={cn("min-w-0 max-w-[180px] truncate transition-opacity duration-150", busy && "opacity-50")}>{name}</span>
      <ChevronIcon size={14} strokeWidth={2.2} aria-hidden className="shrink-0 rotate-90 text-foreground-secondary" />
    </button>
  );

  const body = (title: React.ReactNode, line: React.ReactNode) => (
    <>
      {/* What the menu picks, as a plain label (no cross: Claude desktop's menus close on Escape or a press
          outside). */}
      <div className="min-w-0 px-2 py-1">
        {title}
        {line}
      </div>
      <div ref={listRef}>
        {choices.map((choice) => (
          <ChoiceRow key={choice.id} choice={choice} onPick={onPick} faceSize={FACE_DESK} />
        ))}
        <div aria-hidden className={DESKTOP_MENU_SEPARATOR} />
        <NewRow onNew={onNew} name={newRow.name} line={newRow.line} />
      </div>
    </>
  );

  // The desk menu's header (the phone's title is its sheet bar's): 14 over 13.
  const TITLE = "text-sm font-[560] text-foreground";
  const SUBTITLE = "text-meta text-foreground-secondary";

  if (wide) {
    return (
      <Popover open={open} onOpenChange={onOpenChange} modal>
        <PopoverTrigger asChild>{pill}</PopoverTrigger>
        {/* Claude desktop's menu surface (`DESKTOP_MENU`) over the shared primitive's panel; about 300 wide, as
            its rich menus. */}
        <PopoverContent
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={12}
          aria-labelledby={titleId}
          aria-describedby={lineId}
          {...focus}
          className={cn(
            "z-[var(--z-modal)] max-h-[var(--radix-popover-content-available-height)] w-[300px] max-w-[calc(100vw-24px)] overflow-y-auto p-0",
            DESKTOP_MENU,
          )}
        >
          {body(
            <h2 id={titleId} className={TITLE}>
              {title}
            </h2>,
            <p id={lineId} className={SUBTITLE}>
              {subtitle}
            </p>,
          )}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild>{pill}</SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        {...focus}
        // The Claude app's sheet, laid out as its model picker (owner 2026-12-10): the title in its bar, the
        // audiences in one card, New audience in its own. The content scrolls under the bar.
        bar={<PhoneSheetBar title={title} closeLabel={S.close} />}
      >
        <SheetDescription className={SHEET_LEAD}>{subtitle}</SheetDescription>
        <div ref={listRef}>
          <SheetGroup face>
            {choices.map((choice) => (
              <ChoiceRow key={choice.id} choice={choice} onPick={onPick} faceSize={FACE_PHONE} />
            ))}
          </SheetGroup>
          <SheetGroup face>
            <NewRow onNew={onNew} name={newRow.name} line={newRow.line} />
          </SheetGroup>
        </div>
      </SheetContent>
    </Sheet>
  );
}
