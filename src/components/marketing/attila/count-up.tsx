"use client";

import { useEffect, useRef } from "react";

import styles from "./landing.module.css";
import { count, datasetAt, SCALE } from "./scale";

/** The run when the page opens: up to the figure now, easing out. */
const RUN_MS = 2400;
/** How often the figure checks the clock once the run is over (it changes once every DATASET_TICK_MS). */
const CHECK_MS = 1000;

/** The highest round figure under `v` with as many digits (10,313,914 → 10,000,000), so the line keeps its width. */
export function runFrom(v: number): number {
  const p = Math.pow(10, String(Math.floor(v)).length - 1);
  return Math.floor(v / p) * p;
}

/**
 * The headline's live figure: the owner's dataset, growing at its real rate (scale.ts datasetAt).
 *
 * The server writes the counted figure (10,283,914), so the number is true before any script and never more than the
 * real one; a reader hears that figure once (the moving copy is hidden from them). Once the page runs it counts up to
 * the figure now over 2.4 s, then grows by one whenever the dataset does, for as long as the page is open. A hidden tab
 * stops it and it catches up on return. With reduced motion it is set once to the figure now and stays.
 *
 * It takes the headline's own type: `.figure` sets weight and tracking to inherit (a bare <b> renders "bolder", which
 * makes a 560 headline's number 900). Tabular figures keep the centred line still while digits change.
 */
export function DatasetCount() {
  const moving = useRef<HTMLSpanElement>(null);
  const counted = count(SCALE.dataset);

  useEffect(() => {
    const el = moving.current;
    if (!el) return;
    let shown = -1;
    const write = (n: number) => {
      if (n === shown) return;
      shown = n;
      el.textContent = count(n);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      write(datasetAt(Date.now()));
      return;
    }
    const target = datasetAt(Date.now());
    const from = runFrom(target);
    const t0 = performance.now();
    let raf = 0;
    let check: ReturnType<typeof setInterval> | undefined;
    const run = (now: number) => {
      const k = Math.min(1, (now - t0) / RUN_MS);
      write(Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) {
        raf = requestAnimationFrame(run);
        return;
      }
      check = setInterval(() => {
        if (!document.hidden) write(datasetAt(Date.now()));
      }, CHECK_MS);
    };
    raf = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(raf);
      if (check) clearInterval(check);
    };
  }, []);

  return (
    <b className={styles.figure}>
      <span className={styles.vh}>{counted}</span>
      <span ref={moving} aria-hidden="true">
        {counted}
      </span>
    </b>
  );
}
