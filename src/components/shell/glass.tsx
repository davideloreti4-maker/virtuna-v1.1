"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * The phone's pushed header floats over the page as the Claude app's does (owner 2026-12-09, Claude
 * app header): no band behind it, the screen scrolls under its three parts, each a piece of glass.
 *
 * Glass is the `bg-glass` fill, the page's sunken tint laid over it as an image (on the dark ground the
 * fill alone reads #2b2b2b; with the tint #373737, the #353535 to #383838 measured on the Claude app's
 * pills), the control hairline, and a blur of what passes under it. Lightning CSS strips
 * `backdrop-filter` from classes, so the blur is this inline style object: the shell's only one
 * (`shell-guard.test.ts` refuses any other).
 */
export const GLASS: React.CSSProperties = { backdropFilter: "blur(24px) saturate(1.6)", WebkitBackdropFilter: "blur(24px) saturate(1.6)" };

/** The fill and edge of a glass part, as classes (the blur is `GLASS`). */
export const GLASS_FILL =
  "bg-glass [background-image:linear-gradient(var(--color-surface-sunken),var(--color-surface-sunken))] shadow-[var(--shadow-control)]";

export type GlassButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
  /** Required: a glass button shows a glyph, no text. */
  "aria-label": string;
};

/**
 * A 44 round glass button with a 22 glyph (the Claude app's menu and actions buttons). The button sizes
 * the glyph, so callers pass it without a size. The app-wide focus ring sits outside it: the header
 * clips nothing.
 */
export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  ({ className, type = "button", style, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      style={{ ...GLASS, ...style }}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-foreground [&_svg]:size-[22px]",
        GLASS_FILL,
        "duration-150 transition-[color,box-shadow,scale] motion-safe:active:scale-[0.98]",
        "disabled:pointer-events-none disabled:opacity-40",
        className,
      )}
      {...props}
    />
  ),
);
GlassButton.displayName = "GlassButton";
