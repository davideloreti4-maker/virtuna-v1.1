"use client";

import * as React from "react";

import { CloseIcon } from "@/components/thread-next/field-icons";
import { SheetClose, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import { GlassButton } from "./glass";

/** The bars' title tracking (place-top-bar.tsx). */
const TITLE_TRACKING: React.CSSProperties = { letterSpacing: "-0.02em" };

/**
 * The phone's sheet bar, the Claude iOS app's (owner 2026-12-10, measured on its "Add to session" and "Select
 * model" sheets, full height, unscaled): a 44 glass ✕ 20 from the sheet's side and top (the bars'
 * `GlassButton`, its cross 15 across), the title centred on the sheet and on the ✕ (17 semibold, the bars'
 * title), an optional action at the right (`trailing`: a `SheetTextAction` or a 44 glass button), and the
 * content 26 under it. Goes in `SheetContent`'s `bar`. The ✕ closes through the sheet's own `onOpenChange`,
 * so a sheet that refuses to close while busy refuses it here too.
 */
export function PhoneSheetBar({
  title,
  trailing,
  closeLabel = "Close",
  onClose,
}: {
  /** None: the bar holds the ✕ (and `trailing`) alone, and the sheet names itself with its own `SheetTitle`
   *  (the answer sheet's heading is the text it is about). */
  title?: React.ReactNode;
  trailing?: React.ReactNode;
  closeLabel?: string;
  /** The ✕'s own close (a row's menu resets its step on close); none: the sheet's `onOpenChange(false)`. */
  onClose?: () => void;
}): React.JSX.Element {
  const close = (
    <GlassButton aria-label={closeLabel} onClick={onClose} className="[&_svg]:size-7">
      <CloseIcon strokeWidth={1.6} aria-hidden />
    </GlassButton>
  );
  return (
    <div data-slot="sheet-bar" className="relative mx-5 mb-[26px] mt-5 flex h-11 shrink-0 items-center justify-between">
      {onClose ? close : <SheetClose asChild>{close}</SheetClose>}
      {/* Centred on the sheet and on the ✕, clear of it and of an action as wide as it (56 each side). Two
          lines at most (a pulled video's caption, an address to delete): two of 22 are the ✕'s 44. */}
      {title !== undefined && (
        <SheetTitle
          style={TITLE_TRACKING}
          className="pointer-events-none absolute inset-x-14 top-1/2 line-clamp-2 -translate-y-1/2 break-words text-center text-lead font-[600] leading-[22px] text-foreground"
        >
          {title}
        </SheetTitle>
      )}
      {trailing}
    </div>
  );
}

/** A word as the bar's action (the app's "Photos"): 17 regular in the light grey, its end 20 from the sheet's side. */
export const SheetTextAction = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn("tap-44 relative text-lead leading-[22px] tracking-normal text-foreground/80 disabled:opacity-40", className)}
      {...props}
    />
  ),
);
SheetTextAction.displayName = "SheetTextAction";

/*
 * The phone's sheet content, as the Claude app's sheets lay theirs out (measured, full height): cards of rows
 * (the Settings cards: the surface on the sheet's ground, 20 from the sheet's sides, 16 between cards), rows
 * 20 in, hairlines between them from the words to 20 short of the card's end.
 * - A one-line row: 52 (its name 17 regular, the cap 20 under the row's top), a value in the light grey at the
 *   right and a chevron, or a check.
 * - A two-line row (the model picker's): 72, its name, and 3 under it a line in 13 at the light grey.
 * - A leading glyph (the "Add to session" rows'): 20, 22 in, the words 53 in, the hairline from them.
 */

/** Where a card's hairlines start: at the words, after what leads its rows. */
const HAIRLINE_FROM = { none: "left-5", glyph: "left-[53px]", face: "left-[68px]" } as const;

/** A card of the sheet's rows; `glyphs`: its rows lead with a 20 glyph, `face`: with a 36 face (the
 *  hairlines start at the words: 53, 68). */
export function SheetGroup({
  glyphs = false,
  face = false,
  className,
  children,
}: {
  glyphs?: boolean;
  face?: boolean;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const from = HAIRLINE_FROM[face ? "face" : glyphs ? "glyph" : "none"];
  return (
    <ul data-slot="sheet-group" className={cn("overflow-hidden rounded-3xl bg-surface [&+&]:mt-4", className)}>
      {React.Children.toArray(children).map((child, i) => (
        <li key={i} className="relative">
          {i > 0 && (
            <span aria-hidden data-part="row-hairline" className={cn("absolute right-5 top-0 h-px bg-border", from)} />
          )}
          {child}
        </li>
      ))}
    </ul>
  );
}

/** A row of a `SheetGroup`, a button: the full width, 20 in, tinted while pressed; its focus ring inside it (the
 *  card clips one drawn outside, and showed only its line between two rows in Safari). The `!`: globals.css sets
 *  the new look's ring offset in an unlayered rule, which beats every utility but an important one. */
export const SHEET_ROW =
  "flex w-full items-center gap-3 px-5 text-left transition-colors duration-150 focus-visible:-outline-offset-2! active:bg-hover [@media(hover:hover)]:hover:bg-hover";
/** One line: 52. */
export const SHEET_ROW_ONE = "min-h-[52px] py-[15px]";
/** Two lines: 72. */
export const SHEET_ROW_TWO = "min-h-[72px] pb-[14px] pt-[15px]";
/** A row's name: 17 regular. */
export const SHEET_NAME = "block text-lead leading-[22px] text-foreground";
/** The line under a two-line row's name: 13, the light grey, 3 under the name. */
export const SHEET_LINE = "mt-[3px] block text-meta leading-[18px] text-foreground/80";
/** A value at a row's right (the app's "Auto", "Extra"): 17, the light grey. */
export const SHEET_VALUE = "shrink-0 text-lead leading-[22px] text-foreground/80";
/** A row's chevron: dim (#5c5c5f on the app's card). */
export const SHEET_CHEVRON = "-mr-0.5 shrink-0 text-foreground/30";

/** A row's leading glyph: 20, 22 in (the row's 20 and 2), its words 11 after it (53 in). */
export function SheetGlyph({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <span aria-hidden data-part="row-glyph" className="-mr-px ml-0.5 flex size-5 shrink-0 items-center justify-center text-foreground/80 [&_svg]:size-5">
      {children}
    </span>
  );
}

/** A section's name over a card (the Settings sheet's): 15 regular, the light grey, in line with the rows'
 *  words, 25 under what is above it and 9 over its card. */
export const SHEET_SECTION = "mb-[9px] mt-[25px] px-5 text-ui text-foreground/80";

/** A line under the bar that says what the sheet is for (its description): 15, the light grey, in line with
 *  the rows' words. */
export const SHEET_LEAD = "mb-4 px-5 text-ui text-foreground/80";
