/**
 * The multiple's words: what a multiple is measured against, the multiple itself, and a view count.
 * One copy of the rule (the owner settled it on 2026-11-21: "their average" / "their followers", never
 * "usual"), shared by the remix card (`thread-next/remix-answer.tsx`) and Discover
 * (`lib/discover-next/`), so the two screens cannot word one multiple two ways. Pure.
 */

import { formatCount } from "@/lib/competitors-utils";

/**
 * What the multiplier is measured against, in the card's words. The stored `baselineLabel` is never
 * printed: the runners write "vs their usual views" (`blocks.ts`), and spec §3.3 bans "usual". It is
 * read for its meaning only: a usual / average / median / typical baseline is "their average", a
 * follower baseline "their followers", anything else (or none) no basis at all.
 */
export function basisOf(label: string | null | undefined): string | null {
  const l = label?.toLowerCase() ?? "";
  if (/usual|average|median|typical/.test(l)) return "their average";
  if (/follower/.test(l)) return "their followers";
  return null;
}

/**
 * Is this multiple measured against the niche: the batch of videos it was scraped with, not the
 * creator's own audience? Such a ratio says nothing about the creator and moves with the size of the
 * scrape, so it is never printed: views only (owner 2026-12-04). 90 corpus rows carry it (36 over 3×,
 * up to 2594×); before this they printed a bare "N×".
 */
export function isNicheBasis(label: string | null | undefined): boolean {
  return /\bniche\b/i.test(label ?? "");
}

/**
 * Is this multiple measured against the creator's lifetime average likes (`author-baseline.ts`'s
 * "vs their lifetime average")? That basis is measured broken (0.0× on a 32K-view post, 194.9× on a
 * weak back catalogue; 2026-08-11) and likes-based where every other basis is views, so it is never
 * printed either: views only. `basisOf` alone would call it "their average".
 */
export function isLifetimeBasis(label: string | null | undefined): boolean {
  return /\blifetime\b/i.test(label ?? "");
}

/** "5.2×" under ten, "40×" from ten: a decimal on a two-digit multiplier says nothing ("40.2×"). */
export function timesLabel(m: number): string {
  return `${m >= 10 ? Math.round(m) : Number(m.toFixed(1))}×`;
}

/**
 * `formatCount` without a decimal from 100K ("849K", not "849.1K"); below that and for millions as it
 * is. Whole thousands that round to a thousand (999,500 and up) are "1M", never "1000K" (nor
 * `formatCount`'s own "999.5K" there).
 */
export function viewsLabel(views: number): string {
  if (views >= 100_000 && views < 1_000_000) {
    const thousands = Math.round(views / 1000);
    return thousands < 1000 ? `${thousands}K` : formatCount(1_000_000);
  }
  return formatCount(views);
}
