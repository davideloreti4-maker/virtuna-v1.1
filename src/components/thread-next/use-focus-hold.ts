"use client";

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

/**
 * The rule for a part that takes focus as a place, not a control (the sheet's heading, Your audience, a
 * pack's footer, a script's opening slot): it shows no ring. Inline, because the app-wide
 * `:focus-visible` outline in globals.css is unlayered and beats an `outline-none` utility.
 */
export const NO_RING: CSSProperties = { outline: "none" };

/**
 * Focus that stays put when the pressed control leaves (final review F1). A press that starts a test
 * takes its own control away (a row's Test pill becomes "Waiting", "Test all" the progress line, "Test
 * the opening" the running slot, "Test on your audience" the ring), and the browser drops focus to the
 * page with it: a keyboard user is thrown back to the top.
 *
 * `hold(target)`, called at the press before the test is asked for, remembers what had focus. On the
 * commit that follows, if that element has left the page and focus fell to the page with it, `target()`
 * takes it (without scrolling): a part of the card that stays. Focus that went anywhere else is left
 * alone. The hold makes that commit itself, so a press the queue refuses (its control stays) clears it
 * at once: it is never left behind to take focus from wherever the creator has moved on to.
 */
export function useFocusHold(): (target: () => HTMLElement | null) => void {
  const held = useRef<{ from: Element; target: () => HTMLElement | null } | null>(null);
  const [press, setPress] = useState(0);

  useLayoutEffect(() => {
    const hold = held.current;
    if (!hold) return;
    held.current = null;
    const now = document.activeElement;
    const fell = !now || now === document.body || now === hold.from;
    if (hold.from.isConnected || !fell) return;
    hold.target()?.focus({ preventScroll: true });
  }, [press]);

  return useCallback((target: () => HTMLElement | null) => {
    const from = document.activeElement;
    // Nothing had focus (a tap that does not focus a button, as Safari's): there is nothing to keep.
    if (!from || from === document.body) return;
    held.current = { from, target };
    setPress((n) => n + 1);
  }, []);
}
