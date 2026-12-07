"use client";

import { Card } from "@/components/ui/card";
import { scoreOf, type ScoreRow } from "@/lib/result/score";
import type { VideoModel } from "@/lib/result/types";
import { Bar, HEADING } from "./engagement-panel";
import { Moment } from "./moment";
import type { PanelId } from "./panel-switch";

/** Each group of rows and the tab below that explains it. */
const GROUPS: ReadonlyArray<{ id: ScoreRow["group"]; title: string; link: string; panel: PanelId }> = [
  { id: "watching", title: "Watching", link: "Who left", panel: "audience" },
  { id: "actions", title: "Actions", link: "What they do", panel: "engagement" },
];

/** A group's heading, and the link that opens its tab (none when the page gives no way to open one). */
function GroupHead({ title, link, onOpen }: { title: string; link: string; onOpen?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-label font-[560] text-foreground-secondary">{title}</h3>
      {onOpen && (
        <button
          type="button"
          data-part="open-tab"
          onClick={onOpen}
          className="tap-44 -mr-1 flex items-center gap-0.5 rounded-lg px-1 text-label font-[560] text-foreground-secondary hover:text-foreground"
        >
          {link}
          <svg viewBox="0 0 16 16" aria-hidden className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3.5 10.5 8 6 12.5" />
          </svg>
        </button>
      )}
    </div>
  );
}

/**
 * The score, the sentence and the breakdown (owner 2026-12-07, "score leads, tabs explain"): the score
 * out of 100, the page's sentence (`Moment`: with its scene's frame when it names one), then the six
 * rows in two groups. Watching (Hook, Watch time, Finish) opens the Audience tab, Actions (Shares,
 * Saves, Comments) opens Engagement: each tab is the detail of its group. The score is the plain
 * average of the rows (`scoreOf`). Ink only: no accent.
 *
 * `bare`: without its own card, for the wide window's first card, where the sentence used to stand alone.
 */
export function ScoreCard({ model, onOpen, bare = false }: { model: VideoModel; onOpen?: (panel: PanelId) => void; bare?: boolean }) {
  const score = scoreOf(model);
  const body = (
    <>
      <h2 className={bare ? "text-label font-[560] text-foreground-secondary" : HEADING}>Score</h2>
      <p data-part="score" className="flex items-baseline gap-1.5 pt-1">
        <span data-part="score-number" className="text-figure font-bold tracking-[-0.04em] text-foreground tabular-nums">
          {score.value}
        </span>
        <span className="text-title font-[640] text-foreground-secondary">/100</span>
      </p>
      <div data-part="sentence" className="mt-2">
        <Moment model={model} />
      </div>
      {GROUPS.map((group) => {
        const rows = score.rows.filter((r) => r.group === group.id);
        if (rows.length === 0) return null;
        return (
          <section key={group.id} data-part="score-group" data-group={group.id} className="mt-4 border-t border-border pt-3">
            <GroupHead title={group.title} link={group.link} onOpen={onOpen && (() => onOpen(group.panel))} />
            <dl className="mt-2 flex flex-col gap-3">
              {rows.map((row) => (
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
          </section>
        );
      })}
    </>
  );
  return bare ? (
    <div data-result="score-card" className="w-full">
      {body}
    </div>
  ) : (
    <Card data-result="score-card" className="px-[18px] pb-[18px] pt-1.5 md:px-[22px] md:pt-2">
      {body}
    </Card>
  );
}
