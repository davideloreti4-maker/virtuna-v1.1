"use client";

import { type RefObject, useEffect, useRef } from "react";

/** What every platform panel gets from the story: play now (its chapter is the one on stage while the story is on
    screen), and the visitor's reduced-motion setting. */
export type PanelProps = { active: boolean; reduced: boolean };

/** A panel's player, made on the panel's server markup. `finalFrame()` holds what reduced motion shows; `destroy()`
    puts the server markup back and leaves nothing scheduled (React's Strict Mode makes and destroys one in dev). */
export type PanelEngine = { play(): void; pause(): void; finalFrame(): void; destroy(): void };

/** The player when its markup is not there: nothing to move. */
export const NOOP_ENGINE: PanelEngine = { play() {}, pause() {}, finalFrame() {}, destroy() {} };

/**
 * Makes the panel's player on mount (again when the reduced-motion setting changes), plays it while `active`, pauses
 * it otherwise. With reduced motion it holds the final frame and never plays.
 */
export function usePanelEngine(ref: RefObject<HTMLElement | null>, create: (root: HTMLElement) => PanelEngine, { active, reduced }: PanelProps) {
  const engine = useRef<PanelEngine | null>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const e = create(root);
    if (reduced) e.finalFrame();
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, [ref, create, reduced]);
  useEffect(() => {
    const e = engine.current;
    if (!e || reduced) return;
    if (active) e.play();
    else e.pause();
  }, [active, reduced]);
}
