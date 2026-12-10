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
  "bg-glass [background-image:linear-gradient(var(--color-surface-sunken),var(--color-surface-sunken))] shadow-[var(--shadow-glass)]";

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

/**
 * The blurs of a scroll edge, the Claude app's (owner 2026-12-10, measured on its screenshots): the page
 * goes slightly soft first (`EDGE_BLUR_SOFT`), then deeper right under the header (`EDGE_BLUR_DEEP`). No
 * saturation: it is the page itself going out of focus, not a pane laid over it.
 */
export const EDGE_BLUR_SOFT: React.CSSProperties = { backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)" };
export const EDGE_BLUR_DEEP: React.CSSProperties = { backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" };

/** How far below the header the top edge reaches, in px: where the page is sharp again (the app's ~44). */
export const EDGE_REACH = 44;
/** The page's ground at a share of its strength. */
const ground = (share: number) => `color-mix(in srgb, var(--color-background) ${share}%, transparent)`;
const mask = (image: string): React.CSSProperties => ({ maskImage: image, WebkitMaskImage: image });

/**
 * The scroll edges of the Claude app (owner 2026-12-10: "the smooth blurred background", then "the blur
 * is different and starts way lower and smoother"), as measured on its screenshots:
 *
 * - `bottom`: the gap under the docked field. Nothing above the field: the app's text stays at full
 *   strength right up to the field's edge, and what passes under the field is the field's own light
 *   glass (thread-field.tsx). In the gap the page shows faint and a little soft (the app's text there is
 *   at about a fifth of its contrast): a light blur and the ground at 70%. The caller places it: the
 *   gap's strip, under the field, the dock's width.
 * - `top`: under the phone's header. The page dims and blurs toward the top: under the header's foot
 *   (`foot`, a CSS length) and ~32 below it the page is about a quarter dimmer, slightly blurred (the
 *   app's text there, ~75%), deeper and more blurred above, and sharp again {@link EDGE_REACH} below. Three
 *   layers: the dim, the soft blur and the deep one, each masked; Safari draws a masked backdrop blur
 *   as a smooth ramp (checked in the iOS 26.2 simulator). The caller places it: fixed, from the top to
 *   `foot` + {@link EDGE_REACH}.
 *
 * Its box must lie inside the floating part it belongs to (or be that part): Safari blurs a backdrop
 * only inside the box of a fixed or sticky ancestor and draws what hangs out of it unblurred, which cut
 * the text in a hard line (simulator). Takes no taps.
 */
export function ScrollEdge({
  side,
  foot = "0px",
  className,
  style,
}: {
  side: "top" | "bottom";
  /** `top` only: where the header ends, from the edge's top (a CSS length). */
  foot?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (side === "bottom") {
    return (
      <div
        aria-hidden
        data-part="edge-bottom"
        className={cn("pointer-events-none", className)}
        style={{ ...EDGE_BLUR_SOFT, background: ground(70), ...style }}
      />
    );
  }
  // The app's profile, measured below its header: about a quarter dimmer down to ~32 under the header's
  // foot, clear by ~44; the deep blur only in the header's upper half (between its pieces of glass).
  const at = (px: number) => `calc(${foot} + ${px}px)`;
  return (
    <div aria-hidden data-part="edge-top" className={cn("pointer-events-none", className)} style={style}>
      <div
        className="absolute inset-0"
        style={{
          // From the page's top edge (Safari's bar above it), where the page goes into the ground, to clear.
          background: `linear-gradient(to bottom, ${ground(70)}, ${ground(30)} calc((${foot}) * 0.5), ${ground(22)} ${foot}, ${ground(12)} ${at(24)}, transparent ${at(EDGE_REACH)})`,
        }}
      />
      <div
        className="absolute inset-0"
        style={{ ...EDGE_BLUR_SOFT, ...mask(`linear-gradient(to bottom, black ${foot}, transparent ${at(36)})`) }}
      />
      <div
        className="absolute inset-0"
        style={{ ...EDGE_BLUR_DEEP, ...mask(`linear-gradient(to bottom, black, transparent calc((${foot}) * 0.5))`) }}
      />
    </div>
  );
}
