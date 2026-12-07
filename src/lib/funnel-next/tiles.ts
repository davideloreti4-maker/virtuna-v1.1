import { badgeOf } from "@/lib/discover-next/card";
import { nicheKeyOf, nicheLabel } from "@/lib/discover-next/niches";
import { MAX_PRINTABLE_MULTIPLIER, MIN_OUTLIER_MULTIPLIER } from "@/lib/grounding/outlier-gate";
import { basisOf } from "@/lib/multiple-words";

/** One library row, as the precompute reads it (`outlier_teardowns`). */
export interface TeardownRow {
  id: string;
  platform: string | null;
  video_url: string | null;
  cover_url: string | null;
  niche: string | null;
  views: number | null;
  outlier_multiplier: number | null;
  baseline_label: string | null;
}
export interface TileCover {
  teardownId: string;
  coverUrl: string;
  /** What Discover's library card prints for this row ("12×", "100×+"), or null where it prints none. */
  badge: string | null;
}
export interface Tile {
  niche: string;
  label: string;
  count: number;
  covers: TileCover[];
  teaser: TeardownRow;
  sort: number;
}

export const SOMETHING_ELSE = "something-else";
export const SOMETHING_ELSE_LABEL = "Something else";
/** An outlier did at least this multiple of its creator's own numbers (spec §1, Niche tiles). */
export const OUTLIER_MIN = 2;
/** A niche needs this many outliers for its own tile. */
export const TILE_MIN = 6;
export const COVERS_PER_TILE = 8;

function storedIn(url: string | null, ownHost: string): boolean {
  if (!url) return false;
  try {
    return new URL(url).host === ownHost;
  } catch {
    return false;
  }
}

/** ≥2× on a basis that names the creator's own numbers ("their average" / "their followers"), cover stored. */
export function isOutlier(row: TeardownRow, ownHost: string): boolean {
  return (
    basisOf(row.baseline_label) !== null &&
    (row.outlier_multiplier ?? 0) >= OUTLIER_MIN &&
    storedIn(row.cover_url, ownHost)
  );
}

/**
 * A row as Discover's library card reads it: `toCorpusVideo` (`discover/corpus-reads.ts`), mirrored here
 * because that module carries the corpus client. Every judgement reads the RAW multiple; only the printed
 * one is clamped at the band's top.
 */
function asDiscoverCard(row: TeardownRow) {
  const label = row.baseline_label;
  const baselined = typeof label === "string" && label.trim().length > 0;
  const m = row.outlier_multiplier;
  const raw = baselined && m !== null && Number.isFinite(m) && m >= 1 ? m : null;
  return {
    baselineLabel: label,
    proven: raw !== null && raw >= MIN_OUTLIER_MULTIPLIER,
    extreme: raw !== null && raw >= MAX_PRINTABLE_MULTIPLIER,
    multiplier: raw !== null && raw > MAX_PRINTABLE_MULTIPLIER ? MAX_PRINTABLE_MULTIPLIER : raw,
  };
}

const byViews = (a: TeardownRow, b: TeardownRow) => (b.views ?? 0) - (a.views ?? 0);
const byId = (a: TeardownRow, b: TeardownRow) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
/**
 * Discover's "Biggest jump" order (`discover-next/grid.ts`, `COMPARE.jump`): rows under the band's top by
 * multiple, strongest first, then views; rows at or past it last, by views.
 */
function byJump(a: TeardownRow, b: TeardownRow): number {
  const ca = asDiscoverCard(a);
  const cb = asDiscoverCard(b);
  if (ca.extreme !== cb.extreme) return ca.extreme ? 1 : -1;
  if (ca.extreme) return byViews(a, b) || byId(a, b);
  const ma = ca.multiplier ?? Number.NEGATIVE_INFINITY;
  const mb = cb.multiplier ?? Number.NEGATIVE_INFINITY;
  return (ma === mb ? 0 : mb > ma ? 1 : -1) || byViews(a, b) || byId(a, b);
}
const isTikTok = (r: TeardownRow) => r.platform === "tiktok" && !!r.video_url;

/**
 * The TikTok outlier with the highest multiple under the band's top; with none, the most viewed at or past
 * it (owner 2026-12-07): the first TikTok outlier in Biggest-jump order. With no TikTok outlier at all, the
 * most viewed TikTok row with a stored cover.
 */
function teaserOf(outliers: TeardownRow[], all: TeardownRow[], ownHost: string): TeardownRow | null {
  const best = outliers.filter(isTikTok).sort(byJump)[0];
  if (best) return best;
  return all.filter((r) => isTikTok(r) && storedIn(r.cover_url, ownHost)).sort(byViews)[0] ?? null;
}

function tileOf(niche: string, label: string, outliers: TeardownRow[], all: TeardownRow[], ownHost: string): Omit<Tile, "sort"> | null {
  const teaser = teaserOf(outliers, all, ownHost);
  if (!teaser) return null;
  const covers = [...outliers].sort(byJump).slice(0, COVERS_PER_TILE).map((r) => ({
    teardownId: r.id,
    coverUrl: r.cover_url!,
    badge: badgeOf(asDiscoverCard(r)),
  }));
  return { niche, label, count: outliers.length, covers, teaser };
}

export function pickTiles(rows: TeardownRow[], ownHost: string): Tile[] {
  const byNiche = new Map<string, TeardownRow[]>();
  for (const r of rows) {
    const key = nicheKeyOf(r.niche) ?? "other";
    byNiche.set(key, [...(byNiche.get(key) ?? []), r]);
  }
  const tiles: Omit<Tile, "sort">[] = [];
  for (const [key, group] of byNiche) {
    const outliers = group.filter((r) => isOutlier(r, ownHost));
    if (key === "other" || outliers.length < TILE_MIN) continue;
    const tile = tileOf(key, nicheLabel(key), outliers, group, ownHost);
    if (tile) tiles.push(tile);
  }
  tiles.sort((a, b) => b.count - a.count || (a.niche < b.niche ? -1 : a.niche > b.niche ? 1 : 0));
  // "Something else" shows the whole library (spec §1): every outlier, the overall top TikTok video.
  const allOutliers = rows.filter((r) => isOutlier(r, ownHost));
  const other = tileOf(SOMETHING_ELSE, SOMETHING_ELSE_LABEL, allOutliers, rows, ownHost);
  const ordered = other ? [...tiles, other] : tiles;
  return ordered.map((t, i) => ({ ...t, sort: i }));
}
