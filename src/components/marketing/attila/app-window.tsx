"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { usePaused } from "./pause";
import { createViewers } from "./platform/panels/audience-engine";
import { createSteal, type WindowEngine } from "./steal/steal-engine";
import { usePrefersReducedMotion, useInView } from "./use-in-view";

/* each window's screens: their own chunk, fetched when the window comes near */
const SCREENS = {
  steal: { Screens: lazy(() => import("./steal/steal-screens")), create: createSteal },
  viewers: { Screens: lazy(() => import("./platform/panels/viewers-screen")), create: createViewers },
} as const;
export type WindowName = keyof typeof SCREENS;

/**
 * Plays one of the page's app windows below the hero (section 1's steal story, section 2's Audience page). The server
 * draws the window empty (`[data-app-window]`, the app's ground, labelled for screen readers); its screens are drawn
 * in the browser only, a screen before the window comes into view, so they cost the first paint nothing. Then the
 * window plays while it is on screen and the page is not paused (pause.ts), from its start each time it comes back.
 * With reduced motion the screens come at once and hold their final frame. Mounted as the window's previous sibling.
 */
export function AppWindowPlayer({ which }: { which: WindowName }) {
  const { Screens, create } = SCREENS[which];
  const winRef = useRef<HTMLElement | null>(null);
  const [win, setWin] = useState<HTMLElement | null>(null);
  const attach = useCallback((a: HTMLSpanElement | null) => {
    const next = a?.nextElementSibling;
    winRef.current = next instanceof HTMLElement && next.hasAttribute("data-app-window") ? next : null;
    setWin(winRef.current);
  }, []);
  const reduced = usePrefersReducedMotion();
  const inView = useInView(winRef, "0px 0px -25% 0px");
  const near = useInView(winRef, "100% 0px 100% 0px");
  const paused = usePaused();
  const engine = useRef<WindowEngine | null>(null);
  const wasOut = useRef(true);
  const [drawn, setDrawn] = useState(false);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (near || (reduced && win)) setDrawn(true);
  }, [near, reduced, win]);

  useEffect(() => {
    const w = winRef.current;
    if (!w || !ready) return;
    const e = create(w);
    if (reduced) e.finalFrame();
    engine.current = e;
    wasOut.current = true;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, [create, reduced, ready]);

  useEffect(() => {
    const e = engine.current;
    if (!e || reduced) return;
    if (inView && !paused) {
      if (wasOut.current) e.restart();
      wasOut.current = false;
      e.play();
    } else {
      e.pause();
      if (!inView) wasOut.current = true;
    }
  }, [inView, paused, reduced, ready]);

  return (
    <>
      <span ref={attach} hidden data-window-anchor="" />
      {drawn &&
        win &&
        createPortal(
          <Suspense fallback={null}>
            <Screens onReady={onReady} />
          </Suspense>,
          win,
        )}
    </>
  );
}
