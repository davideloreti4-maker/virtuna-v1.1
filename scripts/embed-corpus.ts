/**
 * Phase 8 Plan 05 — corpus embedding CLI.
 *
 * Modes:
 *   --derive-percentiles        SELECT views/likes/shares/comments per niche,
 *                               compute P80/P40 of engagement rate,
 *                               print a NON_CORPUS_ENGAGEMENT_PERCENTILES TS block
 *                               for the operator to paste into bucket-derivation.ts.
 *   --backfill (default)        DISABLED: exits at once with a one-line message. It wrote
 *                               embeddings through the Gemini embedder, a stub that always
 *                               threw, so every batch left the row NULL. The embedder was
 *                               deleted 2026-12-10 (engine program Part 1a); a backfill
 *                               returns with the M2 corpus re-embed, on its own model.
 */

import { config } from "dotenv";
import { resolve } from "path";
import { readFileSync } from "fs";
import { register } from "tsconfig-paths";

// Load .env.local (Next.js convention — same pattern as scripts/build-corpus.ts)
config({ path: resolve(__dirname, "../.env.local") });

// Register tsconfig-paths so @/ aliases resolve correctly at runtime.
// Must happen before any @/-aliased modules are required.
const tsconfig = JSON.parse(
  readFileSync(resolve(__dirname, "../tsconfig.json"), "utf-8"),
);
register({
  baseUrl: resolve(__dirname, ".."),
  paths: tsconfig.compilerOptions.paths,
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createServiceClient } = require("../src/lib/supabase/service");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  parseEmbedCorpusArgs,
  EmbedCorpusArgsError,
} = require("../src/lib/engine/retrieval/cli/embed-corpus-args");

const log = (msg: string) => console.log(`[embed-corpus] ${msg}`);
const warn = (msg: string) => console.warn(`[embed-corpus] WARN: ${msg}`);

const PERCENTILE_MIN_POOL_SIZE = 30; // RESEARCH Finding 5

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function derivePercentiles(supabase: any): Promise<void> {
  // Non-calibrated niches: 5 niches whose THRESHOLD_SNAPSHOTS["full.2026-05-11"] entries don't exist.
  // bucket-derivation.ts uses NON_CORPUS_ENGAGEMENT_PERCENTILES for these.
  const NON_CALIBRATED = [
    "tech-gadgets",
    "gaming",
    "fashion-style",
    "music-performance",
    "food-cooking",
  ];

  log("Computing engagement-rate P80/P40 per non-calibrated niche");
  log("");
  log("// Paste the following block into src/lib/engine/retrieval/bucket-derivation.ts");
  log("// (replace the existing NON_CORPUS_ENGAGEMENT_PERCENTILES constant body)");
  log("");
  log("export const NON_CORPUS_ENGAGEMENT_PERCENTILES: Record<");
  log("  string,");
  log("  { p80: number; p40: number }");
  log("> = {");

  for (const niche of NON_CALIBRATED) {
    const { data, error } = await supabase
      .from("scraped_videos")
      .select("views, likes, shares, comments")
      .eq("primary_niche", niche)
      .gt("views", 0);
    if (error) {
      warn(`Niche ${niche}: select failed — ${error.message}`);
      continue;
    }
    const rows = (data ?? []) as Array<{
      views: number | null;
      likes: number | null;
      shares: number | null;
      comments: number | null;
    }>;
    if (rows.length < PERCENTILE_MIN_POOL_SIZE) {
      warn(
        `Niche ${niche}: only ${rows.length} rows (need >=${PERCENTILE_MIN_POOL_SIZE}); using p80=p40=0 (bucket=average fallback)`,
      );
      log(
        `  "${niche}": { p80: 0, p40: 0 },  // POOL TOO SMALL (n=${rows.length}; need >=${PERCENTILE_MIN_POOL_SIZE})`,
      );
      continue;
    }
    const rates = rows
      .map((r) => {
        const views = r.views ?? 0;
        const likes = r.likes ?? 0;
        const shares = r.shares ?? 0;
        const comments = r.comments ?? 0;
        return (likes + shares + comments) / Math.max(views, 1);
      })
      .sort((a, b) => a - b);
    const p80 = rates[Math.floor(rates.length * 0.8)] ?? 0;
    const p40 = rates[Math.floor(rates.length * 0.4)] ?? 0;
    log(
      `  "${niche}": { p80: ${p80.toFixed(6)}, p40: ${p40.toFixed(6)} },  // n=${rows.length}`,
    );
  }
  log("};");
}

async function main(): Promise<void> {
  let args;
  try {
    args = parseEmbedCorpusArgs(process.argv.slice(2));
  } catch (err) {
    if (err instanceof EmbedCorpusArgsError) {
      log(err.message);
      log("");
      log(err.usage);
      process.exit(err.message === "Help requested" ? 0 : 1);
    }
    throw err;
  }

  if (args.mode === "backfill") {
    log("embedding backfill is disabled: no embedding model is wired for the training corpus (engine program Part 1a, 2026-12-10)");
    process.exit(1);
  }

  log(`Mode: ${args.mode}`);

  const supabase = createServiceClient();
  await derivePercentiles(supabase);
  process.exit(0);
}

main().catch((err) => {
  log(`FATAL: ${err instanceof Error ? err.message : String(err)}`);
  if (err instanceof Error && err.stack) log(err.stack);
  process.exit(1);
});
