import type { ReactNode } from "react";

/** The global `h2 { letter-spacing: -0.02em }` and the app's focus outline are unlayered and beat a utility: set
 *  inline. The title takes the focus by script and is not a control, so it draws no outline. */
const TITLE_STYLE = { letterSpacing: "-0.01em", outline: "none" } as const;

/**
 * A card's lead takes the focus as the card mounts (its title; the action of a card with none), so a screen reader
 * reads the new card and the keyboard starts in it. Without it, the focused button of the card before unmounts
 * and Radix's focus scope parks the focus on the dialog itself. Runs as the element attaches, before the focus
 * scope's own mount focus, which then leaves it there.
 */
export function focusOnMount(el: HTMLElement | null): void {
  el?.focus();
}

/** A funnel card's heading: 22 / 640, Inter, the ink of the page; focused as its card mounts. */
export function CardTitle({ children }: { children: ReactNode }) {
  return (
    <h2 ref={focusOnMount} tabIndex={-1} className="text-[22px] font-[640] leading-[28px] text-foreground" style={TITLE_STYLE}>
      {children}
    </h2>
  );
}
