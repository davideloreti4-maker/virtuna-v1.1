import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResultRow } from "@/lib/result/types";
import type { TileCover } from "./tiles";

/** The cards' payload; the niche audience is not part of it (the niche-audience route copies it server-side). */
export interface NicheTeaser {
  niche: string;
  label: string;
  outlierCount: number;
  covers: TileCover[];
  teaser: { teardownId: string; coverUrl: string; videoUrl: string };
  result: ResultRow;
  sort: number;
}

export interface NicheTeaserRow {
  niche: string;
  label: string;
  outlier_count: number;
  covers: TileCover[];
  teaser_teardown_id: string;
  teaser_cover_url: string;
  teaser_video_url: string;
  result: ResultRow;
  sort: number;
}

const COLUMNS = "niche, label, outlier_count, covers, teaser_teardown_id, teaser_cover_url, teaser_video_url, result, sort";

export function teaserOfRow(r: NicheTeaserRow): NicheTeaser {
  return {
    niche: r.niche,
    label: r.label,
    outlierCount: r.outlier_count,
    covers: r.covers,
    teaser: { teardownId: r.teaser_teardown_id, coverUrl: r.teaser_cover_url, videoUrl: r.teaser_video_url },
    result: r.result,
    sort: r.sort,
  };
}

export async function getNicheTeasers(supabase: SupabaseClient): Promise<NicheTeaser[]> {
  const { data, error } = await supabase.from("niche_teasers").select(COLUMNS).order("sort");
  if (error) {
    console.error("[funnel] niche_teasers read failed", error);
    return [];
  }
  return (data as NicheTeaserRow[]).map(teaserOfRow);
}
