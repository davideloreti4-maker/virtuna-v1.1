"use client";

import { Card } from "@/components/ui/card";
import { scoreOf } from "@/lib/result/score";
import type { VideoModel } from "@/lib/result/types";
import { Bar, HEADING } from "./engagement-panel";

/**
 * The score and its breakdown, from the simulated audience (owner 2026-12-07): one number out of 100,
 * then six rows, each 0 to 100 with its bar: Hook, Hold, Finish, Shares, Saves, Comments. The score is
 * their plain average (`scoreOf`). Ink only: no accent.
 */
export function ScoreCard({ model }: { model: VideoModel }) {
  const score = scoreOf(model);
  return (
    <Card data-result="score-card" className="px-[18px] pb-[18px] pt-1.5 md:px-[22px] md:pt-2">
      <h2 className={HEADING}>Score</h2>
      <p data-part="score" className="flex items-baseline gap-1.5 pt-1">
        <span data-part="score-number" className="text-figure font-bold tracking-[-0.04em] text-foreground tabular-nums">
          {score.value}
        </span>
        <span className="text-title font-[640] text-foreground-secondary">/100</span>
      </p>
      <dl data-part="breakdown" className="mt-3 flex flex-col gap-3 border-t border-border pt-4">
        {score.rows.map((row) => (
          <div key={row.id} data-part="breakdown-row" data-row={row.id} className="grid grid-cols-[88px_1fr_32px] items-center gap-3">
            <dt className="text-ui text-foreground">{row.label}</dt>
            <dd>
              <Bar pct={row.value} kind="score" />
            </dd>
            <dd data-part="row-value" className="text-right text-ui font-[640] text-foreground tabular-nums">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
