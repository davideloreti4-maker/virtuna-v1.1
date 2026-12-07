/**
 * How steady is the audience step on ONE unchanged file? Two modes.
 *
 *   run     PAID. Runs the real engine on a stored video, with the plays you name, and records every
 *           play's own answer. Writes no analysis row and uploads nothing: `video_upload` mode signs
 *           the EXISTING storage path, and the engine deletes only its own tiktok re-host copies.
 *   report  FREE. Reads what `run` recorded and prints, with the result page's own code, what one
 *           play, three plays and five plays would have shown for each run. Every recorded play is
 *           read under the engine's final-scene rule (plays recorded before the rule existed are
 *           raw; the rule changes nothing on one already read). `report --raw` skips it.
 *
 * Every play is a full model call. Do not `run` without the owner's OK for the spend. The script
 * refuses to go past MAX_TOTAL_RUNS recorded runs in its output folder (raise FOLD_MEASURE_CAP only
 * with the owner's word).
 *
 *   ENV_FILE=<env file> scripts/run-with-env.sh node_modules/.bin/tsx --tsconfig tsconfig.json \
 *     scripts/measure-fold-plays.ts run --spend-ok --label A --path <storage path> --runs 2 \
 *     --plan 0:7,0:8,0:9,0.7:7,0.7:8,0.7:9          # temperature:seed per play
 *
 *   node_modules/.bin/tsx --tsconfig tsconfig.json scripts/measure-fold-plays.ts report
 */
import fs from "node:fs";
import path from "node:path";
import { runPredictionPipeline } from "@/lib/engine/pipeline";
import { DEFAULT_PERSONA_WEIGHT_CONFIG, resolveWeights, type PersonaWeights } from "@/lib/engine/persona-weights";
import type { AnalysisInput, SegmentGrid } from "@/lib/engine/types";
import { adaptFoldToPass2Results } from "@/lib/engine/wave3/fold";
import { combineFoldPlays, watchedThroughFinalScene, type FoldPlay } from "@/lib/engine/wave3/fold-plays";
import type { FoldResponse } from "@/lib/engine/wave3/fold-prompts";
import { selectPersonaSlots, type PersonaSlot } from "@/lib/engine/wave3/persona-registry";
import { assembleHeatmapPayload } from "@/lib/engine/wave3/weighted-aggregator";
import { avgWatchSeconds } from "@/lib/result/avg-watch";
import { audienceOf, watchingAt } from "@/lib/result/curve";
import { headlineOf } from "@/lib/result/headline";
import type { ResultRow } from "@/lib/result/types";
import { verdictOf } from "@/lib/result/verdict";

const OUT_DIR = ".scratch/fold-plays";
const MAX_TOTAL_RUNS = Number(process.env.FOLD_MEASURE_CAP) || 14;
const MAX_PLAYS_PER_RUN = 6;

type RecordedPlay = FoldPlay & { fold: FoldResponse | null; cost_cents: number; ms: number };
type RunRecord = {
  label: string;
  storagePath: string;
  at: string;
  total_ms: number;
  content_type: string | null;
  niche: string | null;
  segments: SegmentGrid[];
  slots: Array<Pick<PersonaSlot, "persona_id" | "archetype" | "slot_type" | "niche">>;
  plays: RecordedPlay[];
  fold_cost_cents: number;
  other_cost_cents: number;
  fold_warnings: string[];
};

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};

function recordedRuns(): RunRecord[] {
  if (!fs.existsSync(OUT_DIR)) return [];
  return fs
    .readdirSync(OUT_DIR)
    .filter((f) => f.endsWith(".jsonl"))
    .sort()
    .flatMap((f) => fs.readFileSync(path.join(OUT_DIR, f), "utf8").split("\n").filter(Boolean))
    .map((line) => JSON.parse(line) as RunRecord);
}

// ---------------------------------------------------------------------------
// The result page's numbers for one audience, with the page's own code.
// ---------------------------------------------------------------------------

type PageNumbers = { finish: number; at3: number; avg: number; sentence: string };

function weightsOf(run: RunRecord): PersonaWeights {
  return resolveWeights(DEFAULT_PERSONA_WEIGHT_CONFIG, { niche: run.niche ?? undefined }).weights;
}

function pageNumbers(fold: FoldResponse, run: RunRecord): PageNumbers | null {
  const slots = run.slots as PersonaSlot[];
  const pass2 = adaptFoldToPass2Results(fold, slots, run.segments);
  const heatmap = assembleHeatmapPayload(pass2, run.segments, weightsOf(run), "default");
  const audience = audienceOf({ heatmap } as unknown as ResultRow);
  if (!audience) return null;
  return {
    finish: headlineOf(audience).value,
    at3: Math.round(watchingAt(audience.points, Math.min(3, audience.clipS))),
    avg: Math.round(avgWatchSeconds(audience) * 10) / 10,
    sentence: verdictOf(audience).sentence,
  };
}

// ---------------------------------------------------------------------------
// run — PAID
// ---------------------------------------------------------------------------

async function run(): Promise<void> {
  if (!process.argv.includes("--spend-ok")) throw new Error("run is PAID: pass --spend-ok once the owner has agreed to the spend");
  const label = arg("label");
  const storagePath = arg("path");
  const runs = Number(arg("runs"));
  const plan: FoldPlay[] = (arg("plan") ?? "").split(",").filter(Boolean).map((p) => {
    const [temperature, seed] = p.split(":").map(Number);
    if (!Number.isFinite(temperature) || !Number.isInteger(seed)) throw new Error(`bad play "${p}", want temperature:seed`);
    return { temperature: temperature!, seed: seed! };
  });
  if (!label || !storagePath || !Number.isInteger(runs) || runs < 1) throw new Error("usage: run --spend-ok --label <name> --path <storage path> --runs <n> --plan <t:seed,...>");
  if (plan.length < 1 || plan.length > MAX_PLAYS_PER_RUN) throw new Error(`a run takes 1 to ${MAX_PLAYS_PER_RUN} plays, got ${plan.length}`);
  const done = recordedRuns().length;
  if (done + runs > MAX_TOTAL_RUNS) throw new Error(`${done} runs recorded, ${runs} asked: over the cap of ${MAX_TOTAL_RUNS}`);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, `${label}-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);

  for (let i = 1; i <= runs; i++) {
    const t0 = Date.now();
    const input = { input_mode: "video_upload", video_storage_path: storagePath, content_type: "video" } as AnalysisInput;
    const result = await runPredictionPipeline(input, { requestId: `foldplays-${Date.now()}`, bypassCache: true, foldPlays: plan });
    const fold = result.foldOutcome;
    const contentType = result.wave0Result?.content_type?.type ?? null;
    const niche = result.wave0Result?.niche?.primary_slug ?? null;
    const record: RunRecord = {
      label,
      storagePath,
      at: new Date().toISOString(),
      total_ms: Date.now() - t0,
      content_type: contentType,
      niche,
      segments: result.segments ?? [],
      slots: selectPersonaSlots(contentType, niche).map(({ persona_id, archetype, slot_type, niche: slotNiche }) => ({
        persona_id,
        archetype,
        slot_type,
        niche: slotNiche,
      })),
      plays: fold?.plays ?? [],
      fold_cost_cents: fold?.cost_cents ?? 0,
      other_cost_cents: (result.geminiResult.cost_cents ?? 0) + (result.deepseekResult?.cost_cents ?? 0),
      fold_warnings: (fold?.warnings ?? []).map((w) => w.replace(/\s+/g, " ").slice(0, 240)),
    };
    fs.appendFileSync(out, JSON.stringify(record) + "\n");

    const perPlay = record.plays.map((p) => {
      const n = p.fold ? pageNumbers(p.fold, record) : null;
      return `t${p.temperature}/s${p.seed}=${n ? `${n.finish}%` : "FAILED"}(${(p.ms / 1000).toFixed(0)}s)`;
    });
    console.log(
      `[${label} #${i}] scenes=${record.segments.length} type=${contentType} ${perPlay.join(" ")} | fold ${record.fold_cost_cents.toFixed(2)}c + other ${record.other_cost_cents.toFixed(2)}c | ${(record.total_ms / 1000).toFixed(0)}s`,
    );
  }
  console.log(`\nrecorded → ${out}  (${done + runs} of ${MAX_TOTAL_RUNS} runs used)`);
}

// ---------------------------------------------------------------------------
// report — FREE
// ---------------------------------------------------------------------------

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
const sd = (v: number[]) => (v.length < 2 ? 0 : Math.sqrt(v.reduce((s, x) => s + (x - mean(v)) ** 2, 0) / (v.length - 1)));
const line = (name: string, v: number[]) =>
  v.length === 0
    ? `${name}: no data`
    : `${name}: [${v.join(", ")}]  mean ${mean(v).toFixed(1)}  sd ${sd(v).toFixed(1)}  range ${Math.min(...v)}–${Math.max(...v)}`;

/** Every way to pick k items of a list, in order. */
function choose<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...choose(rest, k - 1).map((c) => [first!, ...c]), ...choose(rest, k)];
}

function report(): void {
  const runs = recordedRuns();
  if (runs.length === 0) return console.log(`nothing recorded in ${OUT_DIR}`);
  const raw = process.argv.includes("--raw");
  const read = (fold: FoldResponse) => (raw ? fold : watchedThroughFinalScene(fold));
  console.log(raw ? "plays AS RECORDED (no final-scene rule)" : "plays read under the final-scene rule");
  for (const label of [...new Set(runs.map((r) => r.label))]) {
    const mine = runs.filter((r) => r.label === label);
    const plays = mine.flatMap((r) => r.plays);
    console.log(`\n================ ${label}: ${mine.length} runs, ${plays.length} plays (${plays.filter((p) => !p.fold).length} failed) ================`);
    console.log(`scenes per run: ${mine.map((r) => r.segments.length).join(", ")}   scene starts: ${[...new Set(mine.map((r) => r.segments.map((s) => s.t_start).join("/")))].join("  |  ")}`);
    console.log(`slowest play per run (s): ${mine.map((r) => Math.round(Math.max(...r.plays.map((p) => p.ms)) / 1000)).join(", ")}   fastest: ${mine.map((r) => Math.round(Math.min(...r.plays.map((p) => p.ms)) / 1000)).join(", ")}`);
    console.log(`cost per play (c): mean ${mean(plays.map((p) => p.cost_cents)).toFixed(3)}   rest of a run (c): mean ${mean(mine.map((r) => r.other_cost_cents)).toFixed(3)}`);

    for (const temperature of [...new Set(plays.map((p) => p.temperature))].sort()) {
      console.log(`\n--- plays at temperature ${temperature} ---`);
      const arm = mine
        .map((r) => ({ run: r, folds: r.plays.filter((p) => p.temperature === temperature && p.fold).map((p) => read(p.fold!)) }))
        .filter((a) => a.folds.length > 0);
      const most = Math.max(...arm.map((a) => a.folds.length));

      // Per run: what each single play showed.
      for (const [i, a] of arm.entries()) {
        const each = a.folds.map((f) => pageNumbers(f, a.run)).filter((n): n is PageNumbers => n !== null);
        console.log(`  run ${i + 1}: finish ${each.map((n) => n.finish).join(", ")} | at 3s ${each.map((n) => n.at3).join(", ")} | avg watch ${each.map((n) => n.avg).join(", ")}`);
      }

      for (const k of [1, 3, 5].filter((n) => n <= most)) {
        // What a run of k plays would have shown: the first k plays of each run (as prod would make them).
        const first = arm.flatMap((a) => {
          if (a.folds.length < k) return [];
          const n = pageNumbers(combineFoldPlays(a.folds.slice(0, k), a.run.slots as PersonaSlot[]), a.run);
          return n ? [n] : [];
        });
        // The same over EVERY choice of k plays in each run: more values, so a firmer spread.
        const every = arm.flatMap((a) =>
          choose(a.folds, k).flatMap((subset) => {
            const n = pageNumbers(combineFoldPlays(subset, a.run.slots as PersonaSlot[]), a.run);
            return n ? [n] : [];
          }),
        );
        // For comparison: the plain average of the k plays' own numbers.
        const averaged = arm.flatMap((a) =>
          choose(a.folds, k).flatMap((subset) => {
            const each = subset.map((f) => pageNumbers(f, a.run)).filter((n): n is PageNumbers => n !== null);
            return each.length === subset.length ? [Math.round(mean(each.map((n) => n.finish)))] : [];
          }),
        );
        console.log(`\n  ${k} play${k > 1 ? "s, each viewer's middle result" : ""}:`);
        console.log("    " + line("finish %, first plays of each run", first.map((n) => n.finish)));
        console.log("    " + line("finish %, every choice of plays  ", every.map((n) => n.finish)));
        console.log("    " + line("at 3 s %, every choice           ", every.map((n) => n.at3)));
        console.log("    " + line("avg watch s, every choice        ", every.map((n) => n.avg)));
        if (k > 1) console.log("    " + line("finish %, plain AVERAGE instead  ", averaged));
        const sentences = new Map<string, number>();
        for (const n of every) sentences.set(n.sentence, (sentences.get(n.sentence) ?? 0) + 1);
        console.log(`    sentences: ${[...sentences].map(([s, c]) => `${c}× "${s}"`).join("  ")}`);
      }
    }
    const warned = mine.flatMap((r) => r.fold_warnings);
    if (warned.length > 0) console.log(`\nwarnings (${warned.length}):\n  ` + [...new Set(warned)].slice(0, 12).join("\n  "));
  }
}

async function main(): Promise<void> {
  const mode = process.argv[2];
  if (mode === "run") return run();
  if (mode === "report") return report();
  console.log("usage: measure-fold-plays.ts run|report");
}

main().catch((e) => {
  console.error("FAILED", String(e).slice(0, 600));
  process.exit(1);
});
