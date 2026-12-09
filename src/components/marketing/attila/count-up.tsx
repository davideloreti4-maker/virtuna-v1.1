"use client";

import { useEffect, useRef } from "react";

import styles from "./landing.module.css";
import { isPaused } from "./pause";
import { count, datasetAt, SCALE } from "./scale";

/** The run when the page opens: up to the figure now, easing out. */
const RUN_MS = 2400;
/** How often the figure checks the clock once the run is over (it changes once every DATASET_TICK_MS). */
const CHECK_MS = 1000;
/** One character of the moving copy, and a digit rolling in on a live tick (landing.module.css). */
const GLYPH = styles.glyph!;
const ROLL = styles.roll!;

/** The highest round figure under `v` with as many digits (10,313,914 → 10,000,000), so the line keeps its width. */
export function runFrom(v: number): number {
  const p = Math.pow(10, String(Math.floor(v)).length - 1);
  return Math.floor(v / p) * p;
}

/**
 * Writes `text` into the moving copy, one span per character. The first write (or one of another length) builds the
 * spans and marks the copy `data-cells`, so the characters paint themselves; after that only the characters that
 * changed are touched. With `roll` each of them rolls in; the rest, commas too, stay as they are.
 */
function paint(el: HTMLElement, text: string, roll: boolean) {
  const cells = el.children;
  if (!el.hasAttribute("data-cells") || cells.length !== text.length) {
    el.replaceChildren(
      ...Array.from(text, (c) => {
        const s = document.createElement("span");
        s.className = GLYPH;
        s.textContent = c;
        return s;
      }),
    );
    el.setAttribute("data-cells", "");
    return;
  }
  for (let i = 0; i < text.length; i++) {
    const cell = cells[i] as HTMLElement;
    if (cell.textContent === text[i]) continue;
    cell.textContent = text[i]!;
    if (!roll) continue;
    // restart the roll if this digit is still rolling from its last change
    cell.classList.remove(ROLL);
    void cell.offsetWidth;
    cell.classList.add(ROLL);
  }
}

/**
 * The dataset's live figure (the headline's until 2026-12-09, now the bar over the header's: top-bar.tsx): the owner's
 * dataset, growing at its real rate (scale.ts datasetAt).
 *
 * The server writes the counted figure (10,283,914), so the number is true before any script and never more than the
 * real one; a reader hears that figure once (the moving copy is hidden from them). Once the page runs it counts up to
 * the figure now over 2.4 s, then grows by one whenever the dataset does, up to `SCALE.datasetMaxDays` (90 days) after
 * the count, where it holds until someone recounts. A hidden tab or the page's pause control (pause.ts, the store the
 * hero film and the band read too) stops it, and it catches up on return. With reduced motion it is set once to the
 * figure now and stays.
 *
 * It is the hero's one accent (owner 2026-12-07): a coral gradient lit from above, clipped to the glyphs
 * (landing.module.css `.figure`). The script writes the moving copy one span per character, each painting itself; on a
 * live tick only the digits that changed roll in, up from under the line while they fade in. The opening run writes
 * plainly every frame and never rolls; reduced motion never rolls.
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
    const write = (n: number, roll = false) => {
      if (n === shown) return;
      shown = n;
      paint(el, count(n), roll);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      write(datasetAt(Date.now()));
      return;
    }
    const rolled = (e: AnimationEvent) => (e.target as Element).classList.remove(ROLL);
    el.addEventListener("animationend", rolled);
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
        if (!document.hidden && !isPaused()) write(datasetAt(Date.now()), true);
      }, CHECK_MS);
    };
    raf = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(raf);
      if (check) clearInterval(check);
      el.removeEventListener("animationend", rolled);
    };
  }, []);

  return (
    <b className={styles.figure}>
      <span className={styles.vh}>{counted}</span>
      <span ref={moving} className={styles.live} aria-hidden="true">
        {counted}
      </span>
    </b>
  );
}
