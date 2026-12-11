"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** Required: an icon button shows no text. */
  "aria-label": string;
  /** "ground": white circle on the page. "card": tint on a card. "quiet": no fill until hovered. */
  surface?: "ground" | "card" | "quiet";
  /** "md" (default): the 38 circle, its icon 18. "sm": 28, its icon box 20 and in the ink, for a desk's tab line
   *  (Claude desktop's 14-wide glyph in a 28 box, item 10: our glyphs fill about 70% of their box); the touch area
   *  stays 44 (`tap-44`). */
  size?: "md" | "sm";
}

/**
 * Icon button (new look, spec §7): a 38px circle with an 18px icon, or 28 with a 20 icon in the ink
 * (`size="sm"`, a desk's tab line, even on `quiet`). The button sizes the icon (any child `svg` is drawn at 18px,
 * 20 at `sm`), so callers pass the icon without a size. `.tap-44` grows
 * the hit area to 44px on touch without growing the drawn circle. On touch `.tap-44` sets
 * `position: relative` from unlayered CSS, so a positioning utility passed by a caller would lose.
 */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, surface = "ground", size = "md", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "tap-44 inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg text-foreground [&_svg]:size-[18px]",
        "duration-150 transition-[color,background-color,box-shadow,scale] motion-safe:active:scale-[0.98]",
        "disabled:pointer-events-none disabled:opacity-40 disabled:shadow-none",
        surface === "ground" && "bg-surface shadow-[var(--shadow-control)]",
        surface === "card" && "bg-surface-sunken hover:bg-active",
        surface === "quiet" && "text-foreground-secondary hover:bg-hover hover:text-foreground",
        // Appended, not put in the base string: twMerge drops the 38 and the 18 for it, and the default's classes stay
        // exactly as they were (the audience page's snapshot holds them). After the surfaces, so its ink beats quiet's
        // grey (Claude desktop's tab line is all ink); quiet's hover fill stays.
        size === "sm" && "h-7 w-7 [&_svg]:size-5 text-foreground",
        className,
      )}
      {...props}
    />
  ),
);
IconButton.displayName = "IconButton";
