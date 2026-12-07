/**
 * Fills niche_teasers (spec §1 card 5): per tile, a niche audience built from a description and one real Test
 * of the tile's teaser video on it. Paid (Apify + engine): run only on the owner's word.
 *
 *   /Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh npx tsx scripts/precompute-niche-teasers.ts --dry-run
 *   … --niche comedy
 *   … --all
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { register } from "tsconfig-paths";

const tsconfig = JSON.parse(readFileSync(resolve(__dirname, "../tsconfig.json"), "utf8"));
register({ baseUrl: resolve(__dirname, ".."), paths: tsconfig.compilerOptions.paths });

import { createClient } from "@supabase/supabase-js";
import type { Audience } from "../src/lib/audience/audience-types";
import type { AnalysisInput } from "../src/lib/engine/types";
import type { TeardownRow } from "../src/lib/funnel-next/tiles";
import type { ResultRow } from "../src/lib/result/types";

/**
 * The audience build searches TikTok with the description's first five whitespace-separated words
 * (`nicheQuery` in calibration.ts), so each one opens with five plain search words. The separator after
 * them stands alone (" — "): a colon would stick to the fifth word and ride into the query.
 */
const DESCRIPTIONS: Record<string, string> = {
  "content-creation": "content creator tips video editing — Creators who post about making content: filming, editing, growth tactics and the creator life.",
  comedy: "funny comedy skits relatable sketches — Short comedy: sketches, skits, relatable bits and characters people send to friends.",
  business: "business entrepreneur startup side hustle — Business and entrepreneurship: founders, side hustles, selling, marketing and money lessons.",
  "self-improvement": "self improvement discipline mindset motivation — Self-improvement: discipline, mindset, habits, productivity and becoming a better version of yourself.",
  "health-fitness": "gym workout fitness transformation nutrition — Fitness and health: workouts, gym progress, nutrition and body transformation.",
  tech: "tech gadgets ai tools apps — Tech: gadgets, apps, AI tools, setups and how-to tips for everyday technology.",
  "relationships-family": "couples relationship family parenting dating — Relationships and family: couples, parenting, dating and family life moments.",
  "education-science": "science facts history education explained — Education and science: explainers, facts, history and learning something new in a minute.",
  lifestyle: "day in my life routine — Lifestyle: day-in-the-life, routines, home, aesthetics and everyday moments.",
  "art-design": "art drawing painting crafts design — Art and design: drawing, painting, crafts, design process and creative work.",
  "beauty-fashion": "makeup skincare outfit fashion beauty — Beauty and fashion: makeup, skincare, outfits, hauls and style tips.",
  food: "easy recipes cooking food review — Food: recipes, cooking, eating out, food reviews and kitchen hacks.",
  "something-else": "viral trending fyp funny lifehacks — A broad short-form audience on TikTok and Instagram Reels across every popular niche.",
};
/** What the audience build will search for: the same split as `nicheQuery`. */
const searchOf = (description: string) => description.trim().split(/\s+/).slice(0, 5).join(" ");
const PAGE = 1000;

type Mode = { kind: "dry" } | { kind: "one"; niche: string } | { kind: "all" };
function modeOf(argv: string[]): Mode | null {
  if (argv.includes("--dry-run")) return { kind: "dry" };
  const i = argv.indexOf("--niche");
  if (i >= 0 && argv[i + 1]) return { kind: "one", niche: argv[i + 1]! };
  if (argv.includes("--all")) return { kind: "all" };
  return null;
}

async function main() {
  const mode = modeOf(process.argv.slice(2));
  if (!mode) {
    console.log("usage: --dry-run | --niche <key> | --all");
    process.exit(2);
  }
  const { pickTiles } = await import("../src/lib/funnel-next/tiles");
  const { teaserLine } = await import("../src/lib/funnel-next/teaser-words");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

  // PostgREST caps one read (1000 rows by default): page by id until a short page, and check the total.
  // Postgres numeric/bigint arrive as strings from PostgREST: make them numbers, or badges and order break.
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const typed: TeardownRow[] = [];
  let expected: number | null = null;
  for (let from = 0; ; from += PAGE) {
    const { data, error, count } = await db
      .from("outlier_teardowns")
      .select("id, platform, video_url, cover_url, niche, views, outlier_multiplier, baseline_label", { count: "exact" })
      .eq("status", "extracted")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`outlier_teardowns rows ${from}-${from + PAGE - 1}: ${error.message}`);
    expected = count;
    const page = data ?? [];
    typed.push(...page.map((r) => ({ ...r, outlier_multiplier: num(r.outlier_multiplier), views: num(r.views) })));
    if (page.length < PAGE) break;
  }
  if (expected !== null && typed.length !== expected) throw new Error(`read ${typed.length} of ${expected} library rows`);
  const tiles = pickTiles(typed, new URL(url).host);

  console.table(
    tiles.map((t) => ({ niche: t.niche, count: t.count, covers: t.covers.length, teaser: t.teaser.video_url, x: t.teaser.outlier_multiplier })),
  );
  const missing = tiles.filter((t) => !DESCRIPTIONS[t.niche]).map((t) => t.niche);
  if (missing.length) throw new Error(`no description for: ${missing.join(", ")}`);
  // The owner sees every search before anything is paid for; a query that is not five plain words stops the run.
  const searches = tiles.map((t) => ({ niche: t.niche, search: searchOf(DESCRIPTIONS[t.niche]!) }));
  console.table(searches);
  const unclean = searches.filter((s) => !/^[a-z0-9]+( [a-z0-9]+){4}$/.test(s.search)).map((s) => `${s.niche} ("${s.search}")`);
  if (unclean.length) throw new Error(`search is not five plain words: ${unclean.join(", ")}`);

  if (mode.kind === "dry") {
    const { data: recent } = await db
      .from("analysis_results")
      .select("cost_cents")
      .eq("input_mode", "tiktok_url")
      .not("cost_cents", "is", null)
      .order("created_at", { ascending: false })
      .limit(50);
    const cents = (recent ?? []).map((r) => Number(r.cost_cents)).sort((a, b) => a - b);
    const median = cents.length ? cents[Math.floor(cents.length / 2)]! : NaN;
    console.log(`${tiles.length} tiles. Engine per Test, median of the last ${cents.length}: ${median.toFixed(2)} cents.`);
    console.log(`Tests: ~${((median * tiles.length) / 100).toFixed(2)} USD. Each niche audience adds one Apify search + its LLM calls (measured on the first --niche run).`);
    return;
  }

  const chosen = mode.kind === "one" ? tiles.filter((t) => t.niche === mode.niche) : tiles;
  if (chosen.length === 0) throw new Error(mode.kind === "one" ? `no tile "${mode.niche}"` : "no tiles");

  const { calibrateFromScrape } = await import("../src/lib/audience/calibration");
  const { resolvePack } = await import("../src/lib/engine/packs");
  const pack = resolvePack("socials");

  for (const tile of chosen) {
    const started = Date.now();
    const built = await calibrateFromScrape({
      type: "target",
      platform: "custom",
      goalIntent: "grow",
      name: `${tile.label} audience`,
      description: DESCRIPTIONS[tile.niche]!,
    });
    if (!("audience" in built) || !built.audience) throw new Error(`${tile.niche}: audience build failed: ${JSON.stringify(built).slice(0, 300)}`);

    const input: AnalysisInput = { input_mode: "tiktok_url", tiktok_url: tile.teaser.video_url!, content_type: "video", mode: "score" };
    const now = new Date().toISOString();
    const audience: Audience = { ...built.audience, id: `teaser-${tile.niche}`, created_at: now, updated_at: now };
    const pipeline = await pack.run(input, { requestId: `teaser-${tile.niche}`, bypassCache: true, audience });
    const result = await pack.scoring.run(pipeline, undefined);
    const row: ResultRow = { id: `teaser-${tile.niche}`, heatmap: result.heatmap ?? null, engine_version: result.engine_version ?? null };
    const line = teaserLine(row);
    if (!line) throw new Error(`${tile.niche}: the Test has no simulated audience, so no teaser sentence`);

    const { error: upsertError } = await db.from("niche_teasers").upsert({
      niche: tile.niche,
      label: tile.label,
      outlier_count: tile.count,
      covers: tile.covers,
      teaser_teardown_id: tile.teaser.id,
      teaser_cover_url: tile.teaser.cover_url!,
      teaser_video_url: tile.teaser.video_url!,
      result: row,
      audience: built.audience,
      sort: tile.sort,
      engine_version: String(result.engine_version ?? "unknown"),
      computed_at: new Date().toISOString(),
    });
    if (upsertError) throw upsertError;
    console.log(`${tile.niche}: "${line}" · engine ${result.cost_cents ?? "?"} cents · ${Math.round((Date.now() - started) / 1000)} s`);
  }
  // Remove tiles that no longer qualify, only after a full run.
  if (mode.kind === "all") {
    const keep = tiles.map((t) => t.niche);
    const { error: pruneError } = await db.from("niche_teasers").delete().not("niche", "in", `(${keep.join(",")})`);
    if (pruneError) throw pruneError;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
