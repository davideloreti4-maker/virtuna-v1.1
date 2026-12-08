"use client";

import { Fragment, useId, useState } from "react";

import { RemixPreview } from "@/components/home-next/remix-carousel";
import { badgeOf, shownViews } from "@/lib/discover-next/card";
import { spokenLine } from "@/lib/grounding/spoken-line";
import { basisOf, viewsLabel } from "@/lib/multiple-words";
import { dropOfProof } from "@/lib/thread-next/run-source";
import type { HookProof } from "@/lib/tools/blocks";
import { cn } from "@/lib/utils";

import { PROSE } from "./answer-card";
import { ChevronIcon } from "./field-icons";
import { quoted } from "./film-sheet";
import { ProofCover } from "./remix-answer";

/**
 * The source strip (spec 2026-12-07 §2.1, §2.4): the one proven video a run was built on, at the top of
 * the overview card (and, compact, in the script card's header). One button: the cover, "@handle", the
 * proof line (`sourceStatsOf`: the views, and the multiplier only from the 3× bar, "100×+" from 100) and their opening in
 * quotes on one line. A tap opens the Home carousel's in-app preview (`RemixPreview`, without Remix: a
 * run's source is already remixed), "Open on TikTok" (or its own platform; "Open the original") inside it.
 *
 * Geometry: the remix card's source row (10 inside, radius 12, 5% of the ink, the cover 40 × 56, 11 to
 * the text); compact 8 inside, the cover 32 × 44, "@handle · stats" on one 18 line and the opening under it.
 */

/**
 * The strip's proof line in its parts, read off the same card its preview draws (`dropOfProof`), so the
 * two never disagree: the score as the preview's badge says it (`badgeOf`: only from 3×, never against
 * the niche, "100×+" from 100, as Discover and Home say it) with its basis beside it (never a basis
 * alone), then the views (`shownViews`: a stored 0 is no count, not "0 views"). None: no line.
 */
export function sourceStatsPartsOf(proof: HookProof): string[] {
  const { card } = dropOfProof(proof);
  const parts: string[] = [];
  const score = badgeOf(card);
  if (score) {
    const basis = basisOf(card.baselineLabel);
    parts.push(basis ? `${score} ${basis}` : score);
  }
  const views = shownViews(card.views);
  if (views !== null) parts.push(`${viewsLabel(views)} views`);
  return parts;
}

/** The strip's proof line as one string, its parts joined by " · " (`sourceStatsPartsOf`); null for none. */
export function sourceStatsOf(proof: HookProof): string | null {
  const parts = sourceStatsPartsOf(proof);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The source's own spoken opening in quotes (public words; never the curated teardown prose); null for none. */
export function theirOpening(proof: HookProof): string | null {
  const line = spokenLine(proof.spokenHook);
  return line ? quoted(line) : null;
}

export function SourceStrip({ proof, compact = false, className }: { proof: HookProof; compact?: boolean; className?: string }) {
  const ids = useId();
  // The preview stays drawn while it closes (`open` goes first), so it fades out whole.
  const [preview, setPreview] = useState<{ open: boolean; from: HTMLElement | null } | null>(null);
  const handle = proof.handle.trim().replace(/^@+/, "");
  const statParts = sourceStatsPartsOf(proof);
  const stats = statParts.length > 0 ? statParts.join(" · ") : null;
  const opening = theirOpening(proof);
  const statsId = `${ids}-stats`;
  const openingId = `${ids}-opening`;
  const described = [stats ? statsId : null, opening ? openingId : null].filter(Boolean).join(" ");
  return (
    <>
      <button
        type="button"
        data-part="source-strip"
        aria-haspopup="dialog"
        aria-label={`Built on @${handle}`}
        aria-describedby={described || undefined}
        onClick={(event) => setPreview({ open: true, from: event.currentTarget })}
        className={cn(
          "flex w-full cursor-pointer items-center gap-[11px] rounded-xl bg-foreground/5 text-left transition-colors duration-150 hover:bg-foreground/8",
          compact ? "p-2" : "p-2.5",
          className,
        )}
      >
        <ProofCover src={proof.coverUrl} compact={compact} />
        <span className={cn("block min-w-0 flex-1", PROSE)}>
          {compact ? (
            // "@handle · stats" on one line when both fit. When they do not, the handle may be cut but the
            // stats never are (final review V2): they take a line of their own, whole. Each part carries its
            // dot in its own left padding and the row starts that far left of this clip, so the dot before
            // a part that starts a line is clipped away.
            <span className="block overflow-hidden text-meta leading-[18px]">
              <span className="-ml-3 flex flex-wrap">
                <span className="min-w-0 truncate pl-3 font-[620] text-foreground">@{handle}</span>
                {stats && (
                  <span className="relative min-w-0 pl-3 text-foreground-secondary tabular-nums">
                    <span aria-hidden className="absolute left-0 w-3 text-center">
                      {" · "}
                    </span>
                    {/* The stats the same way, one level in, on the narrowest phones: each part whole
                        ("2.1M views" never splits), the line broken only between parts (`wbr`). Each
                        part is an inline-block carrying its " · " in its own left padding, and the parts
                        stand 12 left inside this clip, so a part that starts a line has its dot cut off.
                        An inline-block, not a nowrap run: a part wider than a whole line (narrower than
                        any phone draws it) breaks inside itself rather than being cut. Its text is the
                        line as written, read once: "14× their followers · 2.1M views". */}
                    <span className="block overflow-hidden">
                      <span id={statsId} data-part="source-stats" className="-ml-3 block">
                        {statParts.map((part, i) => (
                          <Fragment key={i}>
                            {i > 0 && <wbr />}
                            <span data-part="stats-part" className="relative inline-block pl-3">
                              {i > 0 && <span className="absolute left-0 w-3 text-center">{" · "}</span>}
                              {part}
                            </span>
                          </Fragment>
                        ))}
                      </span>
                    </span>
                  </span>
                )}
              </span>
            </span>
          ) : (
            <>
              <span className="block truncate text-reading font-[620] leading-[21px] text-foreground">@{handle}</span>
              {stats && (
                <span id={statsId} className="block truncate text-meta leading-[18px] text-foreground-secondary tabular-nums">
                  {stats}
                </span>
              )}
            </>
          )}
          {opening && (
            <span id={openingId} data-part="source-opening" className="block truncate text-meta leading-[18px] text-foreground-secondary">
              {opening}
            </span>
          )}
        </span>
        <ChevronIcon size={14} strokeWidth={2.1} aria-hidden className="shrink-0 text-foreground-muted" />
      </button>
      {preview && (
        <RemixPreview
          drop={dropOfProof(proof)}
          open={preview.open}
          onOpenChange={(open) => setPreview((p) => (p ? { ...p, open } : p))}
          returnFocus={preview.from}
        />
      )}
    </>
  );
}
