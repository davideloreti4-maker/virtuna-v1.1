/**
 * run-source.ts — the ONE proven video a hooks or ideas run was built on, as the overview draws it
 * (spec 2026-12-07 §1.3, §2.1), and the same video as the in-app preview reads it.
 *
 * A pack has a run-level source only when EVERY item carries a proof on the same corpus row
 * (`teardownId`), or, for proofs stored before that field, the same video address. Anything else (an
 * old pack with a source per row, an item without one) has none: the overview keeps each hook's own
 * line and draws no strip.
 *
 * Pure: no React.
 */

import { badgeOf, shownViews } from "@/lib/discover-next/card";
import type { CardVideo } from "@/lib/discover-next/hub-data";
import { MIN_OUTLIER_MULTIPLIER } from "@/lib/grounding/outlier-gate";
import { basisOf, isLifetimeBasis, isNicheBasis, viewsLabel } from "@/lib/multiple-words";
import type { HookProof } from "@/lib/tools/blocks";

import { outboundUrl } from "./outbound-url";

const idOf = (p: HookProof): string | null => p.teardownId?.trim() || null;
const urlOf = (p: HookProof): string | null => p.videoUrl?.trim() || null;

export function runSourceOf(proofs: readonly (HookProof | null | undefined)[]): HookProof | null {
  const first = proofs[0];
  if (!first || !first.handle.trim()) return null;
  const id = idOf(first);
  const url = urlOf(first);
  if (id === null && url === null) return null;
  for (const p of proofs) {
    if (!p) return null;
    if (id !== null) {
      if (idOf(p) !== id) return null;
    } else if (idOf(p) !== null || urlOf(p) !== url) {
      return null;
    }
  }
  return first;
}

/** The platform a video's address names; null for any other site, a path on this one, or junk. */
export function platformOfUrl(url: string | null | undefined): "tiktok" | "instagram" | "youtube" | null {
  const safe = outboundUrl(url);
  if (!safe || safe.startsWith("/")) return null;
  let host: string;
  try {
    host = new URL(safe).hostname.toLowerCase();
  } catch {
    return null;
  }
  const on = (domain: string) => host === domain || host.endsWith(`.${domain}`);
  if (on("tiktok.com")) return "tiktok";
  if (on("instagram.com")) return "instagram";
  if (on("youtube.com") || host === "youtu.be") return "youtube";
  return null;
}

/** A proof as the Home carousel's preview draws a video (`RemixPreview`'s drop). */
export interface SourceDrop {
  contentId: string;
  videoUrl: string | null;
  card: CardVideo;
}

/**
 * The run's video as the preview reads it: the score only past the 3× bar, never against the niche
 * nor the lifetime average (WARRANT vs CLAIM; `badgeOf` reads `proven`), clamped at 100 as the
 * library's read clamps it.
 */
export function dropOfProof(proof: HookProof): SourceDrop {
  const m = typeof proof.multiplier === "number" && Number.isFinite(proof.multiplier) ? proof.multiplier : null;
  const proven = m !== null && m >= MIN_OUTLIER_MULTIPLIER && !isNicheBasis(proof.baselineLabel) && !isLifetimeBasis(proof.baselineLabel);
  const videoUrl = outboundUrl(proof.videoUrl);
  const handle = proof.handle.trim().replace(/^@+/, "").trim();
  const id = proof.teardownId?.trim() || videoUrl || handle;
  return {
    contentId: id,
    videoUrl,
    card: {
      id,
      coverUrl: proof.coverUrl?.trim() || null,
      handle: handle || null,
      spokenHook: proof.spokenHook ?? null,
      niche: null,
      platform: platformOfUrl(proof.videoUrl),
      views: typeof proof.views === "number" && Number.isFinite(proof.views) ? proof.views : 0,
      postedAt: null,
      // `m !== null` again: TypeScript does not narrow `m` through the `proven` boolean.
      multiplier: proven && m !== null ? Math.min(m, 100) : null,
      baselineLabel: proven ? proof.baselineLabel : null,
      proven,
      extreme: proven && m !== null && m >= 100,
      formats: [],
    },
  };
}

/**
 * One source video's figures, as every new-look surface that shows the video says them (owner
 * 2026-12-08, D4: one video, one reading), read off the same card its preview draws (`dropOfProof`), so
 * none of them can disagree with the preview: the score as the preview's badge says it (`badgeOf`: only
 * from 3×, never against the niche nor the lifetime average, "100×+" from 100, as Discover and Home say
 * it), its basis ("their average", "their followers"; null when it names none, and none without a
 * score), and the views (`shownViews`: a stored 0 is no count, never "0 views"), without the word.
 */
export interface SourceFigures {
  score: string | null;
  basis: string | null;
  views: string | null;
}

export function sourceFiguresOf(proof: HookProof): SourceFigures {
  const { card } = dropOfProof(proof);
  const score = badgeOf(card);
  const views = shownViews(card.views);
  return {
    score,
    basis: score ? basisOf(card.baselineLabel) : null,
    views: views === null ? null : viewsLabel(views),
  };
}

/**
 * The source strip's proof line in its parts (spec 2026-12-07 §2.1): "14× their followers", "2.1M
 * views". The score with its basis beside it (never a basis alone), then the views. None: no line.
 */
export function sourceStatsPartsOf(proof: HookProof): string[] {
  const { score, basis, views } = sourceFiguresOf(proof);
  const parts: string[] = [];
  if (score) parts.push(basis ? `${score} ${basis}` : score);
  if (views) parts.push(`${views} views`);
  return parts;
}

/**
 * The proof line as one string, its parts joined by " · " (`sourceStatsPartsOf`); null for none. The
 * source strip, the remix card's source row, a hook's sheet and a composed card's receipts all print
 * it: "14× their followers · 2.1M views", "2.1M views".
 */
export function sourceStatsOf(proof: HookProof): string | null {
  const parts = sourceStatsPartsOf(proof);
  return parts.length > 0 ? parts.join(" · ") : null;
}
