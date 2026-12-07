"use client";

import { useEffect, useRef } from "react";

import styles from "./landing.module.css";
import { count, short } from "./scale";

const FORMAT = { count, short } as const;
/** The run: from a little under the figure up to it, easing out. Not a live counter: it ends on the counted figure. */
const FROM = 0.9;
const MS = 1400;

/**
 * A figure that counts up to its value once when the page opens (scale.ts holds the value). The server writes the
 * final figure, so it is right before any script and for a screen reader (the moving copy is hidden from it); with
 * reduced motion it does not move. Tabular figures keep the line still while it runs (the run starts nine tenths of
 * the way there, and never with fewer digits than the figure has).
 */
export function CountUp({ value, kind }: { value: number; kind: keyof typeof FORMAT }) {
  const moving = useRef<HTMLSpanElement>(null);
  const fmt = FORMAT[kind];
  const final = fmt(value);

  useEffect(() => {
    const el = moving.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    /* never from fewer digits than the figure has (10,283,914 runs up from 10,000,000), so the line keeps its width */
    const from = Math.max(value * FROM, Math.pow(10, String(Math.round(value)).length - 1));
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / MS);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(from + (value - from) * eased));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      el.textContent = fmt(value);
    };
  }, [value, fmt]);

  return (
    <b className={styles.figure}>
      <span className={styles.vh}>{final}</span>
      <span ref={moving} aria-hidden="true">
        {final}
      </span>
    </b>
  );
}
