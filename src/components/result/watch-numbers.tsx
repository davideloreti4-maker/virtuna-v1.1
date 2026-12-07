"use client";

import { Card } from "@/components/ui/card";
import { timecode } from "@/lib/result/format";
import type { VideoModel } from "@/lib/result/types";
import { formatPlayTime, formatWatch } from "@/lib/result/watch-time";
import { cn } from "@/lib/utils";
import { HEADING } from "./engagement-panel";

interface Tile {
  id: string;
  label: string;
  value: string;
  /** Under the value, quieter: what the number is counted over. */
  note?: string;
}

/** Tiles of numbers: the label, the value, and its note; two to a line on a phone, `wide` across from 768. */
function Tiles({ tiles, wide }: { tiles: Tile[]; wide: 2 | 4 }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-5 gap-y-4 pb-[18px] pt-1", wide === 4 && "md:grid-cols-4")}>
      {tiles.map((tile) => (
        <div key={tile.id} data-part="watch-number" data-number={tile.id} className="min-w-0">
          <dt className="text-meta text-foreground-secondary">{tile.label}</dt>
          <dd className="mt-0.5 text-heading font-[640] tracking-[-0.02em] text-foreground tabular-nums">{tile.value}</dd>
          {tile.note && <dd className="text-label text-foreground-muted">{tile.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/**
 * Watch time, as TikTok Studio shows it for a post (owner 2026-12-07): average watch time, watched
 * full video, total play time over 1,000 views, and when most viewers stopped watching. Every number is
 * read off the still-watching line (`watchTimeOf`). Ink only.
 */
export function WatchTimeCard({ model }: { model: VideoModel }) {
  const w = model.watchTime;
  const tiles: Tile[] = [
    { id: "average", label: "Avg. watch time", value: formatWatch(w.averageS), note: `of ${timecode(model.clipS)}` },
    { id: "full", label: "Watched full video", value: `${w.fullPct}%` },
    { id: "total", label: "Total play time", value: formatPlayTime(w.totalPer1000S), note: "per 1,000 views" },
    {
      id: "stopped",
      label: "Most stopped at",
      value: w.mostStoppedAt == null ? "None" : timecode(w.mostStoppedAt),
    },
  ];
  return (
    <Card data-result="watch-time" className="px-[18px] pt-1.5 md:px-[22px] md:pt-2">
      <h2 className={HEADING}>Watch time</h2>
      <Tiles tiles={tiles} wide={4} />
    </Card>
  );
}

/**
 * What 1,000 views do (engine 3.29.0): likes and new followers, as counts. Each simulated viewer said
 * how many of 100 people like them would; the counts are those added up by weight (`actionCountsOf`).
 * Not drawn for a run from before the engine asked.
 *
 * Only these two (owner 2026-12-07): on the first two test runs the engine's comments, shares and saves
 * came to 14–26 per 1,000 views, several times what posts usually get, so those keep the 0–100 bars
 * under this card until they can be checked. The engine still stores all five.
 */
export function ActionCountsCard({ model }: { model: VideoModel }) {
  const a = model.actions;
  if (!a) return null;
  const n = (value: number) => value.toLocaleString("en-US");
  const tiles: Tile[] = [
    { id: "likes", label: "Likes", value: n(a.likes) },
    { id: "follows", label: "New followers", value: n(a.follows) },
  ];
  return (
    <Card data-result="action-counts" className="px-[18px] pt-1.5 md:px-[22px] md:pt-2">
      <h2 className={HEADING}>Per 1,000 views</h2>
      <Tiles tiles={tiles} wide={2} />
    </Card>
  );
}
