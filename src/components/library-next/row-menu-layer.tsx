"use client";

import * as React from "react";
import { useId } from "react";

import { DESKTOP_MENU, MD_DESKTOP_MENU_ITEM } from "@/components/shell/desktop-menu";
import { PhoneSheetBar } from "@/components/shell/phone-sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

import { DotsIcon } from "./library-icons";

/**
 * The layer a row's More stands on, shared by Library's chat rows (`RowMenu`, whose header tells
 * the rules) and You's account rows (`AccountMenu`): the three-dot button, and on a phone the Claude app's
 * sheet named for the row, from 768 a menu standing on the button. It holds no action: the
 * rows it shows are its children, built from `MenuRow`, `MENU_ITEM` and `MENU_PILL`.
 *
 * - More: three dots, 24 drawn on the phone (38 from 768), 44 to tap on touch. A tap focuses it
 *   (Safari does not). On a desk with a mouse it waits for its row's hover or focus (`group/row`),
 *   unless `waitsForRow` is false.
 * - Focus: on opening, `firstRef`. Every close hands it back to More (Radix's trigger does not do it
 *   for us: the layer swaps its content, and More may have left with its row), unless something
 *   already took it. The layers carry `data-row-menu`: a list counts a focus in them as still the row's.
 * - The layers are portalled. The desk's menu is modal, as a menu is: a tap outside only closes it,
 *   it does not go through to another row.
 * - The phone's sheet stands on its bottom edge, the desk's menu on its top edge (on its bottom edge
 *   when it opens above More). On the phone Library's steps are all three rows of one shape, so a second
 *   tap lands where the step before had its own row. A user whose steps differ in length cannot promise
 *   that by position, nor can the desk's menu (its rows are 28, its delete question two lines or three):
 *   there the confirming item waits instead (You's Disconnect, `account-menu.tsx`; Library's desk Delete).
 * - From 768 the layer is Claude desktop's menu (`shell/desktop-menu.ts`, spec 2026-12-11-popup-polish-part2):
 *   its surface, rows of 28 with the word 14 regular and a 16 mark in the light grey, the header a 28 label with
 *   the name in 13 grey and no cross (Escape or a press outside closes it; a step's way back is its Cancel).
 *   A step's field and pills keep their controls, drawn 28 tall in 14. The phone's sheet is as it was: every
 *   desk class on the shared rows is an `md:` one.
 */

/** The width from which the layer is a menu standing on More (Tailwind's `md`). */
const DESK = "(min-width: 768px)";

const TRIGGER = cn(
  // 24 drawn on the phone, so the title keeps its room; `tap-44` keeps a 44 tap area on touch.
  "tap-44 flex size-6 shrink-0 items-center justify-center rounded-lg text-foreground-secondary md:size-[38px]",
  // On the phone More sits 4 from the card's edge (pulled into its padding): the keyboard ring is
  // drawn inside it there, not 2 outside, so it stays inside the card. `!`: the app-wide ring is
  // unlayered CSS and beats a plain utility (as `SHELL_FOCUS`).
  "max-md:focus-visible:outline-offset-[-2px]!",
  "transition-[color,background-color,opacity] duration-150 hover:bg-hover hover:text-foreground aria-expanded:bg-active aria-expanded:text-foreground",
);
/** From 768 with a mouse it waits for the row: hidden, and not pressable while hidden. */
const TRIGGER_WAITS = cn(
  "md:pointer-fine:pointer-events-none md:pointer-fine:opacity-0",
  "md:pointer-fine:group-hover/row:pointer-events-auto md:pointer-fine:group-hover/row:opacity-100",
  "md:pointer-fine:group-focus-within/row:pointer-events-auto md:pointer-fine:group-focus-within/row:opacity-100",
  "md:pointer-fine:aria-expanded:pointer-events-auto md:pointer-fine:aria-expanded:opacity-100",
);

/** One row of every step, one shape: a step's rows sit where the step before had its own. 28 on a desk. */
const ROW = "flex min-h-[52px] items-center md:min-h-7";
/** A phone's menu (a step with `divided`): one card of the rows, the Claude app's (owner 2026-12-10), its
 *  hairlines from the words (53) to 20 short of the card's end, drawn as each later row's background so no row
 *  gains a pixel (every step keeps its height). */
const PHONE_MENU = cn(
  "overflow-hidden rounded-3xl bg-surface",
  "[&>[data-part=menu-row]+[data-part=menu-row]]:bg-[linear-gradient(var(--color-border),var(--color-border))]",
  "[&>[data-part=menu-row]+[data-part=menu-row]]:bg-no-repeat",
  "[&>[data-part=menu-row]+[data-part=menu-row]]:[background-position:53px_0]",
  "[&>[data-part=menu-row]+[data-part=menu-row]]:[background-size:calc(100%-73px)_1px]",
);
/** A menu item: the whole row, its mark and its word. A phone's: the Claude app's sheet row (owner 2026-12-10,
 *  measured): the full width of its card, 20 in, the word 17 regular (`!`: the dark weights' unlayered rule),
 *  the mark 20 at 22 in in the light grey, the word 53 in; tinted while pressed, its focus ring inside. A
 *  desk's: Claude desktop's menu row (`MD_DESKTOP_MENU_ITEM`), its word regular in dark too (`md:font-normal!`,
 *  as the phone's). */
export const MENU_ITEM = cn(
  "flex min-h-[52px] w-full items-center gap-3 rounded-xl px-2 text-left text-ui font-[560] text-foreground transition-colors duration-150 hover:bg-hover",
  "max-md:gap-[11px] max-md:rounded-none max-md:px-5 max-md:text-lead max-md:font-normal! max-md:leading-[22px] max-md:focus-visible:-outline-offset-2! max-md:active:bg-hover",
  "max-md:[&>svg]:ml-0.5 max-md:[&>svg]:size-5 max-md:[&>svg]:text-foreground/80",
  MD_DESKTOP_MENU_ITEM,
  "md:font-normal!",
);
/** A row that ends something for good (Delete, Disconnect, Remove): on a desk its word and mark in the app's red,
 *  as Claude desktop's Delete (`DESKTOP_MENU_DESTRUCTIVE`, in its `md:` form). The phone's row is as it was. */
export const MENU_ITEM_DESTRUCTIVE = "md:text-error md:[&>svg]:text-error";
/** A step's Cancel: the row centred, its word in the grey (`md:` too: the desk row names the ink). */
export const MENU_CANCEL = cn(MENU_ITEM, "justify-center text-foreground-secondary md:text-foreground-secondary");
/** A step's pill (the field, Save, the confirming Delete), inside its row. On a desk 28 tall in 14, as Claude
 *  desktop's dialog buttons (`shell/desktop-dialog.tsx`). */
export const MENU_PILL = "flex h-11 w-full items-center justify-center rounded-xl text-ui font-[600] md:h-7 md:rounded-lg md:text-sm";
/** A step's text field, inside its row: 16 on the phone (iOS zooms the page into a field set smaller); on a desk
 *  28 tall in 14, its words where the rows' words are. */
export const MENU_FIELD =
  "h-11 w-full min-w-0 rounded-lg bg-surface-sunken px-4 text-title text-foreground placeholder:text-foreground-muted md:h-7 md:px-2 md:text-sm";

export function MenuRow({ children }: { children: React.ReactNode }) {
  return (
    <div data-part="menu-row" className={ROW}>
      {children}
    </div>
  );
}

export interface RowMenuLayerProps {
  /** Names More ("More: {name}"). */
  name: string;
  /** The layer's header (and its name): the row's name, or a step's own words. */
  heading: React.ReactNode;
  open: boolean;
  onOpenChange(next: boolean): void;
  /** The phone sheet bar's cross. The desk's menu has none (Claude desktop's menus): Escape or a press outside
   *  closes it, and a step's way back is its Cancel. */
  onClose(): void;
  /** Takes the focus when the layer opens. */
  firstRef: React.RefObject<HTMLElement | null>;
  /** More itself. */
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  /** A menu (rows of one kind): on a phone one card with hairlines between its rows; a step's field and pills stand on the sheet. */
  divided: boolean;
  /** From 768 with a mouse, More waits for its row's hover or focus (`group/row`). Default true. */
  waitsForRow?: boolean;
  /**
   * More drawn by the caller, in place of the three dots: the element returned is the trigger. It holds
   * `ref` (the layer's `triggerRef`) and names itself. A tap focuses it, as it does the dots.
   */
  renderTrigger?: (ref: React.RefObject<HTMLButtonElement | null>) => React.ReactElement;
  children: React.ReactNode;
}

export function RowMenuLayer({
  name,
  heading,
  open,
  onOpenChange,
  onClose,
  firstRef,
  triggerRef,
  divided,
  waitsForRow = true,
  renderTrigger,
  children,
}: RowMenuLayerProps): React.JSX.Element {
  const wide = useMediaQuery(DESK);
  const titleId = useId();

  const focus = {
    onOpenAutoFocus: (e: Event) => {
      e.preventDefault();
      firstRef.current?.focus();
    },
    // Back to More once the layer is gone, unless something already took the focus (the list,
    // handing it on after a delete). More may have left with its row: then nothing here.
    onCloseAutoFocus: (e: Event) => {
      e.preventDefault();
      const active = document.activeElement;
      if (active && active !== document.body) return;
      if (triggerRef.current?.isConnected) triggerRef.current.focus();
    },
  };

  const body = (headingAs: (children: React.ReactNode) => React.ReactNode) => (
    <>
      {/* A 28 line, as the menu's rows: what the menu acts on, in 13 grey, a plain label (no cross: Claude
          desktop's menus close on Escape or a press outside). */}
      <div className="flex h-7 items-center px-2">{headingAs(heading)}</div>
      {/* A desk's menu has no hairlines (a phone's are the card's, `PHONE_MENU`). */}
      <div>{children}</div>
    </>
  );

  // The ref is handed on for the caller's button to hold (`ref={ref}`), as the dots below hold it; it is
  // not read while rendering.
  // eslint-disable-next-line react-hooks/refs
  const own = renderTrigger?.(triggerRef);
  const trigger = own ?? (
    <button
      ref={triggerRef}
      type="button"
      aria-label={`More: ${name}`}
      // Safari does not focus a button on a tap: focused here, so the list knows which row the menu
      // is for, and the focus has a place to come back to.
      onClick={(e) => e.currentTarget.focus()}
      className={cn(TRIGGER, waitsForRow && TRIGGER_WAITS)}
    >
      <DotsIcon size={18} aria-hidden />
    </button>
  );
  // The caller's own More is focused on a tap as the dots are: the trigger part hands it this click
  // before it opens the layer.
  const focusOnTap = renderTrigger ? { onClick: (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.focus() } : {};

  if (wide) {
    return (
      <Popover open={open} onOpenChange={onOpenChange} modal>
        <PopoverTrigger asChild {...focusOnTap}>
          {trigger}
        </PopoverTrigger>
        {/* Claude desktop's menu surface (`DESKTOP_MENU`) over the shared primitive's panel. One width for
            every step (the name in the header, the delete step's line, the rename field need one), so a step
            does not jump sideways. */}
        <PopoverContent
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={12}
          aria-labelledby={titleId}
          data-row-menu=""
          {...focus}
          className={cn("z-[var(--z-modal)] w-[240px] max-w-[calc(100vw-24px)] p-0", DESKTOP_MENU)}
        >
          {body((children) => (
            <h2 id={titleId} className="min-w-0 truncate text-meta text-foreground-secondary">
              {children}
            </h2>
          ))}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetTrigger asChild {...focusOnTap}>
        {trigger}
      </SheetTrigger>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        aria-describedby={undefined}
        data-row-menu=""
        {...focus}
        // The Claude app's sheet (owner 2026-12-10): the row's name in its bar, the menu as one card, a
        // step's field and pills on the sheet's ground. Every step has the same bar, so its rows still
        // stand where the step before had its own.
        bar={<PhoneSheetBar title={heading} onClose={onClose} />}
      >
        <div className={cn(divided && PHONE_MENU)}>{children}</div>
      </SheetContent>
    </Sheet>
  );
}
