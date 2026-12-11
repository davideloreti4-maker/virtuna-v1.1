"use client";

import { cn } from "@/lib/utils";
import { GLASS, GLASS_FILL, GlassButton } from "./glass";
import { BackIcon } from "./icons";

/** -0.014em, inline: as an <h1> the app-wide `h1 { letter-spacing: -0.02em }` in globals.css
 *  (unlayered) would beat a tracking utility. */
const TITLE_TRACKING: React.CSSProperties = { letterSpacing: "-0.014em" };

/**
 * Pushed header (new look, spec §6.1; redrawn on the Claude app's header, owner 2026-12-09): 44 tall,
 * three pieces of glass floating over the page, no band behind them. Back at the left (a 44 round
 * glass button), the title in a glass pill in the middle (one line, truncated; the subtitle under it
 * when there is one), one trailing action at the right (the shell gives it a 44 round glass button
 * too). Used by every screen that is pushed on top of a place: a thread, a result, a video, settings.
 *
 * The pill fills the room between the two 44 sides, 12 from each, its words centred and truncated (owner
 * 2026-12-10, measured on the Claude app: its title pill spans the middle). Title 13 / 600 tracked
 * -0.014em, subtitle 11 / 400 at 75%, 1 under it (the app's "Remote Control" line). A screen with no title
 * (one that carries its own heading) shows no pill: an empty piece of glass would read as a control.
 *
 * Focus: the buttons keep the app-wide outside ring, not SHELL_FOCUS (the inset ring the sidebar rows
 * use): this header clips nothing.
 *
 * `titleAs="div"` where the screen below already has its own <h1>. The title's tracking is inline
 * (`TITLE_TRACKING`).
 *
 * `leading`: drawn in Back's place instead of Back, where there is nowhere to go back to (a chat not
 * opened from Library shows the menu there). Without it: Back, as before.
 */
export function PushedHeader({
  title,
  subtitle,
  onBack,
  leading,
  trailing,
  titleAs: Title = "h1",
  plain = false,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  /** Drawn in Back's place instead of Back: a 44 control (the menu's glass button). */
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  titleAs?: "h1" | "div";
  /** The Claude app's settings screens (owner 2026-12-10, measured on its Settings and Usage): the name as plain
   *  text in the middle, caps 12 (17 semibold, a place's bar's), no glass pill. Profile, Settings, Earn. */
  plain?: boolean;
}) {
  // The Claude app's (owner 2026-12-10, measured): title caps 9.5 (13 in Inter), semibold; subtitle caps 8
  // (11), #c2c2b8 on the pill (the text at 75%).
  const titleClass = plain
    ? "w-full truncate text-center text-[17px] font-[600] leading-[22px] text-foreground"
    : "w-full truncate text-center text-meta font-[600] leading-[1.25] text-foreground";
  const shown = Boolean(title || subtitle) && !plain;
  return (
    <header className="flex h-11 items-center gap-3">
      {leading ?? (
        <GlassButton aria-label="Back" onClick={onBack}>
          <BackIcon aria-hidden />
        </GlassButton>
      )}
      <div className="flex min-w-0 flex-1 justify-center">
        <div
          data-part="title-pill"
          style={shown ? GLASS : undefined}
          // It takes taps when drawn (the shell's band lets taps through around its parts).
          className={cn("flex h-11 w-full min-w-0 max-w-full flex-col items-center justify-center rounded-full px-5", shown && cn(GLASS_FILL, "pointer-events-auto"))}
        >
          <Title style={TITLE_TRACKING} className={titleClass}>
            {title}
          </Title>
          {subtitle && (
            <span className="mt-px w-full truncate text-center text-caption font-normal leading-[1.25] text-foreground/75">
              {subtitle}
            </span>
          )}
        </div>
      </div>
      <div className="flex size-11 shrink-0 justify-end">{trailing}</div>
    </header>
  );
}
