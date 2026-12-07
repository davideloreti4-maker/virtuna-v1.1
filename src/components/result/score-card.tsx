"use client";

import { Card } from "@/components/ui/card";
import { scoreOf, type ScoreRow } from "@/lib/result/score";
import type { VideoModel } from "@/lib/result/types";
import { cn } from "@/lib/utils";
import { HEADING } from "./engagement-panel";
import { GROW_DELAY_MS, LAND, useLanding } from "./landing";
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
    <div className="flex h-6 items-center justify-between gap-3">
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
 * One number of the breakdown as a tile: its name, its value (0 to 100), and a thin meter filled to
 * it. Three to a line. When the result lands from its run the meters grow in, one after another.
 */
function Stat({ row, order }: { row: ScoreRow; order: number }) {
  const landing = useLanding();
  return (
    <div data-part="breakdown-row" data-row={row.id} className="min-w-0">
      <dt className="truncate text-meta text-foreground-secondary">{row.label}</dt>
      <dd data-part="row-value" className="mt-0.5 text-heading font-[640] tracking-[-0.02em] text-foreground tabular-nums">
        {row.value}
      </dd>
      <dd aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-track">
        <div
          data-fill
          className={cn("h-full rounded-full bg-foreground", landing && LAND.grow)}
          style={{ width: `${row.value}%`, animationDelay: landing ? `${GROW_DELAY_MS(order)}ms` : undefined }}
        />
      </dd>
    </div>
  );
}

/**
 * The score, the sentence and the breakdown (owner 2026-12-07, "score leads, tabs explain"): the score
 * out of 100, the page's sentence (`Moment`: with its scene's frame when it names one), then the six
 * numbers in two groups of three tiles. Watching (Hook, Watch time, Finish) opens the Audience tab,
 * Actions (Shares, Saves, Comments) opens Engagement: each tab is the detail of its group. The score
 * is the plain average of the six (`scoreOf`). Ink only: no accent.
 *
 * `bare`: without its own card, for the wide window's first card, where the sentence used to stand alone.
 */
export function ScoreCard({ model, onOpen, bare = false }: { model: VideoModel; onOpen?: (panel: PanelId) => void; bare?: boolean }) {
  const score = scoreOf(model);
  let order = 0;
  const body = (
    <>
      <h2 className={bare ? "text-label font-[560] text-foreground-secondary" : HEADING}>Score</h2>
      <p data-part="score" className="flex items-baseline gap-1.5 pt-1">
        <span data-part="score-number" className="text-figure font-bold tracking-[-0.04em] text-foreground tabular-nums">
          {score.value}
        </span>
        <span className="text-title font-[640] text-foreground-muted">/100</span>
      </p>
      <div data-part="sentence" className="mt-2">
        <Moment model={model} />
      </div>
      <div className="mt-5 flex flex-col gap-5 border-t border-border pt-4">
        {GROUPS.map((group) => {
          const rows = score.rows.filter((r) => r.group === group.id);
          if (rows.length === 0) return null;
          return (
            <section key={group.id} data-part="score-group" data-group={group.id}>
              <GroupHead title={group.title} link={group.link} onOpen={onOpen && (() => onOpen(group.panel))} />
              <dl className="mt-2 grid grid-cols-3 gap-x-5">
                {rows.map((row) => (
                  <Stat key={row.id} row={row} order={order++} />
                ))}
              </dl>
            </section>
          );
        })}
      </div>
    </>
  );
  return bare ? (
    <div data-result="score-card" className="w-full">
      {body}
    </div>
  ) : (
    <Card data-result="score-card" className="px-[18px] pb-5 pt-1.5 md:px-[22px] md:pt-2">
      {body}
    </Card>
  );
}
