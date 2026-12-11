"use client";

import { Fragment, useId, useState } from "react";

import { RemixPreview } from "@/components/home-next/remix-carousel";
import { spokenLine } from "@/lib/grounding/spoken-line";
import { dropOfProof, sourceStatsPartsOf } from "@/lib/thread-next/run-source";
import type { HookProof } from "@/lib/tools/blocks";
import { cn } from "@/lib/utils";

import { PROSE } from "./answer-card";
import { ChevronIcon } from "./field-icons";
import { quoted } from "@/lib/thread-next/quoted";
import { ProofCover } from "./proof-cover";

/**
 * The source row (spec 2026-12-07 §2.1, §2.4; skill cards redesign, owner 2026-12-10, `.scratch/sc/SPEC.md`
 * PR A rule 2): the one proven video a run was built on, at the top of the pack card, the remix card and
 * the "How to film it" sheet, and in the script card's header. One look, and no box of its own: the card
 * is the one container (the grey box it had was a second level inside the card, with the cover a third).
 *
 * One button: the cover (9:16, 32 wide, radius 6), then on its first line "@handle" (560, the ink) and the
 * proof line in the secondary ink (`sourceStatsPartsOf`, `run-source.ts`: the multiplier only from the 3×
 * bar, "100×+" from 100, and the views; every surface that shows the video says it the same way), and
 * under it their opening in quotes, whole up to two lines (the one line it had cut it mid-sentence), and
 * the chevron at the right. A tap opens the Home carousel's in-app preview (`RemixPreview`, without
 * Remix: a run's source is already remixed), "Open on TikTok" (or its own platform; "Open the original")
 * inside it. The card draws the hairline under it.
 *
 * The first line wraps between parts, never inside one: the handle may be cut, the stats never are (final
 * review V2), each part whole ("2.1M views" never splits). `detail` (the remix card's borrowed format) takes
 * the opening's line when the source has no opening to quote. `compact` keeps the script card's 32 by 44
 * cover until that card is redone (PR B).
 */

/** The source's own spoken opening in quotes (public words; never the curated teardown prose); null for none. */
export function theirOpening(proof: HookProof): string | null {
  const line = spokenLine(proof.spokenHook);
  return line ? quoted(line) : null;
}

export function SourceStrip({
  proof,
  compact = false,
  detail = null,
  nested = false,
  className,
}: {
  proof: HookProof;
  compact?: boolean;
  /** A line under the stats when the source has no opening to quote (the remix card's borrowed format). */
  detail?: React.ReactNode;
  /** Inside a sheet: its preview stands a layer above that sheet (`AnswerSheet`'s `nested`). */
  nested?: boolean;
  className?: string;
}) {
  const ids = useId();
  // The preview stays drawn while it closes (`open` goes first), so it fades out whole.
  const [preview, setPreview] = useState<{ open: boolean; from: HTMLElement | null } | null>(null);
  const handle = proof.handle.trim().replace(/^@+/, "");
  const statParts = sourceStatsPartsOf(proof);
  const stats = statParts.length > 0 ? statParts.join(" · ") : null;
  const opening = theirOpening(proof);
  const statsId = `${ids}-stats`;
  const openingId = `${ids}-opening`;
  const detailId = `${ids}-detail`;
  const shownDetail = opening ? null : detail;
  const described = [stats ? statsId : null, opening ? openingId : null, shownDetail ? detailId : null].filter(Boolean).join(" ");
  return (
    <>
      <button
        type="button"
        data-part="source-strip"
        aria-haspopup="dialog"
        aria-label={`Built on @${handle}`}
        aria-describedby={described || undefined}
        onClick={(event) => setPreview({ open: true, from: event.currentTarget })}
        className={cn("group flex w-full cursor-pointer items-center gap-3 rounded-lg text-left", className)}
      >
        <ProofCover src={proof.coverUrl} compact={compact} slim={!compact} />
        <span className={cn("block min-w-0 flex-1", PROSE)}>
          {/* "@handle · stats" on one line when both fit; when they do not, the stats take the next line,
              whole. Each part carries its dot in its own left padding and the row starts that far left of
              this clip, so the dot before a part that starts a line is clipped away. */}
          <span className="block overflow-hidden text-meta leading-[18px]">
            <span className="-ml-3 flex flex-wrap">
              <span className="min-w-0 truncate pl-3 font-[560] text-foreground">@{handle}</span>
              {stats && (
                <span className="relative min-w-0 pl-3 text-foreground-secondary tabular-nums">
                  <span aria-hidden className="absolute left-0 w-3 text-center">
                    {" · "}
                  </span>
                  {/* The stats the same way, one level in, on the narrowest phones: each part whole, the
                      line broken only between parts (`wbr`). Each part is an inline-block carrying its " · "
                      in its own left padding, and the parts stand 12 left inside this clip, so a part that
                      starts a line has its dot cut off. An inline-block, not a nowrap run: a part wider than
                      a whole line (narrower than any phone draws it) breaks inside itself rather than being
                      cut. Its text is the line as written, read once: "14× their followers · 2.1M views". */}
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
          {opening ? (
            <span id={openingId} data-part="source-opening" className="mt-0.5 line-clamp-2 text-pretty text-meta leading-[18px] text-foreground-secondary">
              {opening}
            </span>
          ) : (
            shownDetail && (
              <span id={detailId} data-part="source-detail" className="mt-0.5 block text-meta leading-[18px] text-foreground-secondary">
                {shownDetail}
              </span>
            )
          )}
        </span>
        <ChevronIcon
          size={14}
          strokeWidth={2.1}
          aria-hidden
          // The glyph on the content's edge, as the pack rows' chevrons below it (its 14 box is mostly air).
          className="-mr-1 shrink-0 text-foreground-muted transition-colors duration-150 group-hover:text-foreground-secondary"
        />
      </button>
      {preview && (
        <RemixPreview
          drop={dropOfProof(proof)}
          open={preview.open}
          onOpenChange={(open) => setPreview((p) => (p ? { ...p, open } : p))}
          returnFocus={preview.from}
          nested={nested}
        />
      )}
    </>
  );
}
