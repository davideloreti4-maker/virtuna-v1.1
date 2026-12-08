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

import type { CardVideo } from "@/lib/discover-next/hub-data";
import { MIN_OUTLIER_MULTIPLIER } from "@/lib/grounding/outlier-gate";
import { isNicheBasis } from "@/lib/multiple-words";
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
 * The run's video as the preview reads it: the score only past the 3× bar and never against the niche
 * (WARRANT vs CLAIM; `badgeOf` reads `proven`), clamped at 100 as the library's read clamps it.
 */
export function dropOfProof(proof: HookProof): SourceDrop {
  const m = typeof proof.multiplier === "number" && Number.isFinite(proof.multiplier) ? proof.multiplier : null;
  const proven = m !== null && m >= MIN_OUTLIER_MULTIPLIER && !isNicheBasis(proof.baselineLabel);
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
