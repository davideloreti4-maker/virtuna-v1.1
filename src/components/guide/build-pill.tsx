"use client";

import * as React from "react";
import { useEffect, useState } from "react";

import { GUIDE_WORDS, elapsedWords, pillLabel } from "@/lib/guide/guide-words";

/** The build's progress while the creator looks around: "Viewers 1:12" (elapsed, the only honest number). */
export function BuildPill({ startedAt, onOpen }: { startedAt: number | null; onOpen(): void }): React.JSX.Element {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = startedAt === null ? 0 : now - startedAt;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={pillLabel(elapsed)}
      className="pointer-events-auto inline-flex h-9 items-center gap-2 self-start rounded-full bg-surface px-3.5 text-meta font-[620] text-foreground shadow-[var(--shadow-float)] md:self-end"
    >
      <span aria-hidden className="size-2 rounded-full bg-foreground motion-safe:animate-pulse" />
      {GUIDE_WORDS.pill}
      <span className="tabular-nums text-foreground-secondary">{elapsedWords(elapsed)}</span>
    </button>
  );
}
