"use client";

import { useId } from "react";

import { AudienceRing } from "@/components/result/audience-ring";
import { equalRing } from "@/components/result/running-ring";
import { AUDIENCE_RING } from "@/lib/audience-next/audience-model";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import type { WedgeLook } from "@/lib/result/ring-layout";

const W = V3_WORDS.locked.example;

/**
 * The app's ring (ten equal wedges of the 1,000 viewers) as the v6 boards draw the Example: seven still watching in
 * ink, three gone in the app's "who left" coral (`tone="coral"`: `--color-below`), "a third have left by 0:03".
 */
const LEFT_WEDGES = 3;
const { layout: RING } = equalRing(10, AUDIENCE_RING.r1, AUDIENCE_RING.R, 1000);
const LOOKS: readonly WedgeLook[] = RING.wedges.map((w, i) =>
  i < RING.wedges.length - LEFT_WEDGES ? { on: w.dots.length, coral: false, outline: false } : { on: 0, coral: true, outline: false },
);

/**
 * "What a Test shows you · Example" (owner: keep the examples, labelled). Illustrative, not a recorded run, and
 * labelled so. The ring is drawn at its own 286 layout and sized by its box (96 px, 128 px on a wide window).
 */
export function ExampleResult() {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id={titleId} className="text-subhead font-bold text-foreground">
          {W.label}
        </h2>
        <span className="text-label font-[560] text-foreground-secondary">{W.tag}</span>
      </div>
      <p className="mt-1 hidden text-meta text-foreground-secondary lg:block">{W.desktopLine}</p>
      <div className="mt-3 flex flex-1 items-center gap-4 rounded-3xl bg-surface p-4 shadow-[var(--shadow-rest)] lg:gap-6 lg:p-6">
        <div className="relative size-24 shrink-0 lg:size-32 [&_svg]:size-full">
          <AudienceRing layout={RING} looks={LOOKS} tone="coral" />
          <span aria-hidden className="absolute inset-0 flex items-center justify-center text-ui font-bold tabular-nums text-foreground lg:text-title">
            {W.at}
          </span>
        </div>
        <div className="flex min-w-0 flex-col">
          <p className="text-title font-[640] text-foreground">{W.title}</p>
          <p className="mt-1 text-meta text-foreground-secondary">{W.line}</p>
          <p className="mt-2 text-meta text-foreground">{W.fix}</p>
        </div>
      </div>
    </section>
  );
}
