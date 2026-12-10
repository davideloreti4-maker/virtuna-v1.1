"use client";

import { BAR_ROOM, PHONE_BAND } from "./band";

/** -0.02em, inline: as an <h1> the app-wide `h1 { letter-spacing: -0.02em }` in globals.css (unlayered)
 *  would beat a tracking utility anyway; stated so the title does not depend on it. */
const TITLE_TRACKING: React.CSSProperties = { letterSpacing: "-0.02em" };

/**
 * A place's top bar on a phone, the Claude iOS app's (owner 2026-12-10, "regarding other pages adopt the
 * same top nav as claude"; measured on its Artifacts screen): a 44 round glass menu button 20 from the left,
 * the place's name in the middle as plain text (17 semibold, no pill: that is a pushed screen's title), and
 * the place's own action at the right, 20 from the edge. Nothing behind them: the page scrolls under the
 * pieces, dimmed and blurred by the shell's top scroll edge. Fixed in the band <main> keeps free (`PHONE_BAND`
 * below the safe area, its row `BAR_ROOM` under the band's top), as the pushed header's band; `data-part="band"` so it
 * follows Safari's pan of the page for a keyboard as that one does (globals.css). Phone only.
 *
 * `leading`: the menu's glass button (`MenuButton variant="lines"`), in the `data-part="opener"` slot. `trailing`: a 44 glass control or a
 * glass pill of them; none: the side stays empty. No `title`: no words in the middle (Home, where the
 * greeting is the heading). `titleAs="div"` where the page keeps its own <h1> (visually hidden on a phone):
 * the bar's words are then not read a second time.
 */
export function PlaceTopBar({
  leading,
  title,
  trailing,
  titleAs: Title = "h1",
}: {
  leading?: React.ReactNode;
  title?: string;
  trailing?: React.ReactNode;
  titleAs?: "h1" | "div";
}): React.JSX.Element {
  return (
    <div
      data-part="band"
      data-place-bar=""
      className="pointer-events-none fixed inset-x-0 top-0 z-[var(--z-sidebar)] flex flex-col px-5 md:hidden [&_button]:pointer-events-auto"
      style={{
        height: `calc(env(safe-area-inset-top) + ${PHONE_BAND}px)`,
        paddingTop: `calc(env(safe-area-inset-top) + ${BAR_ROOM}px)`,
      }}
    >
      <div className="flex h-11 items-center gap-3">
        <div className="flex min-w-11 shrink-0">
          {leading && (
            <span data-part="opener" className="flex">
              {leading}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 justify-center">
          {title && (
            <Title aria-hidden={Title === "div" || undefined} style={TITLE_TRACKING} className="truncate text-center text-[17px] font-[600] leading-[22px] text-foreground">
              {title}
            </Title>
          )}
        </div>
        <div className="flex min-w-11 shrink-0 justify-end">{trailing}</div>
      </div>
    </div>
  );
}
