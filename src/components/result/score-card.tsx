"use client";

import { Card } from "@/components/ui/card";
import { timecode } from "@/lib/result/format";
import type { Margin, VideoModel } from "@/lib/result/types";
import { cn } from "@/lib/utils";
import { HEADING } from "./engagement-panel";
import { PlayGlyph } from "./player";
import { usePlayhead } from "./playhead";

const percent = (n: number) => `${n}%`;

/** A share's margin as "75–77%"; null when there is none or its ends are equal (shares are whole percents). */
const percentRange = (m: Margin | null) => (m && m.low !== m.high ? `${m.low}–${m.high}%` : null);

/** A time's margin as "0:07–0:09"; null when there is none or both ends read the same to the second. */
function timeRange(m: Margin | null): string | null {
  if (!m) return null;
  const [low, high] = [timecode(m.low), timecode(m.high)];
  return low === high ? null : `${low}–${high}`;
}

/**
 * One stat of the row: the figure, what it is, and, when the simulations disagreed on it, how far.
 * A `dl` group: the name comes first for a reader and is drawn under the figure. In a phone's narrow
 * column a name breaks before its time ("Still watching" / "at 0:03") and a range never breaks.
 */
function Stat({ value, name, varies }: { value: string; name: string; varies: string | null }) {
  return (
    <div data-part="stat" className="flex min-w-0 flex-col">
      <dt data-part="stat-name" className="order-2 pt-1 text-label font-[560] text-foreground-secondary">
        {name}
      </dt>
      <dd data-part="stat-value" className="order-1 text-heading font-bold tracking-[-0.03em] text-foreground tabular-nums">
        {value}
      </dd>
      {varies && (
        <dd data-part="stat-varies" className="order-3 text-label text-foreground-secondary tabular-nums">
          Varies <span className="whitespace-nowrap">{varies}</span>
        </dd>
      )}
    </div>
  );
}

/**
 * The score (owner 2026-12-06): the share of the simulated audience that watches to the end, and
 * what it is made of. Reworked 2026-12-07 (owner: "fix that card"):
 *
 * - The score once, with one plain line on how sure it is ("Same in all 3 simulations" / "Between
 *   65% and 80% across 3 simulations"). The old "End" row repeated it and is gone.
 * - A row of three stats, not a table: still watching after the hook, halfway, and the average watch.
 *   A stat the simulations disagreed on says "Varies 75–77%" under it; one they agreed on says nothing.
 * - Where most leave, as the card's one action: it plays the video from there.
 *
 * Every number comes from the stored audience; none is graded. Ink only: no accent, no bar.
 */
export function ScoreCard({ model }: { model: VideoModel }) {
  const { breakdown: b, headline, clipS } = model;
  const { playFrom } = usePlayhead();
  const score = b.end.margin;
  const sure =
    b.plays < 2 || !score
      ? "Simulated once, so there is no range"
      : score.low !== score.high
        ? `Between ${score.low}% and ${score.high}% across ${b.plays} simulations`
        : `Same in all ${b.plays} simulations`;
  const most = b.mostLeave;
  // Agreement is only worth saying when it is partial: all plays agreeing is what the reader assumes.
  const agree = most && most.agree !== null && most.agree < b.plays ? ` · in ${most.agree} of ${b.plays} simulations` : "";

  return (
    <Card data-result="score-card" className="px-[18px] pb-2 pt-1.5 md:px-[22px] md:pt-2">
      <h2 className={HEADING}>Score</h2>
      <p data-part="score" className="flex items-baseline gap-2 pt-0.5">
        <span data-part="score-number" className="text-3xl font-bold leading-[34px] tracking-[-0.04em] text-foreground tabular-nums">
          {percent(headline.value)}
        </span>{" "}
        <span className="text-ui text-foreground-secondary">{headline.label}</span>
      </p>
      <p data-part="score-margin" className="pt-1 text-meta text-foreground-secondary tabular-nums">
        {sure}
      </p>

      <dl data-part="stats" className={cn("mt-4 grid gap-x-3 border-t border-border pt-3.5", b.hook ? "grid-cols-3" : "grid-cols-2")}>
        {b.hook && (
          <Stat value={percent(b.hook.value)} name={`Still watching at\u00a0${timecode(b.hookS)}`} varies={percentRange(b.hook.margin)} />
        )}
        <Stat value={percent(b.middle.value)} name={`Still watching at\u00a0${timecode(b.middleS)}`} varies={percentRange(b.middle.margin)} />
        <Stat value={timecode(b.avgWatchS.value)} name={`Average watch of\u00a0${timecode(clipS)}`} varies={timeRange(b.avgWatchS.margin)} />
      </dl>

      <div className="mt-3.5 border-t border-border pt-1.5">
        {most ? (
          <button
            type="button"
            data-part="most-leave"
            onClick={() => playFrom(most.t0)}
            aria-label={`Play from ${timecode(most.t0)}, where most viewers leave`}
            className="-mx-2 flex w-[calc(100%+16px)] items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-hover active:bg-active"
          >
            <span className="min-w-0">
              <span data-part="most-leave-when" className="block text-ui font-[560] text-foreground tabular-nums">
                Most leave between {timecode(most.t0)} and {timecode(most.t1)}
              </span>
              <span data-part="most-leave-share" className="block text-meta text-foreground-secondary tabular-nums">
                {most.lost}% of viewers{agree}
              </span>
            </span>
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-sunken text-foreground">
              <PlayGlyph className="size-3.5" />
            </span>
          </button>
        ) : (
          <p data-part="most-leave-when" className="py-2 text-ui font-[560] text-foreground">
            Nobody leaves before the end
          </p>
        )}
      </div>
    </Card>
  );
}
