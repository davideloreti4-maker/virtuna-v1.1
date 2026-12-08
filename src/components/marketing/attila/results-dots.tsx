"use client";

import { useCallback, useEffect, useState } from "react";

import x from "./sections.module.css";

/**
 * The dots under the results' row (results.tsx): which card is the one in front. They follow the swipe and do nothing
 * else: no button, no motion of their own (owner 2026-12-08: swipe only). Hidden from readers (each card says "2 of 3").
 * Mounted after the row; from 1024 px, where every card stands in view, the stylesheet hides them.
 */
export function ResultsDots({ n }: { n: number }) {
  const [on, setOn] = useState(0);
  const [row, setRow] = useState<HTMLElement | null>(null);
  const attach = useCallback((el: HTMLDivElement | null) => {
    const prev = el?.previousElementSibling;
    setRow(prev instanceof HTMLElement ? prev : null);
  }, []);
  useEffect(() => {
    if (!row) return;
    const cards = [...row.children] as HTMLElement[];
    const read = () => {
      const mid = row.scrollLeft + row.clientWidth * 0.4;
      let best = 0;
      cards.forEach((c, i) => {
        if (c.offsetLeft <= mid) best = i;
      });
      setOn(best);
    };
    read();
    row.addEventListener("scroll", read, { passive: true });
    return () => row.removeEventListener("scroll", read);
  }, [row]);
  return (
    <div ref={attach} className={x.dots} aria-hidden="true" data-dots="">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} data-on={i === on ? "" : undefined} />
      ))}
    </div>
  );
}
