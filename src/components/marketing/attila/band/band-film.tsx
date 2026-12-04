"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { usePaused } from "../pause";
import { PauseControl } from "../pause-control";
import { usePrefersReducedMotion, useInView } from "../use-in-view";
import { type Band, createBand } from "./band-engine";
import { START_MARGIN } from "./band-script";
import b from "./band.module.css";

/**
 * The band's client part, mounted beside the comparison's server markup (its final frame). The engine shows the start
 * at once; the band plays once, from when the comparison's top passes 65% of the screen, holds while it is off screen or
 * the page is paused (pause.ts), and stays at its end. Its pause control (keyboard only, above the comparison's
 * top-right corner) is there only while the band can still move, or while it has focus: one focused at the end stays
 * until focus leaves it, so focus never drops to the page. With reduced motion: the final frame, no control.
 */
export function BandFilm() {
  const rootRef = useRef<HTMLElement | null>(null);
  /* the comparison is the server's markup beside this anchor: found once, when the anchor mounts */
  const attach = useCallback((a: HTMLSpanElement | null) => {
    rootRef.current = a?.parentElement?.querySelector<HTMLElement>("[data-band]") ?? null;
  }, []);
  const reduced = usePrefersReducedMotion();
  const reached = useInView(rootRef, START_MARGIN);
  const onScreen = useInView(rootRef);
  const paused = usePaused();
  const [ended, setEnded] = useState(false);
  const [focused, setFocused] = useState(false);
  const band = useRef<Band | null>(null);
  const started = useRef(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const e = createBand(root, { onEnd: () => setEnded(true) });
    if (reduced) e.finalFrame();
    band.current = e;
    return () => {
      e.destroy();
      band.current = null;
    };
  }, [reduced]);

  useEffect(() => {
    const e = band.current;
    if (!e || reduced) return;
    if (reached) started.current = true;
    if (started.current && onScreen && !paused) e.play();
    else e.pause();
  }, [reached, onScreen, paused, reduced]);

  return (
    <>
      <span ref={attach} hidden data-band-anchor="" />
      {(!ended || focused) && <PauseControl className={b.pz} onFocusChange={setFocused} />}
    </>
  );
}
