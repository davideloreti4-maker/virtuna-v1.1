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
        // The glyph in the glass ink (warm grey in dark, as the Claude app's); the ink elsewhere.
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[color:var(--color-glass-ink,var(--color-foreground))] [&_svg]:size-[22px]",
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
/** The faint blur where the app's text is only a little soft and still reads (owner 2026-12-10, measured: under
 *  its header's pieces and just above its field, about a third of the text's sharpness kept; 2px kept a tenth). */
export const EDGE_BLUR_FAINT: React.CSSProperties = { backdropFilter: "blur(0.75px)", WebkitBackdropFilter: "blur(0.75px)" };
/** Between the soft and the faint blur, under the header (owner 2026-12-10, "on the header it seems slightly smoother
 *  on claude"): with only 2px and 0.75px the page stepped from soft to nearly sharp within 12px under the pills. */
export const EDGE_BLUR_MID: React.CSSProperties = { backdropFilter: "blur(1.25px)", WebkitBackdropFilter: "blur(1.25px)" };

/** How far below the header the top edge reaches, in px: where the page is sharp again (the app's third line
 *  under the header is sharp, ~58 below it, measured on its 9:09 screenshot; 44 until the owner found the app's
 *  "slightly smoother", 2026-12-10). */
export const EDGE_REACH = 50;
/** How far above the docked field the bottom edge begins, in px: the app's line just above its field is
 *  already a little dim and soft, the one above that sharp (owner 2026-12-10, "the effect starts really
 *  light above the composer"). */
const EDGE_LEAD = 20;
/** How far above the docked field's foot the bottom edge begins, in px: behind the field, so the ramp never
 *  shows its start (it covers the field's rounded corners, where the page shows beside it). */
const EDGE_RISE = 30;
/** The page's ground at a share of its strength. */
const ground = (share: number) => `color-mix(in srgb, var(--color-background) ${share}%, transparent)`;
const mask = (image: string): React.CSSProperties => ({ maskImage: image, WebkitMaskImage: image });

/**
 * The scroll edges of the Claude app (owner 2026-12-10: "the smooth blurred background", then "the blur
 * is different and starts way lower and smoother"), as measured on its screenshots:
 *
 * - `bottom`: around the docked field (owner 2026-12-10: "claude has a bigger smooth transition, this is
 *   like a shade and it shows a clear line", then "the effect starts really light above the composer").
 *   Measured on the app's screenshots: the line just above its field at ~90% of its strength at its top
 *   and ~67% at the field's edge, a little soft, the line above that sharp; under the field the page
 *   is nearly gone (text right under it at ~15% of its contrast, none ~15pt lower). So, the full width:
 *   from nothing {@link EDGE_LEAD} above the field to the ground at 30% and a faint blur at the field's
 *   top, held behind the field (what shows through its own light glass), from {@link EDGE_RISE} above its
 *   foot to 75% at its foot (`foot`, the gap under it, a CSS length, where the blur deepens) and all of it
 *   at the page's foot.
 *   No hard line anywhere, beside the field's corners included. The caller places it from
 *   {@link EDGE_LEAD} above the field to the dock's foot, the dock's width, inside the dock's box.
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
  /** `top`: where the header ends, from the edge's top. `bottom`: the gap under the field, from the edge's
   *  bottom. A CSS length. */
  foot?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  if (side === "bottom") {
    const lead = `${EDGE_LEAD}px`;
    const fromFoot = (px: number) => `calc(100% - ${foot} - ${px}px)`;
    return (
      <div aria-hidden data-part="edge-bottom" className={cn("pointer-events-none", className)} style={style}>
        <div
          className="absolute inset-0"
          style={{ ...EDGE_BLUR_FAINT, ...mask(`linear-gradient(to bottom, transparent, black ${lead})`) }}
        />
        <div
          className="absolute inset-0"
          style={{ ...EDGE_BLUR_SOFT, ...mask(`linear-gradient(to bottom, transparent ${fromFoot(0)}, black)`) }}
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(to bottom, transparent, ${ground(30)} ${lead}, ${ground(30)} ${fromFoot(EDGE_RISE)}, ${ground(75)} ${fromFoot(0)}, ${ground(100)})`,
          }}
        />
      </div>
    );
  }
  // The app's profile, measured on its screenshots: the page fades into the status bar's strip, very dim and
  // blurred behind the header's pieces and on the line touching them, ~60-80% and a little soft 20-40 under
  // them, sharp again by EDGE_REACH. Smoother since the owner's "slightly smoother on claude" (2026-12-10): the
  // dim eases out over the whole reach instead of dropping by two thirds in the first 20, and the blur steps
  // down through four overlapping layers (6, 2, 1.25, 0.75), each fading over 20-36px, so no layer's end shows.
  const at = (px: number) => `calc(${foot} + ${px}px)`;
  return (
    <div aria-hidden data-part="edge-top" className={cn("pointer-events-none", className)} style={style}>
      <div
        className="absolute inset-0"
        style={{
          // From the page's top edge, where the page is all ground (owner 2026-12-10: at 70% there the text
          // was cut in a hard line against Safari's flat status-bar strip, the app's fades into it), dim behind
          // the header's pieces, under half on the line touching them, easing out to clear by EDGE_REACH.
          background: `linear-gradient(to bottom, ${ground(100)}, ${ground(80)} calc((${foot}) * 0.5), ${ground(45)} ${foot}, ${ground(30)} ${at(10)}, ${ground(17)} ${at(20)}, ${ground(8)} ${at(30)}, ${ground(3)} ${at(40)}, transparent ${at(EDGE_REACH)})`,
        }}
      />
      <div
        className="absolute inset-0"
        style={{ ...EDGE_BLUR_FAINT, ...mask(`linear-gradient(to bottom, black ${at(10)}, transparent ${at(EDGE_REACH - 2)})`) }}
      />
      <div
        className="absolute inset-0"
        style={{ ...EDGE_BLUR_MID, ...mask(`linear-gradient(to bottom, black ${foot}, transparent ${at(30)})`) }}
      />
      <div
        className="absolute inset-0"
        style={{ ...EDGE_BLUR_SOFT, ...mask(`linear-gradient(to bottom, black calc(${foot} - 10px), transparent ${at(16)})`) }}
      />
      <div
        className="absolute inset-0"
        style={{ ...EDGE_BLUR_DEEP, ...mask(`linear-gradient(to bottom, black calc((${foot}) * 0.4), transparent calc((${foot}) * 0.9))`) }}
      />
    </div>
  );
}
