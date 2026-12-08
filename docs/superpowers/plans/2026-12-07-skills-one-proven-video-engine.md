# One Proven Video per Run (Engine, PR 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every hooks / ideas / script run is built on ONE proven video, attached server-side to every item it returns, so attribution is 100 % by construction.

**Architecture:** The shared grounding seam `gatherCorpusForRun` gains a `single` mode: after retrieval it picks one source (`pickSource`), falls back to the nearest proven row when nothing qualifies, honours a source pinned upstream (a script from a hook keeps the hook's video), builds a one-video corpus with a remix header, and reports the source. The three runners attach that source's receipt to every item and stop asking the model for `sourceIndex`. Routes resolve the pinned source from the thread's own cards and stream a `source` SSE frame.

**Tech Stack:** Next.js 15 route handlers (SSE), TypeScript, zod, Supabase (pgvector corpus `outlier_teardowns`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-skills-proven-video-and-steps-design.md` §1.

## Global Constraints

- One proven video per run; every item of a run carries the same proof (owner 2026-12-07).
- Only a row with `multiplier >= MIN_OUTLIER_MULTIPLIER` (3) may carry its number (WARRANT vs CLAIM); `buildProofFromSource` already enforces this — reuse it, never bypass it.
- A remix keeps the machine and swaps the subject; never punish shared wording (owner 2026-08-12).
- Curated teardown prose is never shown; the source's own `spokenHook` (public words) may be (decision C).
- Flag-off (old look) renders exactly as before: no UI file changes in this PR.
- Degrade is honest and never blocks: a corpus failure runs ungrounded, as today.
- Tests exercise real behaviour; mocks only at I/O we cannot run (Qwen, Supabase, embeddings). Never `pkill -f vitest`.
- Run tools directly (`node node_modules/<bin>`), not through `npx` (its wrapper swallows output).
- Node here is 25: prefix every vitest command with `NODE_OPTIONS=--no-experimental-webstorage` (without it jsdom suites fail with `localStorage.* is not a function`). The commands below omit it for brevity — always add it.
- Commit format `type(scope): description`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commit only on this branch (`claude/skills-ui-ux-polish-7d9041`); push and PR only when the owner says so.

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/tools/proof-schema.ts` (modify) | `HookProof` gains optional `teardownId`, `spokenHook` |
| `src/lib/tools/runners/build-proof.ts` (modify) | `sourceProof(ex)` — the run source as a receipt |
| `src/lib/grounding/pick-source.ts` (create) | `pickSource(examples)` — the one-video rule, pure |
| `src/lib/grounding/prompt.ts` (modify) | single-source remix headers; `buildCorpusBlock(..., { single })` |
| `src/lib/grounding/fetch-source.ts` (create) | `fetchTeardownExample(id)` — a pinned source by row id |
| `src/lib/grounding/gather-for-run.ts` (modify) | `single`, `pinnedSourceId`, `onSource`; result `source` |
| `src/lib/grounding/anchor-source.ts` (create) | `sourceIdForAnchor(messages, anchor)` — pure thread lookup |
| `src/lib/tools/runners/{hooks,ideas,script}-runner.ts` (modify) | pass single mode; attach the run proof to every item |
| `src/lib/tools/skill-dispatch.ts` (modify) | context `anchorSourceId`, `onSource`; forward to runners |
| `src/app/api/tools/{chat,hooks,ideas,script}/route.ts` (modify) | resolve pinned source; `send("source", proof)` |

---

### Task 1: The pick rule and the source receipt

**Files:**
- Create: `src/lib/grounding/pick-source.ts`
- Modify: `src/lib/tools/proof-schema.ts` (the `HookProofSchema` object, after `fitLabel`)
- Modify: `src/lib/tools/runners/build-proof.ts` (append `sourceProof`)
- Test: `src/lib/grounding/__tests__/pick-source.test.ts` (create)

**Interfaces:**
- Produces: `pickSource(examples: readonly RetrievedExample[]): RetrievedExample | null`
- Produces: `sourceProof(ex: RetrievedExample): HookProof | null` (adds `teardownId`, `spokenHook`)
- Produces: `HookProof.teardownId?: string | null`, `HookProof.spokenHook?: string | null`

- [ ] **Step 0: Set up the worktree** (it has no `node_modules`; a worktree shares neither deps nor `.env.local`)

```bash
pnpm install --prefer-offline && git checkout -- pnpm-lock.yaml
ls node_modules/vitest/vitest.mjs node_modules/typescript/bin/tsc node_modules/next/dist/bin/next
```
Expected: the three paths print. (`pnpm install` rewrites the tracked lockfile; the checkout restores it.)

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/grounding/__tests__/pick-source.test.ts
import { describe, it, expect } from "vitest";
import { pickSource } from "../pick-source";
import { sourceProof } from "@/lib/tools/runners/build-proof";
import { HookProofSchema } from "@/lib/tools/proof-schema";
import type { RetrievedExample } from "../types";

function ex(over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: "t-a",
    handle: "maker",
    videoUrl: "https://tiktok.com/@maker/video/1",
    coverUrl: "https://cdn.example/a.jpg",
    platform: "tiktok",
    multiplier: 12,
    views: 1_000_000,
    baselineLabel: "vs followers",
    fitLabel: "adjacent",
    hookArchetype: "contrarian",
    format: "listicle",
    visualSetting: "studio_set",
    editingStyle: "office-room-yap",
    hookTechniques: [],
    niche: "health-fitness",
    similarity: 0.71,
    spokenHook: "Stop buying protein bars.",
    hookTemplate: "Stop buying [product category].",
    template: null,
    idea: null,
    whyItWorks: null,
    sourcePool: "scraped",
    trustWeight: 0.6,
    fromPersonal: false,
    ...over,
  };
}

describe("pickSource", () => {
  it("returns null when nothing can be opened", () => {
    expect(pickSource([])).toBeNull();
    expect(pickSource([ex({ videoUrl: null }), ex({ handle: null })])).toBeNull();
  });

  it("a proven row beats a closer unproven one", () => {
    const unproven = ex({ teardownId: "near", multiplier: 1.4, similarity: 0.9 });
    const proven = ex({ teardownId: "proven", multiplier: 8, similarity: 0.55 });
    expect(pickSource([unproven, proven])?.teardownId).toBe("proven");
  });

  it("among proven rows the closest wins", () => {
    const far = ex({ teardownId: "far", similarity: 0.52 });
    const near = ex({ teardownId: "near", similarity: 0.8 });
    expect(pickSource([far, near])?.teardownId).toBe("near");
  });

  it("a measured similarity beats an unmeasured one", () => {
    const scraped = ex({ teardownId: "scraped", similarity: null, multiplier: 40 });
    const matched = ex({ teardownId: "matched", similarity: 0.5, multiplier: 5 });
    expect(pickSource([scraped, matched])?.teardownId).toBe("matched");
  });

  it("a full tie keeps the retrieval's own order", () => {
    expect(pickSource([ex({ teardownId: "first" }), ex({ teardownId: "second" })])?.teardownId).toBe("first");
  });
});

describe("sourceProof", () => {
  it("carries the row id and the spoken opening, and parses", () => {
    const proof = sourceProof(ex());
    expect(proof).toMatchObject({ handle: "maker", teardownId: "t-a", spokenHook: "Stop buying protein bars.", multiplier: 12 });
    expect(HookProofSchema.safeParse(proof).success).toBe(true);
  });

  it("states no number under the 3x bar", () => {
    expect(sourceProof(ex({ multiplier: 2 }))).toMatchObject({ multiplier: null, baselineLabel: null });
  });

  it("is null for a row with no handle", () => {
    expect(sourceProof(ex({ handle: null }))).toBeNull();
  });

  it("an old proof without the new fields still parses", () => {
    const { teardownId: _t, spokenHook: _s, ...old } = sourceProof(ex())!;
    expect(HookProofSchema.safeParse(old).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/pick-source.test.ts`
Expected: FAIL — `Cannot find module '../pick-source'`.

- [ ] **Step 3: Implement**

```ts
// src/lib/grounding/pick-source.ts
/**
 * pick-source.ts — the ONE proven video a hooks / ideas / script run is built on (owner 2026-12-07:
 * "when generating something I always want it to work off of a proven video").
 *
 * Rule, in order: a row the creator can open (handle + link); one that may be called proven with
 * its number (>= MIN_OUTLIER_MULTIPLIER, WARRANT vs CLAIM); the closest by a MEASURED cosine (a
 * scraped row carries null by design and ranks after any measured one); the larger multiplier; and
 * on a full tie the retrieval's own order. Pure, no LLM: the pick adds no wait.
 */
import { MIN_OUTLIER_MULTIPLIER } from "./outlier-gate";
import type { RetrievedExample } from "./types";

function isProven(ex: RetrievedExample): boolean {
  return typeof ex.multiplier === "number" && Number.isFinite(ex.multiplier) && ex.multiplier >= MIN_OUTLIER_MULTIPLIER;
}

function closeness(ex: RetrievedExample): number {
  return typeof ex.similarity === "number" && Number.isFinite(ex.similarity) ? ex.similarity : -1;
}

/** Is `a` a better source than `b`? Strictly better only, so ties keep the earlier row. */
function better(a: RetrievedExample, b: RetrievedExample): boolean {
  const pa = isProven(a);
  const pb = isProven(b);
  if (pa !== pb) return pa;
  const ca = closeness(a);
  const cb = closeness(b);
  if (ca !== cb) return ca > cb;
  return (a.multiplier ?? 0) > (b.multiplier ?? 0);
}

export function pickSource(examples: readonly RetrievedExample[]): RetrievedExample | null {
  let best: RetrievedExample | null = null;
  for (const ex of examples) {
    if (!ex.handle || !ex.videoUrl) continue;
    if (best === null || better(ex, best)) best = ex;
  }
  return best;
}
```

In `src/lib/tools/proof-schema.ts`, inside `HookProofSchema = z.object({ … })`, after the `fitLabel` line, add:

```ts
  /**
   * The corpus row (`outlier_teardowns.id`) this receipt points at, so a later run on the same line
   * (a script from this hook) builds on the same video. Optional: proofs stored before 2026-12-07
   * have none.
   */
  teardownId: z.string().nullable().optional(),
  /**
   * The source video's own spoken opening — public words of a public video (Discover shows them
   * too). Never the curated teardown prose (corpus decision C). Optional, as above.
   */
  spokenHook: z.string().nullable().optional(),
```

Append to `src/lib/tools/runners/build-proof.ts`:

```ts
/**
 * The run's ONE source as a receipt (owner 2026-12-07, one proven video per run): the same honesty
 * rules as `buildProofFromSource` (no number under the bar, no basis without a number), plus the
 * row id and its spoken opening. null only for a row with no handle, which `pickSource` never picks.
 */
export function sourceProof(ex: RetrievedExample): HookProof | null {
  const base = buildProofFromSource(1, [ex]);
  if (!base) return null;
  return { ...base, teardownId: ex.teardownId, spokenHook: ex.spokenHook ?? null };
}
```

- [ ] **Step 4: Run them to verify they pass**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/pick-source.test.ts src/lib/tools/runners/__tests__/hook-proof.test.ts`
Expected: PASS (the existing `hook-proof` suite stays green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/grounding/pick-source.ts src/lib/grounding/__tests__/pick-source.test.ts src/lib/tools/proof-schema.ts src/lib/tools/runners/build-proof.ts
git commit -m "feat(grounding): pick one proven video per run, and its receipt carries the row and opening

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The one-video corpus block

**Files:**
- Modify: `src/lib/grounding/prompt.ts` (beside `HEADERS`; `buildCorpusBlock` signature)
- Test: `src/lib/grounding/__tests__/prompt.test.ts` (append a `describe`)

**Interfaces:**
- Consumes: nothing new.
- Produces: `buildCorpusBlock(examples: RetrievedExample[], skill: GroundingSkill, opts?: { single?: boolean }): CorpusBlock` — with `single`, only the first example is rendered, under a remix header with no `sourceIndex` instruction.

- [ ] **Step 1: Write the failing test** (append to `prompt.test.ts`, reusing its `ex` factory)

```ts
describe("buildCorpusBlock — one source (owner 2026-12-07)", () => {
  it.each(["hooks", "ideas", "script"] as const)("%s: renders the first row only, under a remix header", (skill) => {
    const { corpus, used } = buildCorpusBlock([ex({ teardownId: "a" }), ex({ teardownId: "b" })], skill, { single: true });
    expect(used.map((e) => e.teardownId)).toEqual(["a"]);
    expect(corpus).toContain("ONE real short-form video");
    expect(corpus).not.toContain("sourceIndex");
  });

  it("without the option the block is unchanged", () => {
    const { corpus } = buildCorpusBlock([ex()], "hooks");
    expect(corpus).toContain("sourceIndex");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/prompt.test.ts`
Expected: FAIL — the single-source corpus still contains "sourceIndex" and two rows.

- [ ] **Step 3: Implement** — in `prompt.ts`, after the `HEADERS` record:

```ts
/**
 * One proven video per run (owner 2026-12-07). The model is shown ONE source and told every item
 * remixes it: keep the machine (cadence, sentence shapes, where the turn lands), swap the subject
 * (owner 2026-08-12, "copy the original pretty much 1:1 and just replace for the niche"). No
 * sourceIndex: the server attaches the source to every item, so the model is never asked to cite.
 */
const SINGLE_HEADERS: Record<GroundingSkill, string> = {
  hooks:
    "GROUNDING — ONE real short-form video, torn down. Every hook you write REMIXES this video: " +
    "keep its cadence, its sentence shapes and where its turn lands; fill it with THIS creator's " +
    "topic, specifics and voice. Never reuse its people, places, brands or subject. " +
    WARRANT_NOTE,
  ideas:
    "GROUNDING — ONE real short-form video, torn into the IDEA that carried it: the BELIEF its " +
    "audience held and the REALITY that contradicted it. Every idea you write is a NEW subject for " +
    "THIS creator, told in this video's format and creating the same kind of tension. Never reuse " +
    "its topic, people, places or brands. " +
    WARRANT_NOTE,
  script:
    "GROUNDING — ONE real short-form video, torn into the BEAT STRUCTURE it ran, with timings " +
    "measured from the video. Write the script as a remix of it: map Hook → Setup → Turn → Payoff " +
    "→ CTA onto its beats and pacing, keep the shape of each beat, and fill it with THIS creator's " +
    "subject. Never reuse its content, people, places or brands. " +
    WARRANT_NOTE,
};
```

Change `buildCorpusBlock`'s signature and its first lines:

```ts
export function buildCorpusBlock(
  examples: RetrievedExample[],
  skill: GroundingSkill,
  opts: { single?: boolean } = {},
): CorpusBlock {
  const rows = opts.single ? examples.slice(0, 1) : examples;
  if (rows.length === 0) return { corpus: undefined, used: [] };

  const render = RENDERERS[skill];
  const header = opts.single ? SINGLE_HEADERS[skill] : HEADERS[skill];
  const budget = SKILL_CHAR_BUDGET[skill];
```

and iterate `for (const ex of rows)` instead of `examples` in the loop below.

- [ ] **Step 4: Run to verify it passes**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/prompt.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/grounding/prompt.ts src/lib/grounding/__tests__/prompt.test.ts
git commit -m "feat(grounding): a one-video corpus block that tells the writer to remix it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Single mode in the grounding seam

**Files:**
- Create: `src/lib/grounding/fetch-source.ts`
- Modify: `src/lib/grounding/gather-for-run.ts` (input, deps, result, body)
- Test: `src/lib/grounding/__tests__/gather-single-source.test.ts` (create)

**Interfaces:**
- Consumes: `pickSource` (Task 1), `sourceProof` (Task 1), `buildCorpusBlock(..., { single: true })` (Task 2).
- Produces:
  - `GatherCorpusInput.single?: boolean`, `.pinnedSourceId?: string | null`, `.onSource?: (proof: HookProof) => void`
  - `GatherCorpusDeps.fetchById?: (id: string) => Promise<RetrievedExample | null>`
  - `GatherCorpusResult.source?: RetrievedExample | null`
  - `fetchTeardownExample(id: string): Promise<RetrievedExample | null>`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/grounding/__tests__/gather-single-source.test.ts
import { describe, it, expect, vi } from "vitest";
import { gatherCorpusForRun } from "../gather-for-run";
import type { RetrievedExample } from "../types";
import type { retrieveCachedExamples } from "../retrieve";

type Retrieve = typeof retrieveCachedExamples;

function example(id: string, over: Partial<RetrievedExample> = {}): RetrievedExample {
  return {
    teardownId: id,
    handle: "maker",
    videoUrl: `https://tiktok.com/@maker/video/${id}`,
    coverUrl: null,
    platform: "tiktok",
    multiplier: 12,
    views: 1_000_000,
    baselineLabel: "vs followers",
    fitLabel: "adjacent",
    hookArchetype: "contrarian",
    format: "listicle",
    visualSetting: "studio_set",
    editingStyle: "office-room-yap",
    hookTechniques: [],
    niche: "health-fitness",
    similarity: 0.71,
    spokenHook: "Stop buying protein bars.",
    hookTemplate: "Stop buying [product category].",
    template: null,
    idea: null,
    whyItWorks: null,
    sourcePool: "scraped",
    trustWeight: 0.6,
    fromPersonal: false,
    ...over,
  };
}

const stats = { matched: 5, good: 2, minRows: 2, minSimilarity: 0.5, rank: "topical" as const, archetypes: 2 };
const base = {
  enabled: true,
  skill: "hooks" as const,
  platform: "tiktok",
  queryCandidates: ["meal prep for students"],
  niche: null,
  single: true,
};
const noDistill = { distill: async (q: string) => q };

describe("gatherCorpusForRun — one proven video per run", () => {
  it("picks one row, builds a one-row corpus, and reports the source", async () => {
    const onSource = vi.fn();
    const retrieve: Retrieve = async () => ({
      examples: [example("weak", { multiplier: 1.2, similarity: 0.9 }), example("proven", { multiplier: 9 })],
      enough: true,
      stats,
    });
    const r = await gatherCorpusForRun({ ...base, warnings: [], onSource }, { retrieve, ...noDistill });
    expect(r.source?.teardownId).toBe("proven");
    expect(r.examples.map((e) => e.teardownId)).toEqual(["proven"]);
    expect(r.grounded).toBe(true);
    expect(r.corpus).toContain("ONE real short-form video");
    expect(onSource).toHaveBeenCalledOnce();
    expect(onSource.mock.calls[0]![0]).toMatchObject({ teardownId: "proven", spokenHook: "Stop buying protein bars." });
  });

  it("no row can be opened → the nearest proven row with no similarity floor", async () => {
    const calls: unknown[] = [];
    const retrieve = vi.fn(async (_input, deps) => {
      calls.push(deps?.config?.minSimilarity);
      return deps?.config
        ? { examples: [example("fallback")], enough: true, stats }
        : { examples: [example("no-link", { videoUrl: null })], enough: true, stats };
    }) as unknown as Retrieve;
    const r = await gatherCorpusForRun({ ...base, warnings: [] }, { retrieve, ...noDistill });
    expect(r.source?.teardownId).toBe("fallback");
    expect(r.warrant).toBe("structural");
    expect(calls).toEqual([undefined, 0]);
  });

  it("a cache miss with no rows at all still grounds on the nearest proven row", async () => {
    const retrieve = vi.fn(async (_input, deps) =>
      deps?.config ? { examples: [example("near")], enough: true, stats } : { examples: [], enough: false, stats },
    ) as unknown as Retrieve;
    const r = await gatherCorpusForRun({ ...base, warnings: [] }, { retrieve, ...noDistill });
    expect(r.grounded).toBe(true);
    expect(r.source?.teardownId).toBe("near");
  });

  it("a pinned source is used as given and retrieval never runs", async () => {
    const retrieve = vi.fn() as unknown as Retrieve;
    const fetchById = vi.fn(async (id: string) => example(id));
    const r = await gatherCorpusForRun({ ...base, warnings: [], pinnedSourceId: "hook-src" }, { retrieve, fetchById, ...noDistill });
    expect(fetchById).toHaveBeenCalledWith("hook-src");
    expect(retrieve).not.toHaveBeenCalled();
    expect(r.source?.teardownId).toBe("hook-src");
  });

  it("a pinned source that is gone falls back to retrieval", async () => {
    const retrieve: Retrieve = async () => ({ examples: [example("retrieved")], enough: true, stats });
    const r = await gatherCorpusForRun(
      { ...base, warnings: [], pinnedSourceId: "deleted" },
      { retrieve, fetchById: async () => null, ...noDistill },
    );
    expect(r.source?.teardownId).toBe("retrieved");
  });

  it("without single the seam behaves as before", async () => {
    const retrieve: Retrieve = async () => ({ examples: [example("a"), example("b")], enough: true, stats });
    const r = await gatherCorpusForRun({ ...base, single: false, warnings: [] }, { retrieve, ...noDistill });
    expect(r.examples).toHaveLength(2);
    expect(r.source ?? null).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/gather-single-source.test.ts`
Expected: FAIL — `r.source` is undefined and the corpus has two rows.

- [ ] **Step 3: Implement `fetch-source.ts`**

```ts
// src/lib/grounding/fetch-source.ts
/**
 * fetch-source.ts — a source chosen upstream, read by its row id (owner 2026-12-07: a script from a
 * hook keeps the hook's video). Same mapping as retrieval (`matchRowToExample`), so the receipt is
 * built by the same rules; the row was not matched against this run's query, so it carries no cosine.
 */
import { getCorpusClient, type SharedMatchRow } from "./corpus";
import { matchRowToExample } from "./retrieve";
import type { RetrievedExample } from "./types";

const COLUMNS =
  "id, platform, platform_video_id, video_url, cover_url, creator_handle, source_pool, trust_weight, " +
  "views, follower_count, outlier_multiplier, baseline_label, engagement_rate, posted_at, " +
  "proof_captured_at, niche, hook_archetype, format, visual_hook, editing_style, spoken_hook, " +
  "hook_template, hook_source, idea, template, why_it_works";

export async function fetchTeardownExample(id: string): Promise<RetrievedExample | null> {
  const { data, error } = await getCorpusClient().from("outlier_teardowns").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`outlier_teardowns read failed: ${error.message}`);
  if (!data) return null;
  const row = { ...(data as unknown as Omit<SharedMatchRow, "similarity" | "hook_techniques">), similarity: 0, hook_techniques: null };
  return { ...matchRowToExample(row as SharedMatchRow), similarity: null };
}
```

- [ ] **Step 4: Implement single mode in `gather-for-run.ts`**

Imports (top of file):

```ts
import { pickSource } from "@/lib/grounding/pick-source";
import { fetchTeardownExample } from "@/lib/grounding/fetch-source";
import { sourceProof } from "@/lib/tools/runners/build-proof";
import type { HookProof } from "@/lib/tools/blocks";
```

Add to `GatherCorpusInput`:

```ts
  /**
   * One proven video per run (owner 2026-12-07). Pick ONE source from the rows (`pickSource`); when
   * none qualifies, the nearest proven row with no similarity floor; build the corpus on it alone.
   * The adapt briefer is skipped: its dosage may answer "none" for a lone source, and the
   * single-source header already carries the remix instruction.
   */
  single?: boolean;
  /** A source chosen upstream (a script from a hook keeps the hook's video). Single mode only. */
  pinnedSourceId?: string | null;
  /** Fired once with the run's source as a receipt, the moment it is chosen (the `source` frame). */
  onSource?: (proof: HookProof) => void;
```

Add to `GatherCorpusResult`:

```ts
  /** Single mode: the ONE row every item of the run is built on. Absent otherwise. */
  source?: RetrievedExample | null;
```

Add to `GatherCorpusDeps`:

```ts
  /** Single mode: a pinned source by row id (prod: `fetchTeardownExample`). */
  fetchById?: (id: string) => Promise<RetrievedExample | null>;
```

In the body: leave the `none` result as it is (`source` stays absent — existing tests compare it exactly). Skip the distiller for a pinned run — wrap the existing `try { query = await distill(rawQuery); } catch …` block in `if (!(input.single && input.pinnedSourceId)) { … }`. After `const adapt = deps.adapt ?? adaptCorpusBlock;` add:

```ts
  const fetchById = deps.fetchById ?? fetchTeardownExample;

  /**
   * One source, one corpus. Its warrant is the row's curation (or, for a freshly scraped row, its
   * extraction) — never one cosine: a lone row cannot clear a topical bar meant for a batch.
   */
  const settleSingle = (picked: RetrievedExample, scrapeAvailable: boolean, axis: WarrantAxis): GatherCorpusResult => {
    const { corpus, used } = buildCorpusBlock([picked], input.skill, { single: true });
    const { warrant, grounded } = assessWarrant(axis === "provenance" ? "provenance" : "structural", used);
    if (grounded) emitEvidence(input.onEvidence, warrant, used);
    const proof = sourceProof(picked);
    if (proof && input.onSource) {
      try {
        input.onSource(proof);
      } catch (err) {
        console.warn(`[grounding] source emit failed (ignored): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    console.info(`[grounding] one source for "${query}": td=${picked.teardownId} @${picked.handle}`);
    return { corpus, examples: used, scrapeAvailable, warrant, grounded, adapted: false, source: picked };
  };

  /** Nothing in this run's own rows can be opened: the nearest proven row, no similarity floor. */
  const nearestProven = async (): Promise<RetrievedExample | null> => {
    try {
      const wide = await retrieve(
        { query, platform: input.platform, skill: input.skill, niche: input.niche },
        { config: { ...resolveRetrieveConfig(input.skill), minSimilarity: 0, minRows: 1 } },
      );
      return pickSource(wide.examples);
    } catch (err) {
      console.warn(`[grounding] one-source fallback failed: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  };
```

At the very top of `finalize` (before `const settle = …`):

```ts
    if (input.single) {
      const own = pickSource(examples);
      if (own) return settleSingle(own, scrapeAvailable, axis);
      const near = await nearestProven();
      if (near) return settleSingle(near, scrapeAvailable, "structural");
    }
```

First statement inside the main `try {` (before `let liveFailure`):

```ts
    if (input.single && input.pinnedSourceId) {
      try {
        const pinned = await fetchById(input.pinnedSourceId);
        if (pinned?.handle && pinned.videoUrl) return settleSingle(pinned, false, "structural");
        console.info(`[grounding] pinned source ${input.pinnedSourceId} not usable — retrieving`);
      } catch (err) {
        console.warn(`[grounding] pinned source read failed (retrieving): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
```

Before each of the two "degrading to ungrounded" returns (`return { ...none, scrapeAvailable };` in the `!liveFirst` branch, and `return none;` after `if (liveFailure) throw liveFailure;`), insert:

```ts
      if (input.single) {
        const near = await nearestProven();
        if (near) return settleSingle(near, scrapeAvailable, "structural");
      }
```

(In the second spot use `false` for `scrapeAvailable`: `settleSingle(near, false, "structural")`.)

- [ ] **Step 5: Run the new and the existing gather tests**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding`
Expected: PASS — including the untouched `gather-for-run.test.ts` (single is off there).

- [ ] **Step 6: Commit**

```bash
git add src/lib/grounding/fetch-source.ts src/lib/grounding/gather-for-run.ts src/lib/grounding/__tests__/gather-single-source.test.ts
git commit -m "feat(grounding): single-source mode — one video, a nearest-proven fallback, a pinned source

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The runners attach the run's source to every item

**Files:**
- Modify: `src/lib/tools/runners/hooks-runner.ts` (input ~L260–325, gather ~L627–645, generate calls L685 and L745, build ~L800–915)
- Modify: `src/lib/tools/runners/ideas-runner.ts` (input ~L223–282, gather ~L534–555, generate calls L599 and L662, build ~L718–737)
- Modify: `src/lib/tools/runners/script-runner.ts` (input ~L224–294, gather ~L607–629, generate calls L653, L672, L737, build ~L794–803)
- Test: `src/lib/tools/runners/__tests__/single-source.test.ts` (create)

**Interfaces:**
- Consumes: `GatherCorpusResult.source`, `GatherCorpusInput.single/pinnedSourceId/onSource` (Task 3); `sourceProof` (Task 1).
- Produces: on `HooksPipelineInput`, `IdeasPipelineInput`, `ScriptPipelineInput`:
  `sourceId?: string | null` (hooks and script only) and `onSource?: (proof: HookProof) => void` (all three).

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/tools/runners/__tests__/single-source.test.ts
/**
 * One proven video per run (owner 2026-12-07): when the grounding seam returns a `source`, every
 * item of the run carries its receipt — whatever the model said — and the model is never asked to
 * cite. Same mock topology as citation-guard-adapt.test.ts: Qwen and the seam are the I/O edges.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { RetrievedExample } from "@/lib/grounding/types";
import type { GatherCorpusResult } from "@/lib/grounding/gather-for-run";

vi.mock("@/lib/engine/qwen/client", () => ({
  getQwenClient: vi.fn(),
  QWEN_SEED: 7,
  QWEN_REASONING_MODEL: "qwen3.7-plus",
  QWEN_FAST_MODEL: "qwen3.6-flash",
}));
vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({ runFlashTextMode: vi.fn(), runFlashTextModeBatch: vi.fn() }));
vi.mock("@/lib/audience/characterize-content", () => ({ characterizeContent: vi.fn() }));
vi.mock("@/lib/tools/runners/predicted-pin", () => ({ pinPredictedSignature: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/kc/assembler", () => ({
  assembleBundle: vi.fn(
    (input: { corpus?: string }) => `PROFILE\n\nGrounded examples:\n<<<USER_CONTENT>>>\n${input.corpus ?? ""}\n<<<END_USER_CONTENT>>>\n\nASK`,
  ),
}));
vi.mock("@/lib/grounding/gather-for-run", () => ({ gatherCorpusForRun: vi.fn() }));

const SOURCE: RetrievedExample = {
  teardownId: "td-1",
  handle: "study.with.nia",
  videoUrl: "https://www.tiktok.com/@study.with.nia/video/7300000000000000001",
  coverUrl: "https://cdn.example/cover.jpg",
  platform: "tiktok",
  multiplier: 14,
  views: 2_100_000,
  baselineLabel: "vs followers",
  fitLabel: "adjacent",
  hookArchetype: "confession",
  format: "talking-head",
  visualSetting: "studio_set",
  editingStyle: "office-room-yap",
  hookTechniques: [],
  niche: "education",
  similarity: 0.66,
  spokenHook: "I spent $40 on meal prep and regretted it.",
  hookTemplate: "I spent [amount] on [thing] and regretted it.",
  template: null,
  idea: null,
  whyItWorks: null,
  sourcePool: "scraped",
  trustWeight: 1,
  fromPersonal: false,
};
const CORPUS = "GROUNDING — ONE real short-form video, torn down.\n\n1. MADLIB: I spent [amount] on [thing] and regretted it.";

function gathered(over: Partial<GatherCorpusResult> = {}): GatherCorpusResult {
  return { corpus: CORPUS, examples: [SOURCE], scrapeAvailable: false, warrant: "structural", grounded: true, adapted: false, source: SOURCE, ...over };
}

async function setGather(result: GatherCorpusResult) {
  const { gatherCorpusForRun } = await import("@/lib/grounding/gather-for-run");
  (gatherCorpusForRun as ReturnType<typeof vi.fn>).mockResolvedValue(result);
  return gatherCorpusForRun as ReturnType<typeof vi.fn>;
}

async function setQwen(response: unknown) {
  const { getQwenClient } = await import("@/lib/engine/qwen/client");
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify(response) } }] });
  (getQwenClient as ReturnType<typeof vi.fn>).mockReturnValue({ chat: { completions: { create } } });
  return create;
}

const hook = (i: number, sourceIndex: number) => ({
  hookLine: `Hook line number ${i} about cheap student meals`,
  mechanism: "Confession first, then the fix.",
  seedHook: `Seed ${i}`,
  channel: "spoken",
  needsTake: false,
  personaStops: 8 - i,
  stopQuote: "Wait, how much?",
  sourceIndex,
});

beforeEach(() => vi.clearAllMocks());

describe("hooks — one source on every card", () => {
  it("every hook carries the run's source, even ones the model tagged 0", async () => {
    const gather = await setGather(gathered());
    const create = await setQwen({ hooks: [hook(1, 1), hook(2, 0), hook(3, 0)] });
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "3 hooks", platform: "tiktok", profileRow: null, count: 3, sourceId: "td-1" });

    expect(blocks).toHaveLength(3);
    for (const b of blocks) {
      expect(b.props.proof).toMatchObject({ teardownId: "td-1", handle: "study.with.nia", spokenHook: SOURCE.spokenHook });
    }
    expect(gather).toHaveBeenCalledWith(expect.objectContaining({ single: true, pinnedSourceId: "td-1" }));
    // The model is not asked to cite: the output contract has no sourceIndex field.
    expect(JSON.stringify(create.mock.calls[0]![0])).not.toContain('"sourceIndex": number');
  });

  it("with no source (old seam result) the old attribution path still runs", async () => {
    await setGather(gathered({ source: undefined }));
    await setQwen({ hooks: [hook(1, 0)] });
    const { runHooksPipeline } = await import("@/lib/tools/runners/hooks-runner");
    const { blocks } = await runHooksPipeline({ ask: "1 hook", platform: "tiktok", profileRow: null, count: 1 });
    expect(blocks[0]!.props.proof).toBeUndefined();
  });
});

describe("ideas — one source on every card", () => {
  it("every idea carries the run's source (no diversity cap on a shared source)", async () => {
    await setGather(gathered());
    await setQwen({
      ideas: Array.from({ length: 4 }, (_, i) => ({
        title: `Idea ${i + 1}`,
        angle: `Angle ${i + 1}`,
        mechanism: "Belief, then the reality.",
        seedHook: `Seed ${i + 1}`,
        needsTake: false,
        topic: `Topic ${i + 1}`,
        take: `Take ${i + 1}`,
        format: null,
        personaStops: 8,
        stopQuote: "Okay that's true.",
        sourceIndex: 0,
      })),
    });
    const { runIdeasPipeline } = await import("@/lib/tools/runners/ideas-runner");
    const { blocks } = await runIdeasPipeline({ ask: "ideas", platform: "tiktok", profileRow: null });
    expect(blocks).toHaveLength(4);
    expect(blocks.every((b) => b.props.proof?.teardownId === "td-1")).toBe(true);
  });
});

describe("script — the run's source, whatever the opening says", () => {
  it("attaches the source even when the opening shares no words with its madlib", async () => {
    const gather = await setGather(gathered());
    await setQwen({
      beats: [
        { label: "Hook", content: "Cortisol wrecks your mornings", timing: "0–3s", retentionMarker: "Stakes.", filming: "Close-up." },
        { label: "Setup", content: "Here is what changed.", timing: "3–15s", retentionMarker: "Loop." },
        { label: "Payoff", content: "It worked.", timing: "15–30s", retentionMarker: "Delivers." },
      ],
      openingBeatSeed: "Cortisol wrecks your mornings",
      personaStops: 8,
      stopQuote: "Go on.",
      sourceIndex: 0,
    });
    const { runScriptPipeline } = await import("@/lib/tools/runners/script-runner");
    const { blocks } = await runScriptPipeline({ ask: "script", platform: "tiktok", profileRow: null, sourceId: "td-1" });
    expect(blocks[0]!.props.proof?.teardownId).toBe("td-1");
    expect(gather).toHaveBeenCalledWith(expect.objectContaining({ single: true, pinnedSourceId: "td-1" }));
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node node_modules/vitest/vitest.mjs run src/lib/tools/runners/__tests__/single-source.test.ts`
Expected: FAIL — `sourceId` is not a known input property (tsc in vitest is lenient; the assertions fail: proof undefined on cards 2–3, gather not called with `single`).

- [ ] **Step 3: Implement in `hooks-runner.ts`**

Add to `HooksPipelineInput` (after `onEvidence`):

```ts
  /**
   * A source chosen upstream (owner 2026-12-07): the row id of the proven video the carried line
   * (`anchor`) was built on, so hooks written from an idea stay on that idea's video. Resolved by
   * the route from the thread's own cards (`sourceIdForAnchor`); absent → the run picks its own.
   */
  sourceId?: string | null;
  /** The run's source as a receipt, the moment it is chosen — the route's `source` SSE frame. */
  onSource?: (proof: HookProof) => void;
```

In the `gatherCorpusForRun({ … })` call add `single: true, pinnedSourceId: input.sourceId ?? null, onSource: input.onSource,` and add `source` to the destructuring. Right after the call:

```ts
  // One proven video per run (owner 2026-12-07): the server attaches the run's source to every
  // hook, so the writer is not asked to cite (the plain contract has no sourceIndex).
  const runProof = source ? sourceProof(source) : null;
  const citeSources = Boolean(corpus) && !runProof;
```

Replace `Boolean(corpus)` with `citeSources` in both `generateHooksStructured(…)` calls (L685, L745). Import `sourceProof` from `./build-proof` and `HookProof` from `@/lib/tools/blocks` if not already imported.

In the BUILD loop replace the `const decision = resolveAttribution({ … }); const proof = decision.proof; attributionTrail.push( … );` block with:

```ts
    let proof: HookProof | null;
    if (runProof) {
      proof = runProof;
      attributionTrail.push(`${rank}:run-source(td=${runProof.teardownId ?? "?"},@${runProof.handle})`);
    } else {
      const decision = resolveAttribution({
        sourceIndex: candidate.hook.sourceIndex,
        shownExamples,
        allExamples: groundingExamples,
        line: candidate.hook.hookLine,
        adapted: corpusAdapted,
        admit: diversity.admit,
      });
      proof = decision.proof;
      attributionTrail.push(
        decision.reason === "kept" && decision.example
          ? `${rank}:kept(td=${decision.example.teardownId},@${decision.example.handle})`
          : `${rank}:${decision.reason}`,
      );
    }
```

and in the attribution log count both: `attributionTrail.filter((t) => t.includes(":kept") || t.includes(":run-source")).length`.

- [ ] **Step 4: Implement in `ideas-runner.ts`**

Add `onSource?: (proof: HookProof) => void;` to `IdeasPipelineInput` (same doc line as hooks). In the gather call add `single: true, onSource: input.onSource,`; destructure `source`. After the call:

```ts
  const runProof = source ? sourceProof(source) : null;
  const citeSources = Boolean(corpus) && !runProof;
```

Replace `Boolean(corpus)` with `citeSources` in both `generateIdeasStructured(…)` calls (L599, L662). In BUILD replace the two `rawProof` / `proof` lines with:

```ts
    // One proven video per run: the shared source is the design, so the F-7 diversity cap (built to
    // stop one source decorating every card of a MULTI-source run) does not apply to it.
    const rawProof = runProof ? null : buildProofFromSource(candidate.idea.sourceIndex, shownExamples);
    const proof = runProof ?? (rawProof && diversity.admit(rawProof.videoUrl ?? rawProof.handle) ? rawProof : null);
```

- [ ] **Step 5: Implement in `script-runner.ts`**

Add `sourceId?: string | null;` and `onSource?: (proof: HookProof) => void;` to `ScriptPipelineInput` (doc lines as hooks; script's `sourceId` is the hook's or idea's video). In the gather call add `single: true, pinnedSourceId: input.sourceId ?? null, onSource: input.onSource,`; destructure `source`; add `runProof` and `citeSources` as in hooks; replace `Boolean(corpus)` with `citeSources` in the three `generateScriptStructured(…)` calls (L653, L672, L737). In BUILD replace the `rawProof` / `proof` lines with:

```ts
  const rawProof = runProof ? null : buildProofFromSource(script.sourceIndex, shownExamples);
  // The madlib check verified a model's CLAIM to have used a source. The run's source is not a claim:
  // the server chose it and the writer was told to remix it, so it is attached as is.
  const proof =
    runProof ??
    (rawProof && (corpusAdapted || templateInstantiated(rawProof.hookTemplate, script.openingBeatSeed)) ? rawProof : null);
```

- [ ] **Step 6: Run the runner suites**

Run: `node node_modules/vitest/vitest.mjs run src/lib/tools/runners`
Expected: PASS — the new file and every existing runner suite (their seam mocks return no `source`, so the old path runs).

- [ ] **Step 7: Commit**

```bash
git add src/lib/tools/runners/hooks-runner.ts src/lib/tools/runners/ideas-runner.ts src/lib/tools/runners/script-runner.ts src/lib/tools/runners/__tests__/single-source.test.ts
git commit -m "feat(skills): hooks, ideas and script are built on one proven video, on every card

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The chain keeps its video, and the routes stream the source

**Files:**
- Create: `src/lib/grounding/anchor-source.ts`
- Test: `src/lib/grounding/__tests__/anchor-source.test.ts` (create)
- Modify: `src/lib/tools/skill-dispatch.ts` (`SkillRunContext`; the `generate_ideas`, `generate_hooks`, `write_script` `run`s)
- Modify: `src/app/api/tools/chat/route.ts` (the `context: { … }` object ~L652–659)
- Modify: `src/app/api/tools/hooks/route.ts` (~L244–260), `src/app/api/tools/script/route.ts` (~L223–238), `src/app/api/tools/ideas/route.ts` (beside its `onEvidence`)

**Interfaces:**
- Consumes: `sourceId`, `onSource` runner inputs (Task 4).
- Produces: `sourceIdForAnchor(messages: readonly { role: string; blocks: readonly { type: string; props: unknown }[] }[], anchor: string | null | undefined): string | null`; SSE frame `source` whose data is a `HookProof` (PR 3 reads it).

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/grounding/__tests__/anchor-source.test.ts
import { describe, it, expect } from "vitest";
import { sourceIdForAnchor } from "../anchor-source";

const hookMsg = (line: string, teardownId: string | null) => ({
  role: "assistant",
  blocks: [{ type: "hook-card", props: { hookLine: line, ...(teardownId ? { proof: { handle: "x", teardownId } } : {}) } }],
});
const ideaMsg = (title: string, teardownId: string) => ({
  role: "assistant",
  blocks: [{ type: "idea-card", props: { title, proof: { handle: "x", teardownId } } }],
});

describe("sourceIdForAnchor", () => {
  it("finds the video a hook line was built on", () => {
    expect(sourceIdForAnchor([hookMsg("I spent $40 on meal prep.", "td-1")], "I spent $40 on meal prep.")).toBe("td-1");
  });

  it("matches across case and spacing", () => {
    expect(sourceIdForAnchor([hookMsg("I spent  $40 on Meal prep.", "td-1")], " i spent $40 on meal prep. ")).toBe("td-1");
  });

  it("an idea's title works the same way", () => {
    expect(sourceIdForAnchor([ideaMsg("Cheap meals that last a week", "td-9")], "Cheap meals that last a week")).toBe("td-9");
  });

  it("the newest card with that line wins", () => {
    const msgs = [hookMsg("Same line", "old"), hookMsg("Same line", "new")];
    expect(sourceIdForAnchor(msgs, "Same line")).toBe("new");
  });

  it("no match, no proof, a user turn, or no anchor → null", () => {
    expect(sourceIdForAnchor([hookMsg("Other line", "td-1")], "Mine")).toBeNull();
    expect(sourceIdForAnchor([hookMsg("Mine", null)], "Mine")).toBeNull();
    expect(sourceIdForAnchor([{ ...hookMsg("Mine", "td-1"), role: "user" }], "Mine")).toBeNull();
    expect(sourceIdForAnchor([hookMsg("Mine", "td-1")], undefined)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/anchor-source.test.ts`
Expected: FAIL — `Cannot find module '../anchor-source'`.

- [ ] **Step 3: Implement `anchor-source.ts`**

```ts
// src/lib/grounding/anchor-source.ts
/**
 * anchor-source.ts — which proven video a carried line was built on (owner 2026-12-07: "Script this
 * one" keeps the hook's video, "Write hooks" keeps the idea's). Read from the thread's own cards,
 * which every route already has: the client sends only the line, never an id it could forge.
 */
interface BlockLike {
  type: string;
  props: unknown;
}
interface MessageLike {
  role: string;
  blocks: readonly BlockLike[];
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

function lineOf(block: BlockLike): string | null {
  const p = block.props as Record<string, unknown> | null;
  if (!p || typeof p !== "object") return null;
  if (block.type === "hook-card" && typeof p.hookLine === "string") return p.hookLine;
  if (block.type === "idea-card" && typeof p.title === "string") return p.title;
  return null;
}

function teardownIdOf(block: BlockLike): string | null {
  const proof = (block.props as { proof?: { teardownId?: unknown } } | null)?.proof;
  return typeof proof?.teardownId === "string" && proof.teardownId ? proof.teardownId : null;
}

export function sourceIdForAnchor(messages: readonly MessageLike[], anchor: string | null | undefined): string | null {
  if (!anchor || !anchor.trim()) return null;
  const want = norm(anchor);
  for (let m = messages.length - 1; m >= 0; m--) {
    const msg = messages[m]!;
    if (msg.role !== "assistant") continue;
    for (const block of msg.blocks) {
      const line = lineOf(block);
      if (line !== null && norm(line) === want) {
        const id = teardownIdOf(block);
        if (id) return id;
      }
    }
  }
  return null;
}
```

- [ ] **Step 4: Run to verify they pass**

Run: `node node_modules/vitest/vitest.mjs run src/lib/grounding/__tests__/anchor-source.test.ts`
Expected: PASS.

- [ ] **Step 5: Wire the chat path** — in `skill-dispatch.ts`, add to `SkillRunContext`:

```ts
  /** Which proven video a carried line was built on (`sourceIdForAnchor` over the thread). */
  anchorSourceId?: (anchor: string) => string | null;
  /** The run's source as a receipt (the route wires it to SSE `source`). */
  onSource?: (proof: HookProof) => void;
```

In `generate_ideas.run` add `onSource: ctx.onSource,`. In `generate_hooks.run` and `write_script.run` add:

```ts
        sourceId: args.anchor ? (ctx.anchorSourceId?.(args.anchor) ?? null) : null,
        onSource: ctx.onSource,
```

In `src/app/api/tools/chat/route.ts`, inside `context: { … }` beside `onEvidence`, add (import `sourceIdForAnchor` from `@/lib/grounding/anchor-source`):

```ts
                // One proven video per run (owner 2026-12-07): a script or hooks run on a carried
                // line stays on the video that line was built on, read from this thread's cards.
                anchorSourceId: (anchor) => sourceIdForAnchor(hydratedMessages, anchor),
                onSource: (proof) => send("source", proof),
```

- [ ] **Step 6: Wire the direct routes** — `hooks/route.ts` and `script/route.ts`: before the stream, after `openThread` is known:

```ts
  // The carried line's own video (owner 2026-12-07), from this thread's cards. One read, only
  // when a line was carried.
  const anchorSourceId = rawAnchor ? sourceIdForAnchor(await loadMessages(openThread.id), rawAnchor) : null;
```

(import `loadMessages` from `@/lib/threads/messages` and `sourceIdForAnchor` from `@/lib/grounding/anchor-source`), and in the runner call add:

```ts
          sourceId: anchorSourceId,
          onSource: (proof) => send("source", proof),
```

`ideas/route.ts`: add `onSource: (proof) => send("source", proof),` beside its `onEvidence`.

- [ ] **Step 7: Confirm old clients ignore the new frame**

Run: `grep -n "case \"\|event ===\|switch (event" src/hooks/queries/use-hooks-stream.ts src/hooks/queries/use-script-stream.ts src/hooks/queries/use-ideas-stream.ts src/hooks/queries/use-chat-stream.ts 2>/dev/null`
Expected: each parser dispatches on known names; no `default:` branch throws on an unknown one. If one throws, make its `default:` a no-op in this task and note it in the commit.

- [ ] **Step 8: Typecheck and the grounding + tools suites**

Run: `node node_modules/typescript/bin/tsc --noEmit -p . && node node_modules/vitest/vitest.mjs run src/lib/grounding src/lib/tools`
Expected: tsc exits 0; tests PASS.

- [ ] **Step 9: Commit**

```bash
git add src/lib/grounding/anchor-source.ts src/lib/grounding/__tests__/anchor-source.test.ts src/lib/tools/skill-dispatch.ts src/app/api/tools/chat/route.ts src/app/api/tools/hooks/route.ts src/app/api/tools/script/route.ts src/app/api/tools/ideas/route.ts
git commit -m "feat(skills): a script keeps its hook's video, and every run streams its source

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Verify end to end, then the PR

**Files:** none changed (verification only); `.claude/launch.json` (gitignored) if not present.

- [ ] **Step 1: Full gates**

Run, in order (each must pass before the next):
```bash
node node_modules/typescript/bin/tsc --noEmit -p .
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run
node node_modules/next/dist/bin/next build
```
Expected: tsc 0 errors; the suite green apart from the known pre-existing flakes (memory `suite-flakes-scraping-omni`: ask of any failure whether it can reach this diff, and re-run that file alone); build succeeds. If `next build` fails with "next/font/google queries have exactly one entry", `rm -rf .next` and rebuild.

- [ ] **Step 2: Live, signed in, one run per skill** (owner wants small paid samples)

Start the dev server per memory `signed-in-verification-recipe` (`.claude/launch.json` sourcing `~/virtuna-v1.1/.env.local`, `NEXT_PUBLIC_NEW_LOOK=true`, port 3007; check `lsof -ti:3007 -sTCP:LISTEN` first). In a new chat:
1. "3 hooks for a video about meal prep for busy students"
2. "Script this one" on hook 1
3. "4 ideas about studying for finals"

- [ ] **Step 3: Measure what was stored**

Supabase SQL on project `qyxvxleheckijapurisj` (read-only):
```sql
select m.created_at, blk->>'type' t,
       blk->'props'->'proof'->>'teardownId' td,
       blk->'props'->'proof'->>'handle' handle
from messages m, jsonb_array_elements(case when jsonb_typeof(m.body->'blocks')='array' then m.body->'blocks' else '[]'::jsonb end) blk
where m.created_at > now() - interval '30 minutes' and m.role = 'assistant'
  and blk->>'type' in ('hook-card','idea-card','script-card')
order by m.created_at;
```
Expected: 3 hook cards with ONE non-null `td`; the script card with the SAME `td`; 4 idea cards with one non-null `td`. Read the hooks against the source's spoken hook: same machine, the creator's subject. Paste the rows into the PR description.

- [ ] **Step 4: Look at it** — screenshot the thread at 390 and 1440 wide (raw Playwright, `animations: 'disabled'`, memory `screenshot-viewport-must-be-native`): today's UI already draws each row's proof line, so every row should now show the same "@handle · views". Stop the dev server the moment you are done (memory `stop-dev-server-when-idle`).

- [ ] **Step 5: PR (only once the owner says to push)**

```bash
git fetch -q origin && git rev-list --count HEAD..origin/main
```
If behind, rebase on `origin/main` and re-run Step 1. Then `git push -u origin claude/skills-ui-ux-polish-7d9041` and `gh pr create` titled `feat(skills): every hooks, ideas and script run is built on one proven video`, body: the spec link, what changed, the Step 3 rows, the screenshots, and `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Merging deploys to production (~4 min); confirm a Production row afterwards (`vercel ls maven --scope attila16`).
