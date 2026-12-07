import { nicheKeyOf, nicheLabel } from "@/lib/discover-next/niches";
import { basisOf, timesLabel } from "@/lib/multiple-words";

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
  /** Discover's badge words for the multiple ("12×"). */
  badge: string;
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

const byMultiple = (a: TeardownRow, b: TeardownRow) => (b.outlier_multiplier ?? 0) - (a.outlier_multiplier ?? 0);
const byViews = (a: TeardownRow, b: TeardownRow) => (b.views ?? 0) - (a.views ?? 0);
const isTikTok = (r: TeardownRow) => r.platform === "tiktok" && !!r.video_url;

function teaserOf(outliers: TeardownRow[], all: TeardownRow[], ownHost: string): TeardownRow | null {
  const best = outliers.filter(isTikTok).sort(byMultiple)[0];
  if (best) return best;
  return all.filter((r) => isTikTok(r) && storedIn(r.cover_url, ownHost)).sort(byViews)[0] ?? null;
}

function tileOf(niche: string, label: string, outliers: TeardownRow[], all: TeardownRow[], ownHost: string): Omit<Tile, "sort"> | null {
  const teaser = teaserOf(outliers, all, ownHost);
  if (!teaser) return null;
  const covers = [...outliers].sort(byMultiple).slice(0, COVERS_PER_TILE).map((r) => ({
    teardownId: r.id,
    coverUrl: r.cover_url!,
    badge: timesLabel(r.outlier_multiplier!),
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
  tiles.sort((a, b) => b.count - a.count);
  // "Something else" shows the whole library (spec §1): every outlier, the overall top TikTok video.
  const allOutliers = rows.filter((r) => isOutlier(r, ownHost));
  const other = tileOf(SOMETHING_ELSE, SOMETHING_ELSE_LABEL, allOutliers, rows, ownHost);
  const ordered = other ? [...tiles, other] : tiles;
  return ordered.map((t, i) => ({ ...t, sort: i }));
}
