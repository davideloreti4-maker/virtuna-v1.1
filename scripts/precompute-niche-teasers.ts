/**
 * Fills niche_teasers (spec §1 card 5): per tile, a niche audience built from a description and one real Test
 * of the tile's teaser video on it. Paid (Apify + engine): run only on the owner's word.
 *
 *   /Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh npx tsx scripts/precompute-niche-teasers.ts --dry-run
 *   … --niche comedy
 *   … --all            (keeps the Test of a niche already computed for the same teaser on this engine and refreshes
 *                       its tile fields; --all --force redoes the Test)
 *   typecheck: node node_modules/typescript/bin/tsc -p scripts/tsconfig.precompute.json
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
 * The audience build searches TikTok with its description's first five whitespace-separated words (`nicheQuery`
 * in calibration.ts), so the description it gets is `search — sentence`: a colon would stick to the fifth word
 * and ride into the query. The stored audience keeps only the sentence as its `goal_label` (buyers read it, and
 * `createAudience` caps it).
 */
const NICHE_WORDS: Record<string, { search: string; sentence: string }> = {
  "content-creation": { search: "content creator tips video editing", sentence: "Creators who post about making content: filming, editing, growth tactics and the creator life." },
  comedy: { search: "funny comedy skits relatable sketches", sentence: "Short comedy: sketches, skits, relatable bits and characters people send to friends." },
  business: { search: "business entrepreneur startup side hustle", sentence: "Business and entrepreneurship: founders, side hustles, selling, marketing and money lessons." },
  "self-improvement": { search: "self improvement discipline mindset motivation", sentence: "Self-improvement: discipline, mindset, habits, productivity and becoming a better version of yourself." },
  "health-fitness": { search: "gym workout fitness transformation nutrition", sentence: "Fitness and health: workouts, gym progress, nutrition and body transformation." },
  tech: { search: "tech gadgets ai tools apps", sentence: "Tech: gadgets, apps, AI tools, setups and how-to tips for everyday technology." },
  "relationships-family": { search: "couples relationship family parenting dating", sentence: "Relationships and family: couples, parenting, dating and family life moments." },
  "education-science": { search: "science facts history education explained", sentence: "Education and science: explainers, facts, history and learning something new in a minute." },
  lifestyle: { search: "day in my life routine", sentence: "Lifestyle: day-in-the-life, routines, home, aesthetics and everyday moments." },
  "art-design": { search: "art drawing painting crafts design", sentence: "Art and design: drawing, painting, crafts, design process and creative work." },
  "beauty-fashion": { search: "makeup skincare outfit fashion beauty", sentence: "Beauty and fashion: makeup, skincare, outfits, hauls and style tips." },
  food: { search: "easy recipes cooking food review", sentence: "Food: recipes, cooking, eating out, food reviews and kitchen hacks." },
  "something-else": { search: "viral trending fyp funny lifehacks", sentence: "A broad short-form audience on TikTok and Instagram Reels across every popular niche." },
};
const descriptionOf = (w: { search: string; sentence: string }) => `${w.search} — ${w.sentence}`;
/** What the audience build will search for: the same split as `nicheQuery`. */
const searchOf = (description: string) => description.trim().split(/\s+/).slice(0, 5).join(" ");
const PAGE = 1000;

type Mode = { kind: "dry" } | { kind: "one"; niche: string } | { kind: "all"; force: boolean };
function modeOf(argv: string[]): Mode | null {
  if (argv.includes("--dry-run")) return { kind: "dry" };
  const i = argv.indexOf("--niche");
  if (i >= 0 && argv[i + 1]) return { kind: "one", niche: argv[i + 1]! };
  if (argv.includes("--all")) return { kind: "all", force: argv.includes("--force") };
  return null;
}

async function main() {
  const mode = modeOf(process.argv.slice(2));
  if (!mode) {
    console.log("usage: --dry-run | --niche <key> | --all [--force]");
    process.exit(2);
  }
  const { pickTiles } = await import("../src/lib/funnel-next/tiles");
  const { teaserLine } = await import("../src/lib/funnel-next/teaser-words");
  const { WritableAudienceSchema } = await import("../src/lib/audience/audience-repo");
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
  const missing = tiles.filter((t) => !NICHE_WORDS[t.niche]).map((t) => t.niche);
  if (missing.length) throw new Error(`no description for: ${missing.join(", ")}`);
  // The owner sees every search and sentence before anything is paid for. A search that is not five plain words,
  // or a sentence `createAudience` would refuse as a goal_label, stops the run.
  const words = tiles.map((t) => {
    const w = NICHE_WORDS[t.niche]!;
    return { niche: t.niche, search: searchOf(descriptionOf(w)), sentence: w.sentence.length };
  });
  console.table(words);
  const unclean = words.filter((w) => !/^[a-z0-9]+( [a-z0-9]+){4}$/.test(w.search)).map((w) => `${w.niche} ("${w.search}")`);
  if (unclean.length) throw new Error(`search is not five plain words: ${unclean.join(", ")}`);
  const tooLong = tiles.filter((t) => !WritableAudienceSchema.shape.goal_label.safeParse(NICHE_WORDS[t.niche]!.sentence).success);
  if (tooLong.length) throw new Error(`sentence is not a valid goal_label: ${tooLong.map((t) => t.niche).join(", ")}`);

  if (mode.kind === "dry") {
    const { data: recent, error: costError } = await db
      .from("analysis_results")
      .select("cost_cents")
      .eq("input_mode", "tiktok_url")
      .not("cost_cents", "is", null)
      .order("created_at", { ascending: false })
      .limit(50);
    if (costError) throw new Error(`analysis_results cost_cents: ${costError.message}`);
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
  const { ENGINE_VERSION } = await import("../src/lib/engine/version");
  const pack = resolvePack("socials");

  // `--all` skips a niche whose stored Test is this teaser on this engine (the aggregator stamps every
  // result with ENGINE_VERSION), so a rerun after a failure pays only for what is missing.
  const done = new Set<string>();
  if (mode.kind === "all" && !mode.force) {
    const { data: stored, error: storedError } = await db.from("niche_teasers").select("niche, teaser_teardown_id, engine_version");
    if (storedError) throw new Error(`niche_teasers: ${storedError.message}`);
    for (const s of stored ?? []) if (s.engine_version === ENGINE_VERSION) done.add(`${s.niche}/${s.teaser_teardown_id}`);
  }

  // What a row shows that the library alone decides (no Test): refreshed on every run, a skipped niche included.
  const tileColumns = (tile: (typeof tiles)[number]) => ({
    label: tile.label,
    outlier_count: tile.count,
    covers: tile.covers,
    teaser_cover_url: tile.teaser.cover_url!,
    teaser_video_url: tile.teaser.video_url!,
    sort: tile.sort,
  });

  for (const tile of chosen) {
    if (done.has(`${tile.niche}/${tile.teaser.id}`)) {
      const { error: refreshError } = await db.from("niche_teasers").update(tileColumns(tile)).eq("niche", tile.niche);
      if (refreshError) throw new Error(`${tile.niche}: tile refresh failed: ${refreshError.message}`);
      console.log(`skip ${tile.niche} (Test kept, tile refreshed)`);
      continue;
    }
    const started = Date.now();
    const nicheWords = NICHE_WORDS[tile.niche]!;
    const built = await calibrateFromScrape({
      type: "target",
      platform: "custom",
      goalIntent: "grow",
      name: `${tile.label} audience`,
      description: descriptionOf(nicheWords),
    });
    if (!("audience" in built) || !built.audience) throw new Error(`${tile.niche}: audience build failed: ${JSON.stringify(built).slice(0, 300)}`);
    // What is stored is what a buyer's copy goes through: createAudience's own schema, checked before the Test is paid for.
    const nicheAudience = { ...built.audience, goal_label: nicheWords.sentence };
    const writable = WritableAudienceSchema.safeParse(nicheAudience);
    if (!writable.success) throw new Error(`${tile.niche}: createAudience would refuse the audience: ${JSON.stringify(writable.error.issues)}`);

    const input: AnalysisInput = { input_mode: "tiktok_url", tiktok_url: tile.teaser.video_url!, content_type: "video", mode: "score" };
    const now = new Date().toISOString();
    const audience: Audience = { ...nicheAudience, id: `teaser-${tile.niche}`, created_at: now, updated_at: now };
    const pipeline = await pack.run(input, { requestId: `teaser-${tile.niche}`, bypassCache: true, audience });
    const result = await pack.scoring.run(pipeline, undefined);
    const row: ResultRow = { id: `teaser-${tile.niche}`, heatmap: result.heatmap ?? null, engine_version: result.engine_version ?? null };
    const line = teaserLine(row);
    if (!line) throw new Error(`${tile.niche}: the Test has no simulated audience, so no teaser sentence`);

    const { error: upsertError } = await db.from("niche_teasers").upsert({
      niche: tile.niche,
      ...tileColumns(tile),
      teaser_teardown_id: tile.teaser.id,
      result: row,
      audience: nicheAudience,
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
