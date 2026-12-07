"use client";

import { Card } from "@/components/ui/card";
import { barLength, mostLikely } from "@/lib/result/most-likely";
import type { Intent, VideoModel } from "@/lib/result/types";
import { cn } from "@/lib/utils";
import { INTENT_GLYPHS } from "./engagement-icons";

/**
 * Engagement: what viewers are likely to do. The four actions, longest bar first, no numbers and no
 * verdict words (the intent value is the engine's 0 to 100 index, not a share of viewers). The single
 * highest carries "Most likely"; a tie for the highest names none.
 *
 * The "Of 1,000 viewers" card that stood above it (past 0:03, watched to the end, average watch) is
 * gone since 2026-12-07: the score's Watching group says the same, and links to the Audience tab.
 */
export function EngagementPanel({ model }: { model: VideoModel }) {
  return (
    <div data-result="engagement" className="flex flex-col gap-2.5 md:gap-4">
      {model.intents ? (
        <LikelyActions intents={model.intents} />
      ) : (
        // Every stored run with an audience kept them (7 Dec 2026); an empty tab would read as broken.
        <Card data-result="intents" className="px-[18px] pb-[18px] pt-1.5 md:px-[22px] md:pt-2">
          <h2 className={HEADING}>What viewers are likely to do</h2>
          <p className="pt-1 text-ui text-foreground-secondary">This run did not keep them.</p>
        </Card>
      )}
    </div>
  );
}

/** A card's heading, at the same place in each card (this page's, and the score's). */
export const HEADING = "px-0.5 pb-[5px] pt-3 text-label font-[560] text-foreground-secondary";

/** A bar of the track's full length, filled in ink to `pct` (0 to 100). Decorative to readers. */
export function Bar({ pct, kind, className }: { pct: number; kind: "intent" | "score"; className?: string }) {
  return (
    <div data-bar={kind} aria-hidden="true" className={cn("relative h-2", className)}>
      <div className="h-full overflow-hidden rounded-full bg-track">
        <div data-fill className="h-full rounded-full bg-foreground" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * "What viewers are likely to do" (`.en-c`, `.en-h`, `.en-r.ra`): the heading, then one row per
 * action, longest bar first, hairlines between the rows. A row: the glyph (18, secondary), the label
 * (76 wide), the bar (`barLength`: a near-zero action still shows a stub), and on the row with the
 * single longest bar "Most likely" at its right end. The other rows keep the tag's room empty:
 * all four tracks are the same length, or the most likely action would get the shortest bar. Without
 * a tag the tracks run to the card's edge. Rows are 56 tall on the phone and 50 on desktop.
 */
const TAG = "shrink-0 rounded-full bg-action px-2 text-label font-[560] leading-5 text-action-foreground";

function LikelyActions({ intents }: { intents: Intent[] }) {
  const top = mostLikely(intents);
  return (
    <Card data-result="intents" className="px-[18px] pb-2.5 pt-1.5 md:px-[22px] md:pt-2">
      <h2 className={HEADING}>What viewers are likely to do</h2>
      <ol aria-label="Most likely first">
        {intents.map((intent, i) => {
          const Glyph = INTENT_GLYPHS[intent.id];
          return (
            <li
              key={intent.id}
              className={cn("flex h-14 items-center gap-3 md:h-[50px]", i > 0 && "border-t border-border")}
            >
              <Glyph size={18} className="shrink-0 text-foreground-secondary" />
              <span className="w-[76px] shrink-0 text-ui font-[560] text-foreground">{intent.label}</span>
              <Bar kind="intent" pct={barLength(intent.value)} className="min-w-0 flex-1" />
              {top !== null &&
                (intent.id === top ? (
                  <span data-part="most-likely" className={TAG}>
                    Most likely
                  </span>
                ) : (
                  // The tag's room in the other rows, so every track is the same length and the bars
                  // compare. Its words are drawn by CSS only: nothing for a reader, nothing to copy.
                  <span
                    data-part="most-likely-room"
                    aria-hidden="true"
                    className={cn(TAG, "invisible after:content-['Most_likely']")}
                  />
                ))}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
