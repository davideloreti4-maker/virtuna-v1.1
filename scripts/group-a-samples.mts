// scripts/group-a-samples.mts
/**
 * Part 1a-ii live sample: each Group A role's real entry function, 3 asks, run on the OLD model
 * (QWEN_ROLE_<ROLE>=qwen3.7-flash) and the NEW one (the registry default, qwen3.8-flash), alternating
 * old/new per ask. Real client, real meter; the ledger writer is swapped for an in-memory one, so no
 * row reaches the database. Inputs are synthetic. Spend: a few cents (spend cap below).
 *
 *   node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/group-a-samples.mts [--only=<role>]
 *
 * Writes .scratch/engine-program/group-a-samples.json and prints a per-role table.
 *
 * `chat.fallback` has two entries: open chat, and persona chat (labels `persona: …`), its live path.
 *
 * Not sampled here: `decode.live` (decodeVideo has no caller in src/) and `chat.anonymous` (Task 5 runs
 * its gate, scripts/live-chat-anon.mjs, through a dev server).
 */
import * as nodeModule from "node:module";
import { pathToFileURL } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
import { _setCostWriterForTest, type CostRow } from "@/lib/billing/cost-ledger";
import { roleEnvKey, roleModel, type Role } from "@/lib/engine/qwen/roles";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { CREATIVE_TOOLS, type CreativeTool } from "@/lib/engine/qwen/creative";
import { analyzeStrategy } from "@/lib/ai/strategy-analysis";
import { explainViralVideos, analyzeHashtagGap } from "@/lib/ai/viral-explainer";
import type { CompetitorContext, ViralVideoInput } from "@/lib/ai/types";
import { judgeThesisInversion } from "@/lib/tools/runners/checkable-judge";
import { extractTeardowns, isUsableTeardown, type ExtractionInput } from "@/lib/grounding/extract";
import { adaptCorpusBlock, type AdaptCorpusInput } from "@/lib/grounding/adapt";
import type { RetrievedExample } from "@/lib/grounding/types";
import { generateAdaptConcepts } from "@/lib/engine/remix/adapt";
import { reviseBeats, type ReviseInput } from "@/lib/engine/remix/revise";
import type { AdaptInput, AdaptedBeat } from "@/lib/engine/remix/decode-types";
import type { BlueprintBeat, SourceBlueprint } from "@/lib/engine/remix/blueprint";
import { callModelJSON, firstClusterPrompt, FirstClusterSchema } from "@/lib/content-pillars/cluster";
import type { AccountPost } from "@/lib/account-metrics/account-posts-repo";
import { buildChatSystemContext, type AnalysisRow } from "@/lib/chat/seed-context";
import { runChatPipeline } from "@/lib/tools/runners/chat-runner";
import type { Message } from "@/lib/edit/agent/model";

const SPEND_CAP_USD = 0.75;
const OLD = "qwen3.7-flash";

const rows: CostRow[] = [];
_setCostWriterForTest({ insert: async (row) => { rows.push(row); }, markDelivered: async () => {} });

interface Ask { label: string; run: () => Promise<unknown> }
interface RoleSample { role: Role; env?: Record<string, string>; asks: Ask[] }

interface SampleCall {
  role: string; ask: string; arm: "old" | "new"; model: string; ms: number; usd: number;
  inputTokens: number; outputTokens: number; cachedTokens: number; calls: number; ok: boolean; output: string; error?: string;
}

const usable = (v: unknown): boolean =>
  v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0);

async function runOne(sample: RoleSample, ask: Ask, arm: "old" | "new"): Promise<SampleCall> {
  const key = roleEnvKey(sample.role);
  const saved: Record<string, string | undefined> = {};
  const env = { ...(sample.env ?? {}), ...(arm === "old" ? { [key]: OLD } : {}) };
  for (const [k, v] of Object.entries(env)) { saved[k] = process.env[k]; process.env[k] = v; }
  if (arm === "new") delete process.env[key];
  const before = rows.length;
  const started = Date.now();
  let output: unknown; let error: string | undefined;
  try { output = await ask.run(); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  const ms = Date.now() - started;
  await new Promise((r) => setTimeout(r, 50)); // the meter writes after the response; let it land
  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  const mine = rows.slice(before);
  return {
    role: sample.role, ask: ask.label, arm,
    model: mine[0]?.model ?? (arm === "old" ? OLD : roleModel(sample.role)),
    ms,
    usd: mine.reduce((s, r) => s + Number(r.usd), 0),
    inputTokens: mine.reduce((s, r) => s + (r.input_tokens ?? 0), 0),
    outputTokens: mine.reduce((s, r) => s + (r.output_tokens ?? 0), 0),
    cachedTokens: mine.reduce((s, r) => s + (r.cached_input_tokens ?? 0), 0),
    calls: mine.length,
    ok: !error && usable(output),
    output: JSON.stringify(output ?? null).slice(0, 4000),
    ...(error ? { error } : {}),
  };
}

const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] ?? 0; };

async function main(): Promise<void> {
  const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  const out: SampleCall[] = [];
  let spent = 0;
  for (const sample of SAMPLES.filter((s) => !only || s.role === only)) {
    for (const ask of sample.asks) {
      for (const arm of ["old", "new"] as const) {
        if (spent > SPEND_CAP_USD) throw new Error(`spend cap ${SPEND_CAP_USD} reached at $${spent.toFixed(4)}`);
        const call = await runOne(sample, ask, arm);
        spent += call.usd;
        out.push(call);
        console.log(`${call.role.padEnd(18)} ${call.arm} ${String(call.ms).padStart(6)} ms  $${call.usd.toFixed(5)}  ${call.ok ? "ok" : "FAIL"}  ${ask.label}${call.error ? `  (${call.error.slice(0, 120)})` : ""}`);
      }
    }
  }
  mkdirSync(".scratch/engine-program", { recursive: true });
  writeFileSync(".scratch/engine-program/group-a-samples.json", JSON.stringify({ ranAt: new Date().toISOString(), calls: out }, null, 2));
  console.log("\nrole               arm  median ms  mean $     ok");
  for (const role of [...new Set(out.map((c) => c.role))]) {
    for (const arm of ["old", "new"] as const) {
      const cs = out.filter((c) => c.role === role && c.arm === arm);
      console.log(`${role.padEnd(18)} ${arm}  ${String(median(cs.map((c) => c.ms))).padStart(9)}  ${(cs.reduce((s, c) => s + c.usd, 0) / cs.length).toFixed(5)}  ${cs.filter((c) => c.ok).length}/${cs.length}`);
    }
  }
  console.log(`\ntotal spent $${spent.toFixed(4)}`);
}

/**
 * The role's own "usable" test (the brief's table). A result that fails it is thrown, so the line reads
 * FAIL and the result itself is kept in the error for Task 5.
 */
function need<T>(value: T, ok: (v: T) => boolean, what: string): T {
  if (!ok(value)) throw new Error(`not usable (${what}): ${JSON.stringify(value ?? null).slice(0, 3000)}`);
  return value;
}

/** QWEN_CREATIVE_TOOLS with one tool taken out, so that tool's flash fallback runs (creative.ts). */
const creativeWithout = (tool: CreativeTool): string => CREATIVE_TOOLS.filter((t) => t !== tool).join(",");

// ─── intelligence ───────────────────────────────────────────────────────────────────────────────

const COMPETITOR: CompetitorContext = {
  handle: "example_homeworkout_coach",
  followerCount: 48_200,
  heartCount: 1_310_000,
  videoCount: 214,
  bio: "15-minute workouts for busy parents. No gym, no excuses.",
  topHashtags: [
    { tag: "homeworkout", count: 88 },
    { tag: "busyparents", count: 41 },
    { tag: "fitover30", count: 37 },
    { tag: "noequipment", count: 29 },
    { tag: "15minworkout", count: 22 },
  ],
  cadence: { postsPerWeek: 4, postsPerMonth: 17 },
  engagementRate: 5.8,
  averageViews: 21_500,
  growthVelocity: { percentage: 12, direction: "up" },
  topVideoCaptions: [
    { caption: "The 12-minute living room workout I do while the kids nap #homeworkout #busyparents", views: 412_000 },
    { caption: "Stop doing crunches. Do these 3 moves instead #fitover30", views: 288_000 },
    { caption: "What I actually eat in a day as a mum of two who trains at home", views: 195_000 },
    { caption: "No equipment? Use a backpack full of books. Here's how #noequipment", views: 160_000 },
    { caption: "I tried 30 days of 15-minute workouts. Honest results.", views: 131_000 },
  ],
  durationBreakdown: [
    { label: "<15s", percentage: 30 },
    { label: "15-30s", percentage: 45 },
    { label: "30-60s", percentage: 20 },
    { label: ">60s", percentage: 5 },
  ],
};

const VIRAL: ViralVideoInput[] = [
  {
    caption: "The 12-minute living room workout I do while the kids nap #homeworkout #busyparents",
    views: 412_000, likes: 31_000, comments: 820, shares: 5_400, duration_seconds: 24,
    posted_at: "2026-10-04T07:15:00Z", hashtags: ["homeworkout", "busyparents"], viralMultiplier: 19.2,
  },
  {
    caption: "Stop doing crunches. Do these 3 moves instead #fitover30",
    views: 288_000, likes: 19_500, comments: 1_140, shares: 3_900, duration_seconds: 18,
    posted_at: "2026-10-19T18:40:00Z", hashtags: ["fitover30", "coretraining"], viralMultiplier: 13.4,
  },
  {
    caption: "No equipment? Use a backpack full of books. Here's how #noequipment",
    views: 160_000, likes: 11_200, comments: 430, shares: 2_100, duration_seconds: 33,
    posted_at: "2026-11-02T06:55:00Z", hashtags: ["noequipment", "homegym"], viralMultiplier: 7.4,
  },
];

// ─── judge.checkable ────────────────────────────────────────────────────────────────────────────

const JUDGE_ASKS: { ask: string; units: string[] }[] = [
  {
    ask: "hooks arguing that cardio is overrated for fat loss",
    units: [
      "Stop running for fat loss: your treadmill hour burns less than you think.",
      "Lifting three times a week beat my daily jogging, and the scale proved it.",
      "Cardio is the single best thing you can do to lose fat, so do more of it.",
      "Your daily step count matters more than any cardio class.",
    ],
  },
  {
    ask: "hooks arguing that Sunday meal prep is overrated",
    units: [
      "Sunday meal prep is why you hate your lunches by Wednesday.",
      "Cook twice a week instead of one giant Sunday batch.",
      "Sunday meal prep is the one habit that saved my budget, never skip it.",
      "You don't need twenty containers, you need three good sauces.",
    ],
  },
  {
    ask: "hooks arguing that vocabulary lists are overrated for learning Spanish",
    units: [
      "Stop memorising word lists: you'll forget most of them by Friday.",
      "Vocabulary lists are the fastest road to fluency, drill them every day.",
      "I learned more Spanish from one podcast than from 500 flashcards.",
      "Learn sentences, not words.",
    ],
  },
];

// ─── grounding.extract ──────────────────────────────────────────────────────────────────────────

const EXTRACT_BATCHES: { label: string; inputs: ExtractionInput[] }[] = [
  {
    label: "budget cooking outliers",
    inputs: [
      {
        caption: "3 dinners for under $10 total, nothing fancy #budgetmeals #cheapeats",
        hashtags: ["budgetmeals", "cheapeats", "mealprep"],
        opening: "I had ten dollars and three nights to feed two people. Here's exactly what I bought and what I made.",
        views: 420_000, multiplier: 6.2, baselineLabel: "vs followers",
      },
      {
        caption: "The pantry staple you're throwing away that makes every soup better",
        hashtags: ["kitchentips", "nowaste", "soup"],
        opening: "Stop throwing out your parmesan rinds. They're the reason restaurant soup tastes better than yours.",
        views: 185_000, multiplier: 4.1, baselineLabel: "vs niche",
      },
    ],
  },
  {
    label: "language tutor outliers",
    inputs: [
      {
        caption: "Spanish speakers never say this in real life 😅 #learnspanish",
        hashtags: ["learnspanish", "spanishteacher", "languagelearning"],
        opening: "Your textbook taught you this phrase. No one in Madrid has said it since 1985. Say this instead.",
        views: 610_000, multiplier: 9.8, baselineLabel: "vs followers",
      },
      {
        caption: "How I'd learn Spanish in 90 days if I started again",
        hashtags: ["spanish", "languagetips", "studywithme"],
        opening: "If I had to learn Spanish again from zero, I would not open a single app for the first month.",
        views: 240_000, multiplier: 3.6, baselineLabel: "vs niche",
      },
    ],
  },
  {
    label: "home workout outliers",
    inputs: [
      {
        caption: "Stop doing crunches. Do these 3 moves instead #fitover30",
        hashtags: ["fitover30", "coretraining", "homeworkout"],
        opening: "Crunches are the least useful ab exercise you can do. Here are three that actually work your core.",
        views: 288_000, multiplier: 13.4, baselineLabel: "vs followers",
      },
      {
        caption: "Day 1 vs day 30 of 15-minute workouts, no gym",
        hashtags: ["transformation", "homeworkout", "busyparents"],
        opening: null,
        views: 131_000, multiplier: 3.2, baselineLabel: "vs niche",
      },
    ],
  },
];

// ─── grounding.adapt ────────────────────────────────────────────────────────────────────────────

/** A proven exemplar's full anatomy, as gather-for-run hands it over (synthetic rows, no real handle). */
function exemplar(id: string, over: Partial<RetrievedExample>): RetrievedExample {
  return {
    teardownId: id,
    handle: `sample_creator_${id}`,
    videoUrl: null,
    coverUrl: null,
    platform: "tiktok",
    multiplier: 8,
    views: 500_000,
    baselineLabel: "vs followers",
    fitLabel: "adjacent",
    hookArchetype: "contrarian",
    format: "listicle",
    visualSetting: "studio_set",
    editingStyle: null,
    hookTechniques: [],
    niche: "health-fitness",
    similarity: 0.7,
    spokenHook: null,
    hookTemplate: null,
    template: null,
    idea: null,
    whyItWorks: null,
    sourcePool: "scraped",
    trustWeight: 0.6,
    fromPersonal: false,
    ...over,
  };
}

const ADAPT_EXAMPLES: RetrievedExample[] = [
  exemplar("a1", {
    hookArchetype: "contrarian", format: "listicle", niche: "health-fitness",
    spokenHook: "Crunches are the least useful ab exercise you can do.",
    hookTemplate: "[Common habit] is the least useful [thing] you can do.",
    template: {
      name: "Myth then three swaps", slots: [{ key: "habit", label: "the common habit", example: "crunches" }],
      skeleton: ["Hook: call the habit useless", "Proof: why it fails", "Three swaps", "Close: try it tonight"],
      guidance: "Use when the audience does a popular habit that gives poor results and a simple swap exists.",
    },
    idea: { seed: "ab training", angle: "the popular move is the weak one", belief: "crunches build a strong core", reality: "they barely load the deep core muscles", evidence: "a side-by-side of three better moves" },
    whyItWorks: "It attacks a habit most viewers do today, so they stay to learn what to do instead.",
  }),
  exemplar("a2", {
    hookArchetype: "case_study", format: "problem_solution", niche: "food-cooking", multiplier: 6.2,
    spokenHook: "I had ten dollars and three nights to feed two people.",
    hookTemplate: "I had [tight budget] and [time limit] to [goal].",
    template: {
      name: "Constraint challenge", slots: [{ key: "limit", label: "the constraint", example: "ten dollars" }],
      skeleton: ["Hook: state the constraint", "Show the haul", "Build each result", "Reveal the total"],
      guidance: "Use when a tight, concrete constraint makes the result surprising.",
    },
    idea: { seed: "cheap dinners", angle: "a hard limit", belief: "eating well costs a lot", reality: "three real dinners fit in ten dollars", evidence: "the receipt on screen" },
    whyItWorks: "A concrete limit creates a challenge the viewer wants to see solved.",
  }),
  exemplar("a3", {
    hookArchetype: "secret_reveal", format: "tutorial", niche: "education", multiplier: 9.8,
    spokenHook: "Your textbook taught you this phrase. No one says it anymore.",
    hookTemplate: "Your [old source] taught you [thing]. No one [does it] anymore.",
    template: {
      name: "Outdated advice correction", slots: [{ key: "source", label: "the outdated source", example: "your textbook" }],
      skeleton: ["Hook: the outdated thing", "What people say now", "Example in context", "Close: save this"],
      guidance: "Use when learners were taught something that real practice has moved past.",
    },
    idea: { seed: "phrases", angle: "outdated teaching", belief: "the textbook phrase is how people talk", reality: "native speakers use a different one", evidence: "a short street-style example" },
    whyItWorks: "It makes viewers doubt something they learned, and the fix is quick to take away.",
  }),
];

const SCRIPT_EXAMPLE_BEATS = [
  { name: "Hook", description: "names the mistake in one line", startSec: 0, endSec: 3 },
  { name: "Setup", description: "shows the usual way and its cost", startSec: 3, endSec: 9 },
  { name: "Turn", description: "reveals the better way", startSec: 9, endSec: 18 },
  { name: "Payoff", description: "shows the result side by side", startSec: 18, endSec: 25 },
  { name: "CTA", description: "asks viewers to try it and comment", startSec: 25, endSec: 28 },
];

function adaptInput(skill: AdaptCorpusInput["skill"], ask: string, niche: string, voice: string): AdaptCorpusInput {
  const examples = skill === "script"
    ? ADAPT_EXAMPLES.map((ex) => ({ ...ex, template: ex.template ? { ...ex.template, beats: SCRIPT_EXAMPLE_BEATS } : null }))
    : ADAPT_EXAMPLES;
  return {
    skill, ask, niche, platform: "tiktok",
    profile: { niche_primary: niche, target_audience: "beginners with little time", writing_voice_description: voice },
    examples,
  };
}

const ADAPT_INPUTS = [
  adaptInput("hooks", "hooks about why most people's sourdough fails", "food-cooking", "warm, plain, a little self-mocking"),
  adaptInput("ideas", "video ideas for a beginner guitar teacher", "music-education", "patient, direct, no jargon"),
  adaptInput("script", "a script on fixing a slow home wifi without buying anything", "tech-diy", "fast, practical, dry humour"),
];

// ─── write.fallback / remix.revise ──────────────────────────────────────────────────────────────

function beat(
  index: number, t_start: number, t_end: number, role: BlueprintBeat["role"], spoken: string | null,
  visual_event: string, on_screen_text: string | null = null, weakness: BlueprintBeat["weakness"] = null,
): BlueprintBeat {
  return {
    index, t_start, t_end, duration_s: Math.round((t_end - t_start) * 10) / 10, spoken_span_s: null, role, spoken,
    on_screen_text, visual_event, audio_event: spoken ? "voice" : "music under", cuts: 1, weakness,
  };
}

function blueprint(beats: BlueprintBeat[]): SourceBlueprint {
  const words = beats.reduce((n, b) => n + (b.spoken?.split(/\s+/).length ?? 0), 0);
  const duration = beats.at(-1)!.t_end;
  return { duration_s: duration, words_per_second: Math.round((words / duration) * 10) / 10, has_speech: true, beats, from_fixed_buckets: false };
}

const BP_MYTH = blueprint([
  beat(0, 0, 2.4, "hook", "Crunches are the least useful ab exercise you can do.", "tight crop on face, hard cut in", "STOP"),
  beat(1, 2.4, 7, "setup", "Most people do a hundred a day and wonder why nothing changes.", "wide shot doing fast crunches"),
  beat(2, 7, 15, "turn", "Your deep core barely works during a crunch. These three moves load it properly.", "split screen, three moves",
    null, { factor: "Completion Pull", score: 4, tip: "show the first move 1s earlier" }),
  beat(3, 15, 22, "payoff", "Dead bug, side plank, bear crawl. Thirty seconds each.", "each move demonstrated in sequence", "DEAD BUG · SIDE PLANK · BEAR CRAWL"),
  beat(4, 22, 25, "close", "Try it tonight and tell me which one burned.", "point at camera"),
]);

const BP_DAY = blueprint([
  beat(0, 0, 3, "hook", "This is what a 6am to 9am looks like when you work two jobs.", "alarm clock close-up, then face", "6:00 AM"),
  beat(1, 3, 10, "setup", "Coffee, twenty minutes of email, then the first shift starts.", "quick cuts of kitchen and laptop"),
  beat(2, 10, 18, "turn", "The trick is I plan the whole day the night before, in five minutes.", "notebook on the table, handwritten list"),
  beat(3, 18, 24, "close", "Steal my five-minute plan, it's in the comments.", "walking out the door"),
]);

const BP_BEFORE_AFTER = blueprint([
  beat(0, 0, 2, "hook", "Day one versus day thirty.", "split screen, before and after", "DAY 1 → DAY 30"),
  beat(1, 2, 6, "setup", "I almost gave up in week one.", "shaky handheld, dim room"),
  beat(2, 6, 12, "setup", "Then I changed one thing: same time every day.", "calendar with ticks"),
  beat(3, 12, 18, "turn", "By week three it stopped feeling like effort.", "time-lapse montage"),
  beat(4, 18, 24, "payoff", "Here is the full thirty days in ten seconds.", "fast montage to final shot"),
  beat(5, 24, 27, "close", "Start tomorrow. Same time.", "freeze frame on final look", "SAME TIME. EVERY DAY."),
]);

const REMIX_INPUTS: { label: string; input: AdaptInput }[] = [
  {
    label: "ab myth source → budget cooking niche",
    input: {
      niche: "budget cooking", blueprint: BP_MYTH, target: null,
      hook_pattern: "Opens by calling a habit most viewers do 'the least useful' option, face close to camera.",
      structure: "Five beats in 25 seconds: myth, common practice, reason, three swaps, challenge.",
      the_turn: "The reason the habit fails is stated plainly, then three alternatives appear at once.",
      emotional_beat: "Mild guilt turns into relief: there is an easy fix.",
      repeatable: [{ label: "myth then three swaps", why_repeatable: "any niche has a popular habit with better alternatives" }],
    },
  },
  {
    label: "two-jobs morning source → language tutor",
    input: {
      niche: "language tutoring", blueprint: BP_DAY, target: "a Spanish tutor showing how she preps a lesson in her lunch break",
      hook_pattern: "A time stamp and a hard situation stated in the first line.",
      structure: "Four beats in 24 seconds: situation, routine, the trick, a handoff to the comments.",
      the_turn: "The routine is revealed to rest on one small planning habit.",
      emotional_beat: "Tiredness turns into control.",
      repeatable: [{ label: "day-in-the-life with one trick", why_repeatable: "the reveal of one habit works for any routine" }],
    },
  },
  {
    label: "30-day before/after source → plant care",
    input: {
      niche: "home plants", blueprint: BP_BEFORE_AFTER, target: "a home plant care account reviving a dying monstera",
      hook_pattern: "A before/after split screen with a day count on screen.",
      structure: "Six short beats: result first, struggle, one change, momentum, montage, command.",
      the_turn: "One rule (the same time every day) is named as the cause.",
      emotional_beat: "Doubt gives way to pride.",
      repeatable: [{ label: "result-first transformation", why_repeatable: "showing the end first works for any visible progress" }],
    },
  },
];

function current(lines: [string, string, string][]): AdaptedBeat[] {
  return lines.map(([spoken, on_screen_text, shot], index) => ({ index, spoken, on_screen_text, shot }));
}

/** The notes name a beat by what it says, not by a number: the prompt labels beats by their 0-based index (BEAT 1 is the second). */
const REVISE_INPUTS: { label: string; input: ReviseInput }[] = [
  {
    label: "budget cooking, the price line is too soft",
    input: {
      beats: BP_MYTH.beats.slice(0, 4),
      current: current([
        ["Buying pre-cut veg is the most expensive habit in your kitchen.", "STOP", "tight crop, hard cut in"],
        ["It's a bit pricier than whole veg, maybe.", "", "wide shot of a supermarket basket"],
        ["Whole carrots and onions cost a third and last twice as long.", "", "split screen, price tags"],
        ["Carrots, onions, cabbage. Ten minutes of chopping on Sunday.", "CARROTS · ONIONS · CABBAGE", "hands chopping in sequence"],
      ]),
      targets: [1],
      note: "the line about the price is too soft, say what it actually costs",
    },
  },
  {
    label: "language tutor, hook sounds like an ad + the plan line drags",
    input: {
      beats: BP_DAY.beats,
      current: current([
        ["Unlock fluency with my amazing lunch-break lesson system!", "12:30 PM", "clock close-up, then face"],
        ["Sandwich, then I open my notes for the four o'clock student.", "", "quick cuts of desk and notebook"],
        ["So basically what I do is I take the lesson and I sort of split it into three parts, like warm-up and then the main thing and then a little review at the end, which takes some time but it's worth it.", "", "notebook, handwritten plan"],
        ["My three-part plan is in the comments.", "", "walking back to the desk"],
      ]),
      targets: [0, 2],
      note: "the hook sounds like an ad and the lesson-plan line drags, make both shorter and plainer",
    },
  },
  {
    label: "plant care, ending just stops",
    input: {
      beats: BP_BEFORE_AFTER.beats.slice(0, 4),
      current: current([
        ["Day one versus day thirty of saving this monstera.", "DAY 1 → DAY 30", "split screen, before and after"],
        ["I almost threw it out in week one.", "", "handheld, drooping leaves"],
        ["Then I changed one thing: water only when the top two inches are dry.", "", "finger in the soil"],
        ["And yeah, that's it.", "", "static shot of the plant"],
      ]),
      targets: [3],
      note: "the ending needs a reason to follow, it just stops",
    },
  },
];

// ─── pillars ────────────────────────────────────────────────────────────────────────────────────

function posts(prefix: string, captions: string[]): AccountPost[] {
  return captions.map((caption, i) => ({
    post_id: `${prefix}-${i + 1}`, caption, posted_at: null, views: 1_000 + i * 137, likes: 50 + i, comments: 3, shares: 1,
    saves: 2, hashtags: [], is_pinned: false, pillar_id: null,
  }));
}

const PILLAR_ACCOUNTS: { label: string; posts: AccountPost[] }[] = [
  {
    label: "home workout coach, 15 posts",
    posts: posts("hw", [
      "12-minute living room workout while the kids nap",
      "Stop doing crunches, do these 3 moves instead",
      "Why your squats hurt your knees (and the fix)",
      "What I eat in a day as a mum of two who trains at home",
      "No equipment? A backpack full of books works",
      "Honest results after 30 days of 15-minute workouts",
      "The push-up mistake almost everyone makes",
      "5-minute mobility routine before bed",
      "Protein myths I believed for years",
      "Bedtime chaos, then a 10-minute workout anyway",
      "Hip hinge form check: hand on the wall drill",
      "Grocery haul for a high-protein week on a budget",
      "Kids joined my workout and it went exactly as expected",
      "Full-body dumbbell circuit, 15 minutes, one pair of weights",
      "Is it bad to train every day? My honest take",
    ]),
  },
  {
    label: "budget cooking page, 15 posts",
    posts: posts("bc", [
      "3 dinners for under $10 total",
      "The parmesan rind trick for better soup",
      "Rating every supermarket own-brand pasta sauce",
      "Rice cooker meals for people with no time",
      "What $25 of groceries looks like this week",
      "Stop buying pre-cut veg, here's what it costs you",
      "One chicken, four meals",
      "My grandmother's lentil stew, costs under $4",
      "Store-brand vs name-brand taste test: ketchup",
      "Freezer meal prep in 45 minutes",
      "Cheapest high-protein breakfast I've found",
      "Leftover rice? Make this tonight",
      "Price check: is bulk buying actually cheaper?",
      "Lunchbox ideas that cost under $1 each",
      "Budget date night dinner at home",
    ]),
  },
  {
    label: "Spanish tutor, 15 posts",
    posts: posts("st", [
      "Spanish speakers never say this in real life",
      "How I'd learn Spanish in 90 days if I started again",
      "Ser vs estar in 30 seconds",
      "3 phrases to sound less like a textbook",
      "Mistakes my students make in their first month",
      "Rolling your R: the drill that finally works",
      "Mexico vs Spain: same word, different meaning",
      "My lesson plan for an absolute beginner",
      "Stop translating in your head, try this instead",
      "Spanish slang my students asked about this week",
      "Subjunctive explained with one example",
      "What a real online lesson looks like",
      "How to order coffee like a local in Madrid",
      "Podcasts I recommend to intermediate learners",
      "Why flashcards stopped working for you",
    ]),
  },
];

// ─── chat.analyze ───────────────────────────────────────────────────────────────────────────────

const ANALYSIS_ROW: AnalysisRow = {
  overall_score: 58,
  confidence: 0.7,
  content_text: "POV: you tried to meal prep a whole week on $25. Here's what I bought and what I made. #budgetmeals",
  apollo_reasoning: {
    composite_score: 56,
    ceiling_capper: "Slow hook: the price lands after 4 seconds",
    confidence_scope: "high",
    platform_note: "Budget food content is crowded on TikTok this month",
    dimensions: [
      { name: "Hook strength", score: 4, rationale: "The $25 promise comes too late to stop the scroll" },
      { name: "Pacing", score: 6, rationale: "The haul section runs long before the first meal" },
      { name: "Authenticity", score: 8, rationale: "Real receipts and a real kitchen read as honest" },
    ],
    rewrites: [
      { label: "Hook rewrite", original: "POV: you tried to meal prep a whole week", rewrite: "$25. Seven days. Here's every meal." },
    ],
  },
  behavioral_predictions: { swipe_rate: 0.52, watch_through: 0.28 },
  heatmap: {
    weighted_curve: [70, 52, 48, 40, 33],
    segments: [
      { label: "Intro", score: 5, reaction: "unsure", spoken_text: "So this week I wanted to try something" },
      { label: "Haul", score: 5, reaction: "drifting", spoken_text: "Rice, lentils, two onions, a bag of carrots" },
      { label: "Meals", score: 7, reaction: "interested", spoken_text: "Day one is the lentil stew" },
    ],
  },
};

async function askAnalysisChat(question: string): Promise<string> {
  const messages = [
    { role: "system" as const, content: buildChatSystemContext(ANALYSIS_ROW, null) },
    { role: "user" as const, content: question },
  ];
  // The route's request, as api/analyze/[id]/chat/route.ts sends it.
  const chatParams = {
    model: roleModel("chat.analyze"),
    messages,
    stream: true as const,
    temperature: 0.3,
    max_tokens: 2000,
  };
  (chatParams as Record<string, unknown>).enable_thinking = false;
  const stream = await getQwenClient().chat.completions.create(chatParams);
  let text = "";
  for await (const chunk of stream) text += chunk.choices[0]?.delta?.content ?? "";
  return text;
}

// ─── edit.agent ─────────────────────────────────────────────────────────────────────────────────

const STYLE_WORDS = [
  "I want it calm and clean, like a study vlog. Small white captions near the bottom, a few words at a time, no zooms, and a soft warm look if you can.",
  "Make it loud and fast, big bold captions in the middle, one word at a time with yellow on the word I'm saying, lots of zooms, and short pauses.",
  "Keep it simple and serious, it's a money explainer. Normal subtitles, nothing fancy, a title at the start, black and white would be nice, and some background music.",
];

// words.ts reaches the stills' client (edit/agent/loop.ts → edit/worker/stills.ts), which is `import "server-only"`: Next
// resolves that itself and it is no package here, so it gets the suite's empty stand-in, as scripts/edit-agent-smoke.ts does,
// and the edit modules are imported after it (in askStyle). Node 25 has `registerHooks`; the repo's @types/node does not name it.
type Hooks = { resolve: (specifier: string, context: unknown, next: (specifier: string, context: unknown) => unknown) => unknown };
(nodeModule as unknown as { registerHooks: (hooks: Hooks) => void }).registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "server-only" ? { url: pathToFileURL("src/__mocks__/server-only.ts").href, shortCircuit: true } : next(specifier, context),
});

async function askStyle(words: string): Promise<unknown> {
  const { askQwen } = await import("@/lib/edit/agent/model");
  const { WORDS_LIMITS, WordsAnswerSchema, wordsPrompt } = await import("@/lib/edit/style/words");
  const { readAnswer } = await import("@/lib/edit/agent/loop");
  // The words step's own messages (words.ts styleOfWords, its first round).
  const messages: Message[] = [
    { role: "system", content: wordsPrompt() },
    { role: "user", content: `The creator's words: ${JSON.stringify(words)}` },
  ];
  const asked = await askQwen(messages, { maxTokens: WORDS_LIMITS.maxTokens, thinking: false });
  const read = readAnswer(asked.text, WordsAnswerSchema);
  if (!read.ok) throw new Error(`answer not readable: ${read.error} | text: ${asked.text.slice(0, 1500)}`);
  return { answer: read.value, truncated: asked.truncated === true };
}

// ─── the samples ────────────────────────────────────────────────────────────────────────────────

const SAMPLES: RoleSample[] = [
  {
    role: "intelligence",
    asks: [
      { label: "home workout coach strategy", run: async () => (await analyzeStrategy(COMPETITOR)).analysis },
      { label: "3 viral videos explained", run: async () => (await explainViralVideos(COMPETITOR.handle, COMPETITOR.averageViews ?? 0, VIRAL)).analysis },
      {
        label: "hashtag gap",
        run: async () => (await analyzeHashtagGap(
          COMPETITOR.handle,
          [{ tag: "busyparents", count: 41 }, { tag: "fitover30", count: 37 }, { tag: "15minworkout", count: 22 }],
          [{ tag: "gymlife", count: 30 }, { tag: "bodybuilding", count: 18 }],
          [{ tag: "homeworkout", competitorCount: 88, userCount: 12 }, { tag: "noequipment", competitorCount: 29, userCount: 4 }],
        )).analysis,
      },
    ],
  },
  {
    role: "judge.checkable",
    asks: JUDGE_ASKS.map(({ ask, units }) => ({
      label: ask,
      run: async () => need(await judgeThesisInversion(ask, units), (v) => Array.isArray(v) && v.length === units.length, `a boolean[] of ${units.length}`),
    })),
  },
  {
    role: "grounding.extract",
    asks: EXTRACT_BATCHES.map(({ label, inputs }) => ({
      label,
      run: async () => need(await extractTeardowns(inputs), (v) => v.length === inputs.length && v.every(isUsableTeardown), "every teardown usable"),
    })),
  },
  ...ADAPT_INPUTS.map((input): RoleSample => ({
    role: "grounding.adapt",
    env: { QWEN_CREATIVE_TOOLS: creativeWithout(input.skill) },
    asks: [{
      label: `${input.skill}: ${input.ask}`,
      run: async () => {
        const block = await adaptCorpusBlock(input);
        return need({ adapted: block.adapted, corpus: block.corpus, used: block.used.map((e) => e.teardownId) }, (v) => v.adapted === true, "adapted === true");
      },
    }],
  })),
  {
    role: "write.fallback",
    env: { QWEN_CREATIVE_TOOLS: creativeWithout("remix") },
    asks: REMIX_INPUTS.map(({ label, input }) => ({ label, run: () => generateAdaptConcepts(input) })),
  },
  {
    role: "remix.revise",
    env: { QWEN_CREATIVE_TOOLS: creativeWithout("remix") },
    asks: REVISE_INPUTS.map(({ label, input }) => ({ label, run: () => reviseBeats(input) })),
  },
  {
    role: "pillars",
    asks: PILLAR_ACCOUNTS.map(({ label, posts: p }) => ({
      label,
      run: async () => need(await callModelJSON(firstClusterPrompt(p), FirstClusterSchema), (v) => v.pillars.length >= 2, "pillars.length >= 2"),
    })),
  },
  {
    role: "chat.analyze",
    asks: ["why did the hook score low?", "what would you change first?", "is this ready to post?"].map((q) => ({
      label: q,
      run: async () => need(await askAnalysisChat(q), (t) => t.trim().length > 0, "non-empty text"),
    })),
  },
  {
    role: "chat.fallback",
    asks: ([
      ["how often should a new cooking account post?", "tiktok"],
      ["why do my reels stop at 300 views?", "instagram"], // reels: an Instagram question
      ["what should my first 10 videos be about as a language tutor?", "tiktok"],
    ] as const).map(([ask, platform]) => ({
      label: ask,
      run: async () => {
        const result = await runChatPipeline(
          { ask, platform, profileRow: null, priorTurns: [], audience: null },
          () => {},
          // The corpus pull reads the database; it runs only with GROUNDING_CHAT_PREFLIGHT=true, and is faked anyway.
          { gatherReferences: async () => ({ references: [], toolCalls: [] }) },
        );
        return need(result, (r) => r.fullContent.trim().length > 0, "non-empty fullContent");
      },
    })),
  },
  {
    // Persona and meet chat (PersonaChatDrawer) send `personaGrounding`, so this is chat.fallback's live path.
    role: "chat.fallback",
    asks: [
      "why did you scroll past my last video?",
      "would you watch a 60-second version of this?",
      "what would make you follow me?",
    ].map((ask) => ({
      label: `persona: ${ask}`,
      run: async () => {
        const result = await runChatPipeline(
          {
            ask, platform: "tiktok", profileRow: null, priorTurns: [], audience: null,
            personaGrounding: {
              archetype: "tough_crowd",
              personaName: "Jordan",
              reactionToConcept: { verdict: "scroll", quote: "Another pantry tour. The first two seconds told me nothing new." },
              conceptText: "Budget cooking: I show my whole pantry, then cook one $3 dinner from it in 10 minutes.",
            },
          },
          () => {},
          { gatherReferences: async () => ({ references: [], toolCalls: [] }) },
        );
        return need(result, (r) => r.fullContent.trim().length > 0, "non-empty fullContent");
      },
    })),
  },
  {
    role: "edit.agent",
    asks: STYLE_WORDS.map((words, i) => ({ label: `style words ${i + 1}`, run: () => askStyle(words) })),
  },
];

// SAMPLES is defined above (Step 3).
await main();
