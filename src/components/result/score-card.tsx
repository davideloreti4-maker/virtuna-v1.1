"use client";

import { Card } from "@/components/ui/card";
import { timecode } from "@/lib/result/format";
import type { Margin, VideoModel } from "@/lib/result/types";
import { Figure, HEADING } from "./engagement-panel";

const percent = (n: number) => `${n}%`;

/** A margin as its two ends in the figure's own format; null when there is none or the ends read the same. */
function ends(margin: Margin | null, show: (n: number) => string): readonly [string, string] | null {
  if (!margin) return null;
  const low = show(margin.low);
  const high = show(margin.high);
  return low === high ? null : [low, high];
}

/** The note under a figure: "83% to 87%". */
const range = (margin: Margin | null, show: (n: number) => string): string | null => {
  const e = ends(margin, show);
  return e && `${e[0]} to ${e[1]}`;
};

/**
 * The score and its breakdown (owner 2026-12-06): the share of the simulated audience that watches
 * to the end, the page's one number (`headlineOf`), and under it where that line stands after the
 * hook, halfway and at the end, the average watch, and the scene that loses the most.
 *
 * Every number comes from the stored audience; none is graded. A run simulates the audience several
 * times and shows each viewer's middle result, so every number carries how far those simulations lie
 * apart: one line under the score, and a quiet note under each figure that moved. A row from before
 * the audience was simulated more than once says so and has no range.
 *
 * Ink only: no accent, no bar. The line it reads from is drawn right above it.
 */
export function ScoreCard({ model }: { model: VideoModel }) {
  const { breakdown: b, headline, clipS } = model;
  const apart = ends(b.end.margin, percent);
  const margin =
    b.plays < 2
      ? "Simulated once, so there is no range."
      : apart
        ? `Simulated ${b.plays} times: between ${apart[0]} and ${apart[1]}.`
        : `Simulated ${b.plays} times: ${percent(b.end.value)} every time.`;
  const most = b.mostLeave;
  return (
    <Card data-result="score-card" className="px-[18px] pb-[14px] pt-1.5 md:px-[22px] md:pt-2">
      <h2 className={HEADING}>Score</h2>
      <p data-part="score" className="flex items-baseline gap-2 pt-1">
        <span data-part="score-number" className="text-3xl font-bold leading-[34px] tracking-[-0.04em] text-foreground tabular-nums">
          {percent(headline.value)}
        </span>{" "}
        <span className="text-ui text-foreground-secondary">{headline.label}</span>
      </p>
      <p data-part="score-margin" className="pb-2 pt-0.5 text-ui text-foreground-secondary tabular-nums">
        {margin}
      </p>
      <dl className="border-t border-border">
        {b.hook && <Figure name={`Hook · ${timecode(b.hookS)}`} value={percent(b.hook.value)} note={range(b.hook.margin, percent)} />}
        <Figure name={`Middle · ${timecode(b.middleS)}`} value={percent(b.middle.value)} note={range(b.middle.margin, percent)} />
        <Figure name={`End · ${timecode(clipS)}`} value={percent(b.end.value)} note={range(b.end.margin, percent)} />
        <Figure
          name="Average watch"
          value={timecode(b.avgWatchS.value)}
          suffix={`of ${timecode(clipS)}`}
          note={range(b.avgWatchS.margin, timecode)}
        />
        {most ? (
          <Figure
            name="Most leave"
            value={`${timecode(most.t0)} to ${timecode(most.t1)}`}
            note={most.agree === null ? `${most.lost}% leave here` : `${most.lost}% leave here, ${most.agree} of ${b.plays} times`}
            last
          />
        ) : (
          <Figure name="Most leave" value="Nobody leaves" last />
        )}
      </dl>
    </Card>
  );
}
