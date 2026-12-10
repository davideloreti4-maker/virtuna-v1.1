# Part 1a-i: Model registry, cache metering, retry, dead-code cleanup — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every model call names its model through one registry (`roles.ts`) with today's models unchanged, a guard test keeps it that way, the meter reads and prices cached tokens, a 429/5xx is retried once, and the dead Gemini/DeepSeek code is gone.

**Architecture:** A pure `roles.ts` maps each call site's ROLE to a model (read at call time, env override per role, restricted to an allowlist). Every call site swaps its model constant for `roleModel("<role>")`; no other byte of any request changes in this plan. A TypeScript-AST guard test fails if any model id string appears outside `roles.ts` and `cost.ts`. The metering fetch gains a retry layer underneath it; `cost.ts` and the cost ledger gain cached-input tokens.

**Tech Stack:** Next.js 15 / TypeScript, `openai` ^6.22 SDK against DashScope International, Vitest 4, Supabase (Postgres), pnpm.

Spec: `docs/superpowers/specs/2026-12-10-three-models-design.md` (Part 1). Part 1a-ii (the Group A model moves, each with a live check, and `enable_thinking` set explicitly on every moved call) is a separate plan written after this one lands. Not here: the ASR 5-reel test and the Group B samples (Part 1b), the batch API (used first by Part 3's backfill).

## Global Constraints

- Only these model ids may run: `qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash`; exceptions `text-embedding-v3` (search) and `qwen3-asr-flash` (until its 5-reel test). `qwen3.7-flash` and `qwen3.5-omni-flash` stay only as `LEGACY` until their Group B sample is OKed by the owner; never add a model to `LEGACY`.
- **No behaviour change in this plan** except: the retry (Task 8) and the ledger's new column (Task 2). Every role's default model equals what that call site sends today; every call keeps its own `enable_thinking` / `thinking_budget` / `temperature` / `seed` exactly as today.
- Scoring calls (Group B: anything feeding a number creators see) must send byte-identical requests.
- Persisted field names are NOT renamed (`gemini_model`, `deepseek_model`, `gemini_score`, `gemini_analysis`, `deepseek_reasoning`, signal names `gemini` / `deepseek`): stored rows and the UI read them.
- Tests: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run <paths>` (Node 25 breaks jsdom's localStorage otherwise). Never `pkill -f vitest`. A whole-suite run alone, `--testTimeout 30000`, before calling it red.
- Real model calls run with `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json <script>` (the project's probe recipe). Never open, print or copy `.env.local` yourself.
- The repo is PUBLIC and every commit auto-pushes (`.githooks/post-commit`): no keys, user ids, signed URLs or emails in commits, docs or fixtures.
- Commit format `type(scope): description`, ending with the session's attribution lines.
- `supabase db push` is unsafe here: schema changes go through the Supabase SQL (MCP `execute_sql` on project `qyxvxleheckijapurisj`) AND a matching file in `supabase/migrations/`.

---

## File map

| File | Change | Responsibility |
|---|---|---|
| `scripts/probe-qwen-capabilities.ts` | create | one-off real-call probe of strict schemas, cache options, default thinking, image input |
| `docs/engine/QWEN-CAPABILITIES.md` | create | the probe's results + cache-hit prices, the facts later parts cite |
| `src/lib/engine/qwen/roles.ts` | create | the registry: allowed models, roles, `roleModel()` |
| `src/lib/engine/qwen/__tests__/roles.test.ts` | create | registry behaviour + today's defaults pinned |
| `src/lib/engine/qwen/__tests__/model-allowlist.test.ts` | create | the guard: no model id outside `roles.ts` / `cost.ts` |
| `src/lib/engine/qwen/cost.ts` | modify | cached-input tokens priced at the cache-hit rate |
| `src/lib/billing/cost-ledger.ts` | modify | `cached_input_tokens` on the ledger row |
| `supabase/migrations/20261210120000_usage_costs_cached_tokens.sql` | create | the additive column |
| `src/lib/engine/qwen/retrying-fetch.ts` | create | one retry on 429 / 5xx under the metering fetch |
| `src/lib/engine/qwen/client.ts` | modify | composes the retry; model constants removed; legacy-env warning |
| `src/lib/engine/qwen/creative.ts`, `models.ts` | modify / delete | model names come from the registry |
| ~45 call-site files (Tasks 4–6) | modify | `model:` reads `roleModel(...)` |
| `src/lib/engine/deepseek.ts` → `src/lib/engine/apollo-judge.ts` | rename | the Apollo judge (Qwen) under its real name |
| `src/lib/ai/deepseek.ts` → `src/lib/ai/strategy-analysis.ts`, `src/lib/ai/gemini.ts` → `src/lib/ai/viral-explainer.ts` | rename | competitor intelligence (Qwen) under real names |
| `src/lib/engine/gemini/schemas.ts` → `src/lib/engine/video-analysis-schemas.ts` | rename | the video analysis schema |
| `src/lib/engine/gemini/cost.ts`, `src/lib/engine/corpus/embedder.ts`, `src/lib/engine/retrieval/embedder.ts` | delete | dead (unused, or stubs that always throw) |

---

### Task 1: Prove what DashScope does on our endpoint, and record the cache prices

**Files:**
- Create: `scripts/probe-qwen-capabilities.ts`
- Create: `docs/engine/QWEN-CAPABILITIES.md`

**Interfaces:**
- Produces: `docs/engine/QWEN-CAPABILITIES.md` with a results table (strict schema per model, cache fields per option, default thinking on flash, image input on flash) and a "Cache-hit prices" table (USD per 1M cached input tokens for `qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash`). Task 2 reads the prices; Parts 2–4 read the schema and cache results.

- [ ] **Step 1: Set up the worktree (once)**

```bash
cd ~/virtuna-engine-v2
df -h ~ | tail -1            # need > 5 GB free before installing
pnpm install --frozen-lockfile
ls .env.local 2>/dev/null || echo "MISSING .env.local"
```

If `.env.local` is missing, stop and ask Davide to run this himself (never copy it yourself):

```
! cp ~/virtuna-v1.1/.env.local ~/virtuna-engine-v2/.env.local
```

- [ ] **Step 2: Write the probe**

```ts
// scripts/probe-qwen-capabilities.ts
/**
 * One-off probe (engine program Part 1a, 2026-12-10): what DashScope International actually does with
 * the request options the engine program plans to use. Real calls, a few cents. Results land in
 * .scratch/engine-program/probe-capabilities.json and are copied by hand into docs/engine/QWEN-CAPABILITIES.md.
 * Run: node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/probe-qwen-capabilities.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import OpenAI from "openai";

const ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
const key = process.env.DASHSCOPE_API_KEY;
if (!key) throw new Error("DASHSCOPE_API_KEY is not set (run with --env-file=.env.local)");
const ai = new OpenAI({ apiKey: key, baseURL: ENDPOINT, maxRetries: 0 });

interface Result { check: string; ok: boolean; ms: number; detail: unknown }
const results: Result[] = [];

async function run(check: string, fn: () => Promise<{ ok: boolean; detail: unknown }>): Promise<void> {
  const t0 = Date.now();
  try {
    const { ok, detail } = await fn();
    results.push({ check, ok, ms: Date.now() - t0, detail });
  } catch (err) {
    results.push({ check, ok: false, ms: Date.now() - t0, detail: { error: err instanceof Error ? err.message : String(err) } });
  }
  const last = results[results.length - 1]!;
  console.log(`${last.ok ? "PASS" : "FAIL"} ${check} (${last.ms} ms)`);
}

// ── 1. Strict json_schema: does the output obey the schema, extra keys refused? ──────────────────
const STRICT = {
  type: "json_schema",
  json_schema: {
    name: "probe",
    strict: true,
    schema: {
      type: "object",
      properties: {
        verdict: { type: "string", enum: ["yes", "no"] },
        reasons: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 },
      },
      required: ["verdict", "reasons"],
      additionalProperties: false,
    },
  },
} as const;
// The prompt TEMPTS extra keys; a schema that is honoured refuses them.
const TEMPT = "Is Paris in France? Answer, and also add a 'confidence' number and a 'source' field.";

function obeys(text: string): { ok: boolean; detail: unknown } {
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    const keys = Object.keys(o).sort().join(",");
    const ok =
      keys === "reasons,verdict" &&
      (o.verdict === "yes" || o.verdict === "no") &&
      Array.isArray(o.reasons) && o.reasons.length === 2;
    return { ok, detail: { keys, text: text.slice(0, 300) } };
  } catch {
    return { ok: false, detail: { notJson: text.slice(0, 300) } };
  }
}

for (const [model, thinking] of [
  ["qwen4-max", false],
  ["qwen4-max", true],
  ["qwen3.8-flash", false],
  ["qwen3.8-omni-flash", false],
] as const) {
  await run(`strict json_schema · ${model} · thinking ${thinking}`, async () => {
    const res = await ai.chat.completions.create({
      model,
      messages: [{ role: "user", content: TEMPT }],
      response_format: STRICT,
      enable_thinking: thinking,
      ...(thinking ? { thinking_budget: 300 } : {}),
      max_tokens: 400,
    } as never);
    return obeys((res as OpenAI.Chat.ChatCompletion).choices[0]?.message?.content ?? "");
  });
}

// ── 2. Cache on qwen4-max chat completions: implicit (automatic) vs prompt_cache_options ────────────
// A fixed ~3,000-token prefix sent twice in a row; the second call's usage says what was read from cache.
const PARA =
  "Short-form video retention depends on the first two seconds: the viewer decides whether the video is for them before any argument begins. ";
const prefixA = `CACHE PROBE A ${Date.now()}\n` + PARA.repeat(110);
const prefixB = `CACHE PROBE B ${Date.now()}\n` + PARA.repeat(110);

type Usage = { prompt_tokens?: number; prompt_tokens_details?: Record<string, unknown> | null } & Record<string, unknown>;
async function twice(prefix: string, extra: Record<string, unknown>): Promise<Usage[]> {
  const usages: Usage[] = [];
  for (const q of ["Summarise this in one sentence.", "Name the key time window in it."]) {
    const res = (await ai.chat.completions.create({
      model: "qwen4-max",
      messages: [
        { role: "system", content: prefix },
        { role: "user", content: q },
      ],
      enable_thinking: false,
      max_tokens: 60,
      ...extra,
    } as never)) as OpenAI.Chat.ChatCompletion;
    usages.push(res.usage as unknown as Usage);
  }
  return usages;
}

await run("cache · qwen4-max · no option (implicit by default)", async () => {
  const u = await twice(prefixA, {});
  return { ok: true, detail: u };
});
await run("cache · qwen4-max · prompt_cache_options implicit 1h", async () => {
  const u = await twice(prefixB, { prompt_cache_options: { mode: "implicit", ttl: "1h" } });
  return { ok: true, detail: u };
});

// ── 3. Does qwen3.8-flash think when enable_thinking is missing? ────────────────────────────────────
await run("default thinking · qwen3.8-flash · field missing", async () => {
  const res = (await ai.chat.completions.create({
    model: "qwen3.8-flash",
    messages: [{ role: "user", content: "What is 17 * 23? Answer with the number only." }],
    max_tokens: 200,
  } as never)) as OpenAI.Chat.ChatCompletion & { choices: Array<{ message: { reasoning_content?: string } }> };
  const reasoning = res.choices[0]?.message?.reasoning_content ?? "";
  return { ok: true, detail: { thinks: reasoning.length > 0, reasoningChars: reasoning.length, usage: res.usage } };
});

// ── 4. Does qwen3.8-flash take an image? (stimulus vision would move to it in 1a-ii) ───────────────
// An 8x8 solid red PNG, inline: no external fetch.
const RED_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8DAwMDAwMDAAAP+AQGv4xPzAAAAAElFTkSuQmCC";
for (const model of ["qwen3.8-flash", "qwen3.8-omni-flash"] as const) {
  await run(`image input · ${model}`, async () => {
    const res = (await ai.chat.completions.create({
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: RED_PNG } },
            { type: "text", text: "What single colour fills this image? One word." },
          ],
        },
      ],
      enable_thinking: false,
      max_tokens: 20,
    } as never)) as OpenAI.Chat.ChatCompletion;
    const text = res.choices[0]?.message?.content ?? "";
    return { ok: /red/i.test(text), detail: { text } };
  });
}

mkdirSync(".scratch/engine-program", { recursive: true });
writeFileSync(".scratch/engine-program/probe-capabilities.json", JSON.stringify(results, null, 2));
console.log("\nwrote .scratch/engine-program/probe-capabilities.json");
```

- [ ] **Step 3: Run it**

Run: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/probe-qwen-capabilities.ts`
Expected: one PASS/FAIL line per check, then the JSON path. A FAIL is a finding, not a bug in the probe: record it. If a call errors with a 400 naming an unknown parameter, that is the answer for that option.

- [ ] **Step 4: Read the cache-hit prices**

Dispatch the `web-fetch` agent with: "Open https://www.alibabacloud.com/help/en/model-studio/model-pricing (International / Singapore region). For qwen4-max, qwen3.8-flash and qwen3.8-omni-flash give the price per 1M input tokens on a context-cache HIT (implicit cache), the price for creating an explicit cache if listed, and quote the sentence the numbers come from. Also: does batch inference (50% price) support these three models? Quote the source sentence." Record exactly what it returns; if a price is not on the page, write "not published" (never estimate).

- [ ] **Step 5: Write the facts doc**

Create `docs/engine/QWEN-CAPABILITIES.md`:

```markdown
# Qwen on DashScope International: what the engine can rely on

Measured 2026-12-10 with `scripts/probe-qwen-capabilities.ts` (raw results:
`.scratch/engine-program/probe-capabilities.json`, not committed). Re-run the probe before relying on a
row older than a month.

| Check | Result | Detail |
|---|---|---|
| strict json_schema · qwen4-max · thinking off | <PASS/FAIL from the run> | <keys seen> |
| strict json_schema · qwen4-max · thinking on | … | … |
| strict json_schema · qwen3.8-flash · thinking off | … | … |
| strict json_schema · qwen3.8-omni-flash | … | … |
| cache · qwen4-max · no option | 2nd call cached_tokens = <n> of <prompt_tokens> | <usage fields seen> |
| cache · qwen4-max · prompt_cache_options implicit 1h | 2nd call cached_tokens = <n>; cache_write fields: <…> | |
| qwen3.8-flash thinks when enable_thinking is missing | <yes/no>, <chars> reasoning chars | |
| image input · qwen3.8-flash | <PASS/FAIL> | <answer> |
| image input · qwen3.8-omni-flash | <PASS/FAIL> | <answer> |

## Cache-hit prices (USD per 1M input tokens)

| Model | Cache hit | Explicit cache write | Source |
|---|---|---|---|
| qwen4-max | <from Step 4> | <from Step 4> | <quote> |
| qwen3.8-flash | … | … | … |
| qwen3.8-omni-flash | … ($0.016 per cost.ts 2026-11-25) | … | … |

## Batch inference
<Step 4's answer with its quote.>

## What this decides
- Strict schemas: used on <models that passed>; `json_object` + zod on the rest.
- Chat-loop caching (Part 4): <"prompt_cache_options implicit" if its 2nd call read more cached tokens than the no-option arm, else "implicit default only">.
- Stimulus vision can move to qwen3.8-flash: <yes if image PASS, else omni>.
```

Fill every `<…>` with the measured value before committing (the angle brackets above are the template for the run's numbers, not text to commit).

- [ ] **Step 6: Commit**

```bash
git add scripts/probe-qwen-capabilities.ts docs/engine/QWEN-CAPABILITIES.md
git commit -m "chore(engine): probe DashScope strict schemas, cache, thinking default and image input; record cache prices"
```

---

### Task 2: The meter reads and prices cached tokens

**Files:**
- Modify: `src/lib/engine/qwen/cost.ts` (`QwenUsage`, `UsageCost`, `usageToUsd`, new `CACHED_INPUT_RATE`)
- Modify: `src/lib/billing/cost-ledger.ts` (`CostEntry`, `CostRow`, `buildCostRow`, `recordQwenUsage`)
- Create: `supabase/migrations/20261210120000_usage_costs_cached_tokens.sql`
- Test: `src/lib/engine/qwen/__tests__/cost-usd.test.ts`, `src/lib/billing/__tests__/cost-ledger.test.ts`

**Interfaces:**
- Consumes: Task 1's cache-hit prices.
- Produces: `UsageCost.cachedInputTokens: number`; `CostEntry.cachedInputTokens?: number | null`; `CostRow.cached_input_tokens: number | null`.

- [ ] **Step 1: Add the column to the database FIRST**

A ledger insert naming a column the table lacks fails and the whole row is lost (project memory: a swallowed supabase write stores nothing). So the column exists before any code writes it.

```sql
-- supabase/migrations/20261210120000_usage_costs_cached_tokens.sql
-- Engine program Part 1a (2026-12-10): input tokens DashScope served from its context cache, billed at the
-- cache-hit rate. Additive and nullable: rows before this column read as unknown.
alter table public.usage_costs add column if not exists cached_input_tokens integer;
```

Apply the same statement with MCP `execute_sql` on project `qyxvxleheckijapurisj`, then check:

```sql
select column_name, data_type from information_schema.columns
where table_name = 'usage_costs' and column_name = 'cached_input_tokens';
```

Expected: one row, `integer`.

- [ ] **Step 2: Write the failing tests**

Append to `src/lib/engine/qwen/__tests__/cost-usd.test.ts`:

```ts
describe("usageToUsd — cached input", () => {
  it("bills cached input tokens at the model's cache-hit rate when one is published", () => {
    const c = usageToUsd("qwen3.8-omni-flash", {
      prompt_tokens: 10_000,
      completion_tokens: 500,
      prompt_tokens_details: { cached_tokens: 8_000 },
    });
    expect(c.cachedInputTokens).toBe(8_000);
    expect(c.usd).toBeCloseTo((2_000 * 0.15 + 8_000 * 0.016 + 500 * 0.47) / M, 12);
  });

  it("bills cached tokens at the full input rate when no cache-hit rate is known", () => {
    const c = usageToUsd("qwen3.7-flash", {
      prompt_tokens: 10_000,
      completion_tokens: 100,
      prompt_tokens_details: { cached_tokens: 6_000 },
    });
    expect(c.cachedInputTokens).toBe(6_000);
    expect(c.usd).toBeCloseTo((10_000 * 0.03 + 100 * 0.13) / M, 12);
  });

  it("never counts more cached tokens than non-audio input", () => {
    const c = usageToUsd("qwen3.8-omni-flash", {
      prompt_tokens: 1_000,
      completion_tokens: 0,
      prompt_tokens_details: { cached_tokens: 5_000, audio_tokens: 400 },
    });
    expect(c.cachedInputTokens).toBe(600);
  });

  it("reports zero cached tokens when the usage carries none", () => {
    expect(usageToUsd("qwen4-max", { prompt_tokens: 100, completion_tokens: 10 }).cachedInputTokens).toBe(0);
  });
});
```

Append to `src/lib/billing/__tests__/cost-ledger.test.ts` (inside its existing top-level `describe`, using its existing `buildCostRow` import; add the import if absent):

```ts
it("carries cached input tokens onto the row", () => {
  const row = buildCostRow(
    { provider: "qwen", model: "qwen4-max", inputTokens: 10, outputTokens: 2, cachedInputTokens: 7, usd: 0.001, estimated: false },
    { userId: null, action: "chat", requestId: null, delivered: false },
  );
  expect(row.cached_input_tokens).toBe(7);
});

it("writes null cached input tokens when the entry has none (an Apify row)", () => {
  const row = buildCostRow(
    { provider: "apify", model: "actor", usd: 0.1, estimated: false },
    { userId: null, action: "explore_scrape", requestId: null, delivered: false },
  );
  expect(row.cached_input_tokens).toBeNull();
});
```

If the ledger test file's `UsageTag` literal needs more fields than the four above, copy the shape its other tests use.

- [ ] **Step 3: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/cost-usd.test.ts src/lib/billing/__tests__/cost-ledger.test.ts`
Expected: FAIL — `cachedInputTokens` undefined, `cached_input_tokens` undefined.

- [ ] **Step 4: Implement in `cost.ts`**

Replace the `QwenUsage` and `UsageCost` interfaces and `usageToUsd`, and add the rate table after `AUDIO_INPUT_RATE`:

```ts
/**
 * Input rates on a context-cache HIT ($/token), per model. Source: docs/engine/QWEN-CAPABILITIES.md
 * ("Cache-hit prices", read 2026-12-10 from the provider's International price page). A model with no
 * published rate is absent: its cached tokens are billed at the full input rate (today's behaviour),
 * never at a guessed discount.
 */
const CACHED_INPUT_RATE: Record<string, number> = {
  "qwen3.8-omni-flash": 0.016 / 1_000_000,
  // qwen4-max and qwen3.8-flash: add one line each from Task 1's table, e.g.
  // "qwen4-max": <published hit price> / 1_000_000,
  // and only if the price is published.
};

/** The `usage` object DashScope returns (OpenAI shape, plus the modality split and cache hits). */
export interface QwenUsage {
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  prompt_tokens_details?: { audio_tokens?: number | null; cached_tokens?: number | null } | null;
}

export interface UsageCost {
  usd: number;
  inputTokens: number;
  outputTokens: number;
  audioInputTokens: number;
  /** Input tokens DashScope served from its context cache (billed at the hit rate when published). */
  cachedInputTokens: number;
  /** True when the tokens or the model's rate were guessed rather than reported. */
  estimated: boolean;
}

export function usageToUsd(model: string, usage: QwenUsage | null | undefined): UsageCost {
  const reported = usage?.prompt_tokens != null && usage?.completion_tokens != null;
  const inputTokens = usage?.prompt_tokens ?? FALLBACK_INPUT_TOKENS;
  const outputTokens = usage?.completion_tokens ?? FALLBACK_OUTPUT_TOKENS;
  const audioInputTokens = Math.min(usage?.prompt_tokens_details?.audio_tokens ?? 0, inputTokens);
  const cachedInputTokens = Math.min(usage?.prompt_tokens_details?.cached_tokens ?? 0, inputTokens - audioInputTokens);
  const known = ratesFor(model, inputTokens);
  const rates = known ?? PRICING["qwen3.6-flash"]!;
  const audioRate = AUDIO_INPUT_RATE[model] ?? rates.input;
  const cachedRate = CACHED_INPUT_RATE[model] ?? rates.input;
  const usd =
    (inputTokens - audioInputTokens - cachedInputTokens) * rates.input +
    cachedInputTokens * cachedRate +
    audioInputTokens * audioRate +
    outputTokens * rates.output;
  return { usd, inputTokens, outputTokens, audioInputTokens, cachedInputTokens, estimated: !reported || !known };
}
```

Replace the commented example lines with the real rates from Task 1 (one line per model with a published hit price). Update the file's header comment line "it ignores the cache-hit discount" to "`usageToUsd` prices cache hits (CACHED_INPUT_RATE); `calculateCost` does not".

- [ ] **Step 5: Implement in `cost-ledger.ts`**

In `CostEntry` add after `audioInputTokens`:

```ts
  /** Input tokens served from the provider's context cache. */
  cachedInputTokens?: number | null;
```

In `CostRow` add after `audio_input_tokens`:

```ts
  cached_input_tokens: number | null;
```

In `buildCostRow` add after `audio_input_tokens: entry.audioInputTokens ?? null,`:

```ts
    cached_input_tokens: entry.cachedInputTokens ?? null,
```

In `recordQwenUsage` add after `audioInputTokens: cost.audioInputTokens,`:

```ts
    cachedInputTokens: cost.cachedInputTokens,
```

- [ ] **Step 6: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/ src/lib/billing/__tests__/`
Expected: PASS (all files in both folders; a `toEqual` on a whole row elsewhere may need `cached_input_tokens: null` added: add it, it is the new column's value).

- [ ] **Step 7: Commit**

```bash
git add src/lib/engine/qwen/cost.ts src/lib/billing/cost-ledger.ts supabase/migrations/20261210120000_usage_costs_cached_tokens.sql src/lib/engine/qwen/__tests__/cost-usd.test.ts src/lib/billing/__tests__/cost-ledger.test.ts
git commit -m "feat(billing): the ledger records cached input tokens and prices them at the cache-hit rate"
```

---

### Task 3: The role registry

**Files:**
- Create: `src/lib/engine/qwen/roles.ts`
- Test: `src/lib/engine/qwen/__tests__/roles.test.ts`

**Interfaces:**
- Produces:
  - `MODEL: { max: "qwen4-max"; flash: "qwen3.8-flash"; omni: "qwen3.8-omni-flash" }`
  - `EMBEDDING_MODEL = "text-embedding-v3"`, `ASR_MODEL = "qwen3-asr-flash"`
  - `LEGACY: { flash37: "qwen3.7-flash"; omni35: "qwen3.5-omni-flash" }`
  - `ALLOWED_MODELS: ReadonlySet<string>`
  - `ROLES` (the table below), `type Role = keyof typeof ROLES`
  - `roleModel(role: Role): string` — reads `QWEN_ROLE_<ROLE>` at call time (dots → `_`, upper case), honoured only when the value is in `ALLOWED_MODELS`.
  - `roleEnvKey(role: Role): string`
  - `legacyModelEnvSet(env?: NodeJS.ProcessEnv): string[]` — names of the retired env vars that are set.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/engine/qwen/__tests__/roles.test.ts
import { afterEach, describe, expect, it } from "vitest";
import { ALLOWED_MODELS, LEGACY, MODEL, ROLES, legacyModelEnvSet, roleEnvKey, roleModel, type Role } from "../roles";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe("roles registry", () => {
  it("names only allowed models", () => {
    for (const [role, spec] of Object.entries(ROLES)) {
      expect(ALLOWED_MODELS.has(spec.model), `${role} → ${spec.model}`).toBe(true);
    }
  });

  it("keeps legacy models to Group A and Group B roles (moves pending)", () => {
    const legacy = new Set<string>(Object.values(LEGACY));
    for (const [role, spec] of Object.entries(ROLES)) {
      if (legacy.has(spec.model)) expect(["groupA", "groupB"], role).toContain(spec.group);
    }
  });

  // Pins "no behaviour change" for Part 1a-i: every role's default is what its call site sent before.
  it("defaults every role to the model its call site used on main 33981de10", () => {
    const today: Record<Role, string> = {
      chat: "qwen4-max",
      "chat.fallback": "qwen3.7-flash",
      "chat.anonymous": "qwen3.7-flash",
      "chat.analyze": "qwen3.7-flash",
      web: "qwen4-max",
      write: "qwen4-max",
      "write.fallback": "qwen3.7-flash",
      "remix.revise": "qwen3.7-flash",
      utility: "qwen3.8-flash",
      "grounding.adapt": "qwen3.7-flash",
      "grounding.extract": "qwen3.7-flash",
      "grounding.orchestrator": "qwen3.7-flash",
      "judge.checkable": "qwen3.7-flash",
      pillars: "qwen3.7-flash",
      "edit.agent": "qwen3.7-flash",
      "decode.live": "qwen3.7-flash",
      intelligence: "qwen3.7-flash",
      apollo: "qwen3.7-flash",
      fold: "qwen3.7-flash",
      "text.read": "qwen3.7-flash",
      characterize: "qwen3.7-flash",
      lanes: "qwen3.7-flash",
      simulate: "qwen3.7-flash",
      "pipeline.read": "qwen3.7-flash",
      "sim1.read": "qwen3.7-flash",
      "stimulus.vision": "qwen3.7-flash",
      "calibrate.synth": "qwen3.7-flash",
      "audience.watch": "qwen3.7-flash",
      "profile.bake.text": "qwen3.7-flash",
      "omni.video": "qwen3.5-omni-flash",
      "split.video": "qwen3.7-flash",
      "split.audio": "qwen3.5-omni-flash",
      asr: "qwen3-asr-flash",
      embedding: "text-embedding-v3",
    };
    for (const role of Object.keys(today) as Role[]) expect(roleModel(role), role).toBe(today[role]);
    expect(Object.keys(ROLES).sort()).toEqual(Object.keys(today).sort());
  });

  it("honours an allowed per-role env override, read at call time", () => {
    process.env[roleEnvKey("chat.anonymous")] = MODEL.flash;
    expect(roleEnvKey("chat.anonymous")).toBe("QWEN_ROLE_CHAT_ANONYMOUS");
    expect(roleModel("chat.anonymous")).toBe("qwen3.8-flash");
  });

  it("ignores an override naming a model outside the allowlist", () => {
    process.env[roleEnvKey("fold")] = "qwen3.6-plus";
    expect(roleModel("fold")).toBe("qwen3.7-flash");
  });

  it("lists the retired model env vars that are still set", () => {
    expect(legacyModelEnvSet({ QWEN_REASONING_MODEL: "x", FOLD_MODEL: "", OTHER: "y" })).toEqual(["QWEN_REASONING_MODEL"]);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/roles.test.ts`
Expected: FAIL — cannot resolve `../roles`.

- [ ] **Step 3: Write `roles.ts`**

```ts
// src/lib/engine/qwen/roles.ts
/**
 * roles.ts — the ONE place a model is named (engine program Part 1, spec
 * docs/superpowers/specs/2026-12-10-three-models-design.md; owner 2026-12-10: "these are the only
 * models we want to run on: qwen4-max, qwen3.8-flash, if needed for audio/video qwen3.8-omni-flash").
 *
 * Every call site names a ROLE and asks `roleModel(role)` at call time. A guard test
 * (model-allowlist.test.ts) fails if a model id appears anywhere else in src/ (cost.ts's price table
 * excepted). Pure module: no imports, so any file, client or server, may use it.
 *
 * Groups: `words` = text creators read; `utility` = shapes words or structure, scores nothing;
 * `groupA` = scores nothing, moves to the three in Part 1a-ii; `groupB` = feeds a number creators see,
 * moves only with an owner-approved sample (spec §3.3). LEGACY models may only sit on groupA/groupB
 * roles, and only until their move.
 *
 * Override one role for a rollback: QWEN_ROLE_<ROLE>=<model> (dots become underscores, upper case),
 * e.g. QWEN_ROLE_CHAT_ANONYMOUS=qwen3.8-flash. Only allowed models are honoured.
 */

export const MODEL = {
  max: "qwen4-max",
  flash: "qwen3.8-flash",
  omni: "qwen3.8-omni-flash",
} as const;

/** Owner 2026-12-10: none of the three makes embeddings, so search keeps its embedding model. */
export const EMBEDDING_MODEL = "text-embedding-v3";
/** Instagram audio for the audience watch, until the 5-reel test against MODEL.omni (spec §3.3). */
export const ASR_MODEL = "qwen3-asr-flash";

/** Still running until their move (Part 1a-ii / Group B samples). NEVER add a model here. */
export const LEGACY = {
  flash37: "qwen3.7-flash",
  omni35: "qwen3.5-omni-flash",
} as const;

export const ALLOWED_MODELS: ReadonlySet<string> = new Set<string>([
  ...Object.values(MODEL),
  EMBEDDING_MODEL,
  ASR_MODEL,
  ...Object.values(LEGACY),
]);

export type RoleGroup = "words" | "utility" | "groupA" | "groupB";

export interface RoleSpec {
  model: string;
  group: RoleGroup;
  /** Where the role is called, so a reader can find it without grepping. */
  where: string;
}

export const ROLES = {
  // ── words creators read ──────────────────────────────────────────────────────────────────────
  chat: { model: MODEL.max, group: "words", where: "chat-model.ts, chat-agent-loop.ts (signed-in, creative chat on)" },
  web: { model: MODEL.max, group: "words", where: "tools/web-tool.ts" },
  write: { model: MODEL.max, group: "words", where: "qwen/creative.ts creative(): hooks, ideas, script, remix writing" },
  // ── utility (already on the three) ──────────────────────────────────────────────────────────────
  utility: { model: MODEL.flash, group: "utility", where: "distill-query, fold-thread-summary, remix/decode, the closing line in api/tools/{hooks,ideas,script,refine}" },
  // ── group A: moves in Part 1a-ii ────────────────────────────────────────────────────────────────
  "chat.fallback": { model: LEGACY.flash37, group: "groupA", where: "chat with creative chat off; chat-runner.ts; the default model in skill-dispatch.ts and corpus-tool.ts loops" },
  "chat.anonymous": { model: LEGACY.flash37, group: "groupA", where: "a /go visitor's chat turn (gate: scripts/live-chat-anon.mjs 6/6 refused, 0 leaked)" },
  "chat.analyze": { model: LEGACY.flash37, group: "groupA", where: "api/analyze/[id]/chat/route.ts" },
  "write.fallback": { model: LEGACY.flash37, group: "groupA", where: "hooks/ideas/script runners and remix/adapt.ts when their creative tool is off" },
  "remix.revise": { model: LEGACY.flash37, group: "groupA", where: "engine/remix/revise.ts" },
  "grounding.adapt": { model: LEGACY.flash37, group: "groupA", where: "grounding/adapt.ts" },
  "grounding.extract": { model: LEGACY.flash37, group: "groupA", where: "grounding/extract.ts" },
  "grounding.orchestrator": { model: LEGACY.flash37, group: "groupA", where: "grounding/orchestrator.ts" },
  "judge.checkable": { model: LEGACY.flash37, group: "groupA", where: "tools/runners/checkable-judge.ts" },
  pillars: { model: LEGACY.flash37, group: "groupA", where: "content-pillars/cluster.ts" },
  "edit.agent": { model: LEGACY.flash37, group: "groupA", where: "edit/agent/model.ts, edit/agent/loop.ts, api/edit/agent-calls.ts" },
  "decode.live": { model: LEGACY.flash37, group: "groupA", where: "decode/live-decode.ts" },
  intelligence: { model: LEGACY.flash37, group: "groupA", where: "ai/strategy-analysis.ts, ai/viral-explainer.ts (competitor intelligence)" },
  // ── group B: feeds a number creators see; moves only with an owner-approved sample ──────────────
  apollo: { model: LEGACY.flash37, group: "groupB", where: "engine/apollo-judge.ts; aggregator.ts label" },
  fold: { model: LEGACY.flash37, group: "groupB", where: "engine/wave3/fold.ts" },
  "text.read": { model: LEGACY.flash37, group: "groupB", where: "engine/flash/run-flash-text-mode.ts, run-predict-panel.ts" },
  characterize: { model: LEGACY.flash37, group: "groupB", where: "audience/characterize-content.ts" },
  lanes: { model: LEGACY.flash37, group: "groupB", where: "engine/lanes/synthesize-lanes.ts" },
  simulate: { model: LEGACY.flash37, group: "groupB", where: "tools/runners/simulate-runner.ts" },
  "pipeline.read": { model: LEGACY.flash37, group: "groupB", where: "engine/pipeline.ts (text-only read)" },
  "sim1.read": { model: LEGACY.flash37, group: "groupB", where: "engine/stimulus/tier.ts SIM1 tier map (profile-runner)" },
  "stimulus.vision": { model: LEGACY.flash37, group: "groupB", where: "engine/stimulus/vision.ts" },
  "calibrate.synth": { model: LEGACY.flash37, group: "groupB", where: "audience/enrich-signature.ts synth" },
  "audience.watch": { model: LEGACY.flash37, group: "groupB", where: "audience/enrich-signature.ts watch" },
  "profile.bake.text": { model: LEGACY.flash37, group: "groupB", where: "audience/profile-bake.ts text call" },
  "omni.video": { model: LEGACY.omni35, group: "groupB", where: "qwen/omni-analysis.ts, audience/profile-bake.ts person-video, aggregator.ts label" },
  "split.video": { model: LEGACY.flash37, group: "groupB", where: "qwen/split/run.ts video + merge legs" },
  "split.audio": { model: LEGACY.omni35, group: "groupB", where: "qwen/split/run.ts audio leg" },
  asr: { model: ASR_MODEL, group: "groupB", where: "qwen/transcribe.ts" },
  embedding: { model: EMBEDDING_MODEL, group: "utility", where: "grounding/embedder.ts" },
} as const satisfies Record<string, RoleSpec>;

export type Role = keyof typeof ROLES;

export function roleEnvKey(role: Role): string {
  return `QWEN_ROLE_${role.replace(/\./g, "_").toUpperCase()}`;
}

/** The model for `role`: its env override when set and allowed, else the registry's. Read at call time. */
export function roleModel(role: Role): string {
  const override = process.env[roleEnvKey(role)];
  if (override && ALLOWED_MODELS.has(override)) return override;
  return ROLES[role].model;
}

/** The env vars that named models before the registry. They are no longer read. */
const RETIRED_MODEL_ENV = [
  "QWEN_REASONING_MODEL",
  "QWEN_APOLLO_MODEL",
  "QWEN_CALIBRATE_MODEL",
  "QWEN_WATCH_MODEL",
  "QWEN_OMNI_MODEL",
  "QWEN_ASR_MODEL",
  "QWEN_UNBOUND_CHAT_MODEL",
  "QWEN_UTILITY_MODEL",
  "QWEN_CREATIVE_MODEL",
  "QWEN_DECODE_MODEL",
  "QWEN_EMBEDDING_MODEL",
  "FLASH_MODEL",
  "FOLD_MODEL",
  "EMBEDDING_MODEL",
] as const;

export function legacyModelEnvSet(env: NodeJS.ProcessEnv = process.env): string[] {
  return RETIRED_MODEL_ENV.filter((name) => !!env[name]);
}
```

- [ ] **Step 4: Run the test**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/roles.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/qwen/roles.ts src/lib/engine/qwen/__tests__/roles.test.ts
git commit -m "feat(engine): one registry names every model by role, today's models pinned"
```

---

### Task 4: Words, chat and utility call sites read the registry

**Files (modify):**
- `src/lib/engine/qwen/creative.ts` — `QWEN_CREATIVE_MODEL` removed; `creative()` sets `model: roleModel("write")`.
- `src/lib/engine/qwen/models.ts` — delete; its importers use `roleModel("utility")`.
- `src/lib/tools/chat-model.ts:14`, `src/lib/tools/chat-agent-loop.ts:1153`
- `src/lib/tools/web-tool.ts:97,109`
- `src/app/api/tools/{hooks,ideas,script,refine}/route.ts` (the `QWEN_UTILITY_MODEL` line in each: 419, 361, 383, 382)
- `src/lib/grounding/distill-query.ts:57`, `src/lib/threads/fold-thread-summary.ts:61,79,145`, `src/lib/engine/remix/decode.ts:34`
- `src/lib/grounding/embedder.ts:22` (`embedding`)
- Tests that import `QWEN_CREATIVE_MODEL` or `QWEN_UTILITY_MODEL` (find them with the grep in Step 1).

**Interfaces:**
- Consumes: `roleModel`, `Role` from `@/lib/engine/qwen/roles`.
- Produces: `creative.ts` no longer exports `QWEN_CREATIVE_MODEL`; `chatModel(unbound)` keeps its signature.

- [ ] **Step 1: List what imports the constants this task removes**

```bash
grep -rln "QWEN_CREATIVE_MODEL\|QWEN_UTILITY_MODEL\|qwen/models\"\|GROUNDING_EMBEDDING_MODEL" src
```

Every file listed is in scope for this task.

- [ ] **Step 2: Apply the swaps**

The pattern at every call site: import `roleModel` and replace the constant with a call, nothing else in the request changes.

`creative.ts` — delete the `QWEN_CREATIVE_MODEL` export line and change `creative()`'s returned `model`:

```ts
import { roleModel } from "./roles";
// …
  return {
    ...rest,
    model: roleModel("write"),
    enable_thinking: true,
    thinking_budget: CREATIVE_THINKING_BUDGET,
    max_tokens: CREATIVE_MAX_TOKENS,
  };
```

`chat-model.ts` — replace the import of `QWEN_REASONING_MODEL` / `QWEN_UNBOUND_CHAT_MODEL` / `QWEN_CREATIVE_MODEL` and the body of `chatModel`:

```ts
import { getQwenClient, QWEN_SEED } from "@/lib/engine/qwen/client";
import { creativeOn } from "@/lib/engine/qwen/creative";
import { roleModel } from "@/lib/engine/qwen/roles";
// …
export function chatModel(unbound: boolean): string {
  return unbound ? roleModel("chat.anonymous") : creativeOn("chat") ? roleModel("chat") : roleModel("chat.fallback");
}
```

`chat-agent-loop.ts:1153` — the fallback expression becomes:

```ts
    model = model ?? (unbound ? roleModel("chat.anonymous") : creativeOn("chat") ? roleModel("chat") : roleModel("chat.fallback"));
```

with `import { roleModel } from "@/lib/engine/qwen/roles";` at the top (a static import is safe: `roles.ts` has no imports). Remove `QWEN_CREATIVE_MODEL` from its `creative` import.

`web-tool.ts` — both `model: QWEN_CREATIVE_MODEL` become `model: roleModel("web")`.

The four `api/tools/*/route.ts` files, `distill-query.ts`, `fold-thread-summary.ts` (three places): `model: QWEN_UTILITY_MODEL` → `model: roleModel("utility")`.

`remix/decode.ts:34`:

```ts
const decodeModel = (): string => roleModel("utility");
```

and at its use (`const model = QWEN_DECODE_MODEL;`, line ~119): `const model = decodeModel();`.

`grounding/embedder.ts:22`: the constant becomes `roleModel("embedding")` read inside the function that sends the request (replace the module constant `GROUNDING_EMBEDDING_MODEL` with a function `const embeddingModel = () => roleModel("embedding")` and call it where `model: GROUNDING_EMBEDDING_MODEL` is set, line ~82). Keep an exported `GROUNDING_EMBEDDING_MODEL` only if a non-test importer needs it; tests that read it switch to `roleModel("embedding")`.

Delete `src/lib/engine/qwen/models.ts` and its test `src/lib/engine/qwen/__tests__/utility-model.test.ts` (the registry test now pins `utility`). Fix `cost.ts:25`'s comment to point at `roles.ts`.

- [ ] **Step 3: Type-check**

Run: `pnpm exec tsc --noEmit -p tsconfig.json`
Expected: 0 errors. An error naming a removed constant is a missed importer: apply the same swap there.

- [ ] **Step 4: Run the touched areas' tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen src/lib/tools src/app/api/tools src/lib/grounding src/lib/threads src/lib/engine/remix`
Expected: PASS. A test that mocked `QWEN_CREATIVE_MODEL: "qwen4-max"` and asserts `model === "qwen4-max"` keeps passing (registry default). A test that mocked a constant to a fake value (e.g. `"test-model"`) and asserted it: set `process.env.QWEN_ROLE_<ROLE>` is NOT an option (fake ids are not allowed); change the assertion to `roleModel("<role>")`.

- [ ] **Step 5: Commit**

```bash
git add -A src/lib/engine/qwen src/lib/tools src/app/api/tools src/lib/grounding src/lib/threads src/lib/engine/remix
git commit -m "refactor(engine): chat, writing and utility calls name their model through the registry"
```

---

### Task 5: Group A call sites read the registry (models unchanged)

**Files (modify) and their role:**

| File:line | Today | Becomes |
|---|---|---|
| `src/app/api/analyze/[id]/chat/route.ts:211` | `QWEN_REASONING_MODEL` | `roleModel("chat.analyze")` |
| `src/lib/tools/runners/chat-runner.ts:378` | `QWEN_REASONING_MODEL` | `roleModel("chat.fallback")` |
| `src/lib/tools/skill-dispatch.ts:497` | `client.QWEN_REASONING_MODEL` | `roleModel("chat.fallback")` |
| `src/lib/grounding/corpus-tool.ts:495` | `client.QWEN_REASONING_MODEL` | `roleModel("chat.fallback")` |
| `src/lib/tools/runners/hooks-runner.ts:497`, `ideas-runner.ts:423`, `script-runner.ts:417` | `QWEN_REASONING_MODEL` | `roleModel("write.fallback")` |
| `src/lib/engine/remix/adapt.ts:500` | `QWEN_REASONING_MODEL` | `roleModel("write.fallback")` |
| `src/lib/engine/remix/revise.ts:176` | `QWEN_REASONING_MODEL` | `roleModel("remix.revise")` |
| `src/lib/grounding/adapt.ts:402` | `QWEN_REASONING_MODEL` | `roleModel("grounding.adapt")` |
| `src/lib/grounding/extract.ts:193` | `QWEN_REASONING_MODEL` | `roleModel("grounding.extract")` |
| `src/lib/grounding/orchestrator.ts:381` | `QWEN_REASONING_MODEL` | `roleModel("grounding.orchestrator")` |
| `src/lib/tools/runners/checkable-judge.ts:106` | `QWEN_REASONING_MODEL` | `roleModel("judge.checkable")` |
| `src/lib/content-pillars/cluster.ts:73` | `QWEN_REASONING_MODEL` | `roleModel("pillars")` |
| `src/lib/edit/agent/model.ts:46,57`, `src/lib/edit/agent/loop.ts:626`, `src/app/api/edit/agent-calls.ts:162` | `QWEN_REASONING_MODEL` | `roleModel("edit.agent")` |
| `src/lib/decode/live-decode.ts:113` | `QWEN_REASONING_MODEL` | `roleModel("decode.live")` |
| `src/lib/ai/deepseek.ts` `MODEL`, `src/lib/ai/gemini.ts` `MODEL` | `QWEN_REASONING_MODEL` | `roleModel("intelligence")` (the files are renamed in Task 9; edit them in place here) |

**Interfaces:**
- Consumes: `roleModel` from `@/lib/engine/qwen/roles`.
- Produces: no file in this list imports `QWEN_REASONING_MODEL` any more.

- [ ] **Step 1: Apply the swaps from the table**

At each row: add `import { roleModel } from "@/lib/engine/qwen/roles";` (relative path inside `src/lib/engine`: `"../qwen/roles"` / `"./qwen/roles"` as the file's other qwen imports do), replace the constant with the call, and drop `QWEN_REASONING_MODEL` from that file's `client` import if nothing else in the file uses it. A module-level `const MODEL = QWEN_REASONING_MODEL` becomes a function `const model = () => roleModel("<role>")` used at the request, so an env override is read per call. In `ai/deepseek.ts` and `ai/gemini.ts`, also leave every other line alone; Task 9 renames them.

- [ ] **Step 2: Prove no Group A file still names the constant**

```bash
grep -n "QWEN_REASONING_MODEL" "src/app/api/analyze/[id]/chat/route.ts" src/lib/tools/runners/chat-runner.ts src/lib/tools/skill-dispatch.ts src/lib/grounding/corpus-tool.ts src/lib/tools/runners/hooks-runner.ts src/lib/tools/runners/ideas-runner.ts src/lib/tools/runners/script-runner.ts src/lib/engine/remix/adapt.ts src/lib/engine/remix/revise.ts src/lib/grounding/adapt.ts src/lib/grounding/extract.ts src/lib/grounding/orchestrator.ts src/lib/tools/runners/checkable-judge.ts src/lib/content-pillars/cluster.ts src/lib/edit/agent/model.ts src/lib/edit/agent/loop.ts src/app/api/edit/agent-calls.ts src/lib/decode/live-decode.ts src/lib/ai/deepseek.ts src/lib/ai/gemini.ts | grep -v "^\S*:\s*\(//\|\*\)"
```

Expected: no output (comments are allowed to mention the old name; code is not).

- [ ] **Step 3: Type-check and run the areas' tests**

Run: `pnpm exec tsc --noEmit -p tsconfig.json` → 0 errors.
Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/app/api/analyze src/lib/tools src/lib/grounding src/lib/content-pillars src/lib/edit src/app/api/edit src/lib/decode src/lib/ai src/lib/engine/remix`
Expected: PASS. Same rule as Task 4 Step 4 for a test asserting a mocked fake model id.

- [ ] **Step 4: Commit**

```bash
git add -A src
git commit -m "refactor(engine): group A calls name their model through the registry (models unchanged)"
```

---

### Task 6: Group B call sites read the registry, requests byte-identical

**Files (modify) and their role:**

| File:line | Today | Becomes |
|---|---|---|
| `src/lib/engine/deepseek.ts:27` (`DEEPSEEK_MODEL = QWEN_APOLLO_MODEL`) and its uses (556 …) | `QWEN_APOLLO_MODEL` | `roleModel("apollo")` read where the request is built; log/label uses read the same call |
| `src/lib/engine/aggregator.ts:25,29` (labels `GEMINI_MODEL`, `DEEPSEEK_MODEL`) | `QWEN_OMNI_MODEL`, `QWEN_APOLLO_MODEL` | `roleModel("omni.video")`, `roleModel("apollo")` at line 1290–1291 (the persisted keys `gemini_model`, `deepseek_model` keep their names) |
| `src/lib/engine/wave3/fold.ts:70` `FOLD_MODEL` (uses 404, 580) | env `FOLD_MODEL` ?? reasoning | `roleModel("fold")` |
| `src/lib/engine/flash/run-flash-text-mode.ts:52` `FLASH_MODEL` (133, 249), `run-predict-panel.ts:51` (259) | env `FLASH_MODEL` ?? reasoning | `roleModel("text.read")` |
| `src/lib/audience/characterize-content.ts:20` `CHAR_MODEL` (61) | env `FLASH_MODEL` ?? reasoning | `roleModel("characterize")` |
| `src/lib/engine/lanes/synthesize-lanes.ts:140` | reasoning | `roleModel("lanes")` |
| `src/lib/tools/runners/simulate-runner.ts:215` | reasoning | `roleModel("simulate")` |
| `src/lib/engine/pipeline.ts:727` | reasoning | `roleModel("pipeline.read")` |
| `src/lib/engine/stimulus/tier.ts:33-36` `SIM1_MODEL_BY_TIER` | reasoning for both tiers | a function `sim1ModelForTier(tier)` returning `roleModel("sim1.read")` for both; its importers call it |
| `src/lib/engine/stimulus/vision.ts:126` | reasoning | `roleModel("stimulus.vision")` |
| `src/lib/audience/enrich-signature.ts:586,611` | `QWEN_WATCH_MODEL` | `roleModel("audience.watch")` |
| `src/lib/audience/enrich-signature.ts:698` (+ log lines 718–726) | `QWEN_CALIBRATE_MODEL` | `roleModel("calibrate.synth")` |
| `src/lib/audience/profile-bake.ts:270` | reasoning | `roleModel("profile.bake.text")` |
| `src/lib/audience/profile-bake.ts:451`, `src/lib/engine/qwen/omni-analysis.ts:339` | `QWEN_OMNI_MODEL` | `roleModel("omni.video")` |
| `src/lib/engine/qwen/split/run.ts:176,208` / `191` | reasoning / omni | `roleModel("split.video")` / `roleModel("split.audio")` |
| `src/lib/engine/qwen/transcribe.ts:46,64,70` | `QWEN_ASR_MODEL` | `roleModel("asr")`; also its logger name `"qwen-asr"` (line 17) becomes `"engine.qwen.transcribe"` (a model-shaped label trips the guard) |

**Interfaces:**
- Consumes: `roleModel`.
- Produces: `sim1ModelForTier(tier: Sim1Tier): string` in `engine/stimulus/tier.ts` (replaces the `SIM1_MODEL_BY_TIER` map; update its importers, found with `grep -rn SIM1_MODEL_BY_TIER src`).

- [ ] **Step 1: Write the byte-identity test before changing anything**

Each Group B call must send exactly what it sent before. The registry test (Task 3) already pins the model; this test pins that no OTHER field moved, for the two entry points whose request params are exported or easy to build. Find whether `run-flash-text-mode.ts` and `fold.ts` export their params builders:

```bash
grep -n "^export function build.*Params\|^export function .*[Pp]arams" src/lib/engine/flash/run-flash-text-mode.ts src/lib/engine/wave3/fold.ts src/lib/engine/flash/run-predict-panel.ts
```

For each exported builder found, add a snapshot test in that folder's `__tests__` (create `group-b-requests.test.ts`), e.g. for a builder `buildFoldParams(input)`:

```ts
import { describe, expect, it } from "vitest";
import { buildFoldParams } from "../fold";
import { FOLD_FIXTURE_INPUT } from "./fixtures"; // reuse the fixture the folder's existing tests use

describe("group B requests stay byte-identical through the registry move", () => {
  it("fold", () => {
    expect(JSON.stringify(buildFoldParams(FOLD_FIXTURE_INPUT))).toMatchSnapshot();
  });
});
```

Run it once BEFORE the swap so the snapshot records today's request: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run <that test file>` → PASS and a `.snap` file written. If a file has no exported builder, skip the snapshot for it: the registry test plus Step 4's grep are its proof (do not export internals only to test them).

- [ ] **Step 2: Apply the swaps from the table**

Same pattern as Task 5. Module-level constants (`FOLD_MODEL`, `FLASH_MODEL`, `CHAR_MODEL`, `DEEPSEEK_MODEL`, `GEMINI_MODEL`) become call-time reads: `const foldModel = () => roleModel("fold");` and each use calls it. Do not touch `enable_thinking`, `thinking_budget`, `temperature`, `seed`, `max_tokens`, prompts or schemas.

- [ ] **Step 3: Re-run the snapshots**

Run the Step 1 test files again. Expected: PASS against the snapshot written before the swap (identical requests). A diff is a bug in the swap: fix the code, never update the snapshot.

- [ ] **Step 4: Prove no Group B file still names an old constant**

```bash
grep -rnE "QWEN_(REASONING|APOLLO|CALIBRATE|WATCH|OMNI|ASR)_MODEL|\bFOLD_MODEL\b|\bFLASH_MODEL\b|\bCHAR_MODEL\b" src --include='*.ts' --include='*.tsx' | grep -v __tests__ | grep -vE ":\s*(//|\*)"
```

Expected: only `src/lib/engine/qwen/client.ts` (removed in Task 7).

- [ ] **Step 5: Type-check and run the areas' tests**

Run: `pnpm exec tsc --noEmit -p tsconfig.json` → 0 errors.
Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine src/lib/audience src/lib/tools/runners`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "refactor(engine): scoring calls name their model through the registry, requests byte-identical"
```

---

### Task 7: Retire the old constants, warn on old env vars, and guard the allowlist

**Files:**
- Modify: `src/lib/engine/qwen/client.ts` (remove the model constants and their comment blocks' code; keep `getQwenClient`, `QWEN_SEED`, `DASHSCOPE_ENDPOINT`; add the legacy-env warning)
- Create: `src/lib/engine/qwen/__tests__/model-allowlist.test.ts`
- Modify: tests that `vi.mock("@/lib/engine/qwen/client", …)` with the removed constants (remove those keys from the mock objects)

**Interfaces:**
- Consumes: `ALLOWED_MODELS`, `legacyModelEnvSet` from `roles.ts`.
- Produces: `client.ts` exports exactly `getQwenClient`, `QWEN_SEED`, `DASHSCOPE_ENDPOINT` (plus any non-model export it already had).

- [ ] **Step 1: Write the guard test**

```ts
// src/lib/engine/qwen/__tests__/model-allowlist.test.ts
/**
 * The guard (engine program Part 1): a model id may be written in exactly two files, the registry
 * (roles.ts) and the price table (cost.ts, which also prices rows written by retired models). Anywhere
 * else in src/ a model id string is a call bypassing the registry. Comments are free: only string
 * literals count, found through the TypeScript AST so prose never trips it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { ALLOWED_MODELS, ROLES } from "../roles";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../../../../"); // src/
const ALLOWED_FILES = new Set(["lib/engine/qwen/roles.ts", "lib/engine/qwen/cost.ts"]);
/** A string literal that IS a model id (labels like "gemini" or "deepseek_reasoning" are not). */
const MODEL_ID = /^(qwen\d[\w.-]*|qwen-[\w.-]+|qwq-[\w.-]+|gemini-\d[\w.-]*|gemini-embedding[\w.-]*|deepseek-[\w.-]+|text-embedding-[\w.-]+|gpt-[\w.-]+|claude-[\w.-]+)$/i;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules" || e.name === "test") continue;
      out.push(...sourceFiles(p));
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

function modelIdsIn(file: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (n: ts.Node): void => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && MODEL_ID.test(n.text)) found.push(n.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

describe("model allowlist guard", () => {
  it("names models only in roles.ts and cost.ts", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const rel = relative(SRC, file);
      if (ALLOWED_FILES.has(rel)) continue;
      for (const id of modelIdsIn(file)) offenders.push(`${rel}: "${id}"`);
    }
    expect(offenders).toEqual([]);
  });

  it("registers only allowed models", () => {
    for (const spec of Object.values(ROLES)) expect(ALLOWED_MODELS.has(spec.model)).toBe(true);
  });
});
```

- [ ] **Step 2: Run it to see what still offends**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/model-allowlist.test.ts`
Expected: FAIL listing at least `lib/engine/qwen/client.ts` (its constants), `lib/engine/qwen/creative.ts` if anything remains, `lib/ai/intelligence-service.ts` (`"deepseek-chat"`, `"gemini-2.5-flash-lite"`), `lib/engine/corpus/embedder.ts`, `lib/engine/retrieval/embedder.ts`, `lib/engine/gemini/cost.ts`. Dry run on 2026-12-10 found exactly these plus `client.ts`, `creative.ts`, `models.ts`, `transcribe.ts` (`"qwen-asr"`) and `grounding/embedder.ts`, which Tasks 4–6 already fixed. The intelligence service and the three dead files are Task 9's; this task fixes `client.ts`. (`src/test/` is not scanned: fixtures may name models.)

- [ ] **Step 3: Strip the model constants from `client.ts`**

Delete every `export const QWEN_*_MODEL` line and the comment block that documents only that constant's model history (the history lives in git; `roles.ts` is the record now). Keep `QWEN_SEED` and its docstring, `DASHSCOPE_ENDPOINT`, `getQwenClient`. Inside `getQwenClient`, after the client is built, warn once about retired env vars:

```ts
import { legacyModelEnvSet } from "./roles";
import { createLogger } from "@/lib/logger";

const log = createLogger({ module: "engine.qwen.client" });

export function getQwenClient(): OpenAI {
  if (!client) {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) throw new Error("Missing DASHSCOPE_API_KEY environment variable");
    const retired = legacyModelEnvSet();
    if (retired.length > 0) {
      log.warn("retired model env vars are set and ignored; use QWEN_ROLE_<ROLE> (roles.ts)", { retired });
    }
    client = new OpenAI({
      apiKey,
      baseURL: DASHSCOPE_ENDPOINT,
      maxRetries: 0,
      fetch: meteredFetch({ onUsage: recordQwenUsage }),
    });
  }
  return client;
}
```

(Task 8 changes the `fetch` line.)

- [ ] **Step 4: Fix the mocks**

```bash
grep -rlnE "QWEN_(REASONING|APOLLO|CALIBRATE|WATCH|OMNI|ASR|UNBOUND_CHAT|UTILITY|CREATIVE)_MODEL" src
```

Every remaining hit is a test mock or assertion: remove the key from the mock object; where an assertion compared against the mocked value, compare against `roleModel("<role>")` from Tasks 4–6's tables.

- [ ] **Step 5: Type-check, run the guard and the qwen tests**

Run: `pnpm exec tsc --noEmit -p tsconfig.json` → 0 errors.
Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen`
Expected: roles + allowlist tests: the allowlist may still list ONLY the Task 9 files named in Step 2. Every other offender is fixed now.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "refactor(engine): retire the per-call model constants; guard test keeps model ids in the registry"
```

---

### Task 8: One retry on 429 / 5xx, under the meter

**Files:**
- Create: `src/lib/engine/qwen/retrying-fetch.ts`
- Test: `src/lib/engine/qwen/__tests__/retrying-fetch.test.ts`
- Modify: `src/lib/engine/qwen/client.ts` (compose it)

**Interfaces:**
- Produces: `retryingFetch(opts?: { base?: typeof fetch; delayMs?: number; sleep?: (ms: number) => Promise<void> }): typeof fetch` — retries ONCE when the response status is 429 or >= 500, after `delayMs` (default 800) plus up to 400 ms jitter; never retries when the request's `signal` is already aborted; never retries a thrown network error whose request had a body stream (bodies here are strings, so this only matters for safety); returns the second response whatever it is.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/engine/qwen/__tests__/retrying-fetch.test.ts
import { describe, expect, it, vi } from "vitest";
import { retryingFetch } from "../retrying-fetch";

const ok = () => new Response("{}", { status: 200 });
const status = (s: number) => new Response("{}", { status: s });
const noSleep = async () => {};

describe("retryingFetch", () => {
  it("passes a success straight through with one call", async () => {
    const base = vi.fn(async () => ok());
    const res = await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it.each([429, 500, 502, 503])("retries once after a %i", async (s) => {
    const base = vi.fn().mockResolvedValueOnce(status(s)).mockResolvedValueOnce(ok());
    const res = await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(res.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it("returns the second failure without a third try", async () => {
    const base = vi.fn().mockResolvedValue(status(503));
    const res = await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(res.status).toBe(503);
    expect(base).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 404])("does not retry a %i", async (s) => {
    const base = vi.fn().mockResolvedValue(status(s));
    await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("does not retry when the caller has aborted", async () => {
    const ac = new AbortController();
    const base = vi.fn(async () => {
      ac.abort();
      return status(503);
    });
    await retryingFetch({ base, sleep: noSleep })("https://x/chat/completions", { method: "POST", body: "{}", signal: ac.signal });
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("waits between the two tries", async () => {
    const sleep = vi.fn(async () => {});
    const base = vi.fn().mockResolvedValueOnce(status(429)).mockResolvedValueOnce(ok());
    await retryingFetch({ base, sleep, delayMs: 800 })("https://x/chat/completions", { method: "POST", body: "{}" });
    expect(sleep).toHaveBeenCalledTimes(1);
    const waited = sleep.mock.calls[0]![0] as number;
    expect(waited).toBeGreaterThanOrEqual(800);
    expect(waited).toBeLessThan(1200);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/retrying-fetch.test.ts`
Expected: FAIL — cannot resolve `../retrying-fetch`.

- [ ] **Step 3: Implement**

```ts
// src/lib/engine/qwen/retrying-fetch.ts
/**
 * One retry for a DashScope call the provider turned away (429 rate limit, 5xx), placed UNDER the
 * metering fetch so a refused first try is never billed or metered (the provider does not bill it) and
 * the retried call is metered once. Owner 2026-12-10 (spec Part 1 §3.2): one retry policy in the client;
 * the OpenAI SDK's own retries stay off (maxRetries: 0) so this is the only one.
 *
 * Retries once, never twice: a second refusal is returned to the caller, whose own error path
 * (honest error, uncharged run) takes over. Never retries a 4xx other than 429 (the request is wrong,
 * a retry cannot fix it) or a call the caller has aborted.
 */
const RETRY_STATUS = (s: number): boolean => s === 429 || s >= 500;
const JITTER_MS = 400;

export interface RetryingFetchOptions {
  base?: typeof fetch;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function retryingFetch({ base = fetch, delayMs = 800, sleep = defaultSleep }: RetryingFetchOptions = {}): typeof fetch {
  return async (input, init) => {
    const first = await base(input, init);
    if (!RETRY_STATUS(first.status) || init?.signal?.aborted) return first;
    void first.body?.cancel().catch(() => {});
    await sleep(delayMs + Math.floor(Math.random() * JITTER_MS));
    if (init?.signal?.aborted) return first;
    return base(input, init);
  };
}
```

- [ ] **Step 4: Compose it in `client.ts`**

```ts
import { retryingFetch } from "./retrying-fetch";
// …
      fetch: meteredFetch({ base: retryingFetch(), onUsage: recordQwenUsage }),
```

Update the `maxRetries: 0` comment: "the SDK never retries; `retryingFetch` retries a 429/5xx once (retrying-fetch.ts); each stage's own loop handles parse failures."

- [ ] **Step 5: Run the qwen tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen`
Expected: PASS (retrying-fetch, metered-fetch, roles; the allowlist still lists only Task 9's files).

- [ ] **Step 6: Commit**

```bash
git add src/lib/engine/qwen/retrying-fetch.ts src/lib/engine/qwen/__tests__/retrying-fetch.test.ts src/lib/engine/qwen/client.ts
git commit -m "feat(engine): a call DashScope turns away (429/5xx) is tried once more, unbilled"
```

---

### Task 9: Delete the dead Gemini/DeepSeek code; Qwen code gets honest names

**Files:**
- Delete: `src/lib/engine/gemini/cost.ts` (no importer), `src/lib/engine/corpus/embedder.ts`, `src/lib/engine/retrieval/embedder.ts` (stubs: `embedQuery`/`embedBatch` always throw), their tests (`grep -rl "corpus/embedder\|retrieval/embedder\|gemini/cost" src`)
- Rename (git mv): `src/lib/engine/deepseek.ts` → `src/lib/engine/apollo-judge.ts`; `src/lib/ai/deepseek.ts` → `src/lib/ai/strategy-analysis.ts`; `src/lib/ai/gemini.ts` → `src/lib/ai/viral-explainer.ts`; `src/lib/engine/gemini/schemas.ts` → `src/lib/engine/video-analysis-schemas.ts` (and delete the then-empty `src/lib/engine/gemini/`)
- Modify: `src/app/api/webhooks/apify/route.ts` (drop the embed step), `src/lib/engine/corpus/orchestrator.ts` (drop the embed step), `src/app/api/cron/calculate-trends/route.ts` (drop `getGeminiClient` stub, `processSoundEmbedding` and the `if (gemini)` branch), `src/lib/ai/intelligence-service.ts` (imports + the four model labels), `src/lib/engine/pipeline.ts:27`, `src/lib/engine/types.ts:8`, `scripts/benchmark.ts:492-493`, `src/test/fixtures/completed-prediction.ts:62-63`, and every test importing a renamed path

**Interfaces:**
- Produces: `apollo-judge.ts` exports the same names `deepseek.ts` did (`reasonWithDeepSeek` and the rest) — function names that are persisted or logged as stage names stay; only file paths change, so importers change one line each.

- [ ] **Step 1: Confirm the stubs are dead in their callers**

```bash
sed -n 128,143p src/lib/engine/corpus/embedder.ts   # embedQuery / embedBatch: getClient() throws
grep -n "getGeminiClient\|function processSoundEmbedding" src/app/api/cron/calculate-trends/route.ts
```

Expected: both embed functions call a `getClient()` that always throws; `getGeminiClient` returns `null`. So the webhook and orchestrator embed steps already always land in their catch (null embeddings) and the cron's `if (gemini)` branch never runs: removing them changes no output.

- [ ] **Step 2: Remove the embed steps in the two callers**

In `src/app/api/webhooks/apify/route.ts`: delete the import on line 6 and the block that builds `texts` with `buildSubjectText` and calls `embedBatch` (lines ~184–230, the BENCH-05 block). Rows keep `embedding: null` exactly as they are written today when the embed throws; keep any `embedding: null` assignment the block's catch path made, so the insert shape is unchanged.

In `src/lib/engine/corpus/orchestrator.ts`: same, for the import on line 22 and the block at ~354–380.

Read each block before deleting it and keep whatever the catch path set (that is today's real behaviour).

- [ ] **Step 3: Remove the cron's dead branch**

In `src/app/api/cron/calculate-trends/route.ts`: delete `getGeminiClient`, `processSoundEmbedding` and its helpers used nowhere else, the `const gemini = getGeminiClient();` line and the whole `if (gemini) { … }` block. The upsert loop and the response shape stay.

- [ ] **Step 4: Delete and rename**

```bash
git rm src/lib/engine/gemini/cost.ts src/lib/engine/corpus/embedder.ts src/lib/engine/retrieval/embedder.ts
git mv src/lib/engine/deepseek.ts src/lib/engine/apollo-judge.ts
git mv src/lib/ai/deepseek.ts src/lib/ai/strategy-analysis.ts
git mv src/lib/ai/gemini.ts src/lib/ai/viral-explainer.ts
git mv src/lib/engine/gemini/schemas.ts src/lib/engine/video-analysis-schemas.ts
rmdir src/lib/engine/gemini 2>/dev/null || true
grep -rlnE "engine/(corpus|retrieval)/embedder|gemini/cost|gemini/schemas|\./deepseek\"|\./gemini\"|ai/deepseek|ai/gemini|engine/deepseek" src scripts
```

Fix every file the grep lists: imports point at the new paths (`./apollo-judge`, `./strategy-analysis`, `./viral-explainer`, `./video-analysis-schemas` / `../video-analysis-schemas`); tests of deleted stubs are deleted (`git rm`); `vi.mock` paths follow the renames. Update the renamed files' header comments to say what they are (e.g. apollo-judge.ts: "the Apollo judge, on Qwen via the registry's `apollo` role; the file was deepseek.ts until 2026-12-10").

- [ ] **Step 5: Honest labels in the intelligence service and fixture**

In `src/lib/ai/intelligence-service.ts`, the four literals `"deepseek-chat"` / `"gemini-2.5-flash-lite"` passed to `upsertCache` become `roleModel("intelligence")` (the model that actually ran); import `roleModel`.

In `src/test/fixtures/completed-prediction.ts:62-63` (not scanned by the guard; fixtures may name models) set the values production writes today: `gemini_model: "qwen3.5-omni-flash"`, `deepseek_model: "qwen3.7-flash"`. Run the tests that use the fixture (`grep -rl completed-prediction src`) and update any assertion that compared against the old strings.

In `scripts/benchmark.ts` remove `"GEMINI_API_KEY"` and `"DEEPSEEK_API_KEY"` from its required-env list.

- [ ] **Step 6: Type-check, guard, the areas' tests**

Run: `pnpm exec tsc --noEmit -p tsconfig.json` → 0 errors.
Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine src/lib/ai src/app/api/webhooks src/app/api/cron src/app/api/intelligence`
Expected: PASS, and `model-allowlist.test.ts` now passes with NO offenders.

- [ ] **Step 7: Commit**

```bash
git add -A src scripts
git commit -m "chore(engine): delete the dead Gemini/DeepSeek code; the Qwen files that kept those names are renamed"
```

---

### Task 10: Whole-branch proof and PR

**Files:** none new.

- [ ] **Step 1: Type-check, lint, full suite, build**

```bash
pnpm exec tsc --noEmit -p tsconfig.json
pnpm lint
NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run --testTimeout 30000
pnpm build
```

Expected: tsc 0 errors; lint 0 errors; suite 0 failures (a timeout under load: re-run that file alone before calling it red); build succeeds. If `next build` fails on `next/font`, it is the known cache trap (fonts are self-hosted since #676): delete `.next` and rebuild.

- [ ] **Step 2: Live smoke, real calls (cents)**

Write `.scratch/engine-program/smoke-1a.ts` (scratch, not committed):

```ts
import { getQwenClient } from "@/lib/engine/qwen/client";
import { roleModel } from "@/lib/engine/qwen/roles";
import { usageToUsd } from "@/lib/engine/qwen/cost";

const ai = getQwenClient();
for (const role of ["chat", "utility", "chat.anonymous", "fold"] as const) {
  const t0 = Date.now();
  const res = await ai.chat.completions.create({
    model: roleModel(role),
    messages: [{ role: "user", content: "Reply with the single word: ok" }],
    enable_thinking: false,
    max_tokens: 5,
  } as never);
  const r = res as unknown as { model: string; usage: Parameters<typeof usageToUsd>[1]; choices: Array<{ message: { content: string } }> };
  console.log(role, roleModel(role), r.choices[0]?.message.content, `${Date.now() - t0} ms`, usageToUsd(roleModel(role), r.usage));
}
```

Run: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json .scratch/engine-program/smoke-1a.ts`
Expected: four lines, each `ok`, the model the registry names, a cost object with `cachedInputTokens` present.

- [ ] **Step 3: Check the ledger column receives values**

The smoke run writes ledger rows only when a usage scope and the service key exist; if `usage_cost_writer_disabled` was logged, that is local dev without the key and expected. Then check prod's next real rows after deploy instead (Step 5).

- [ ] **Step 4: Open the PR**

```bash
git fetch origin && git rev-list --count HEAD..origin/main   # main moves: merge it in if > 0, re-run Step 1
gh pr create --base main --head claude/engine-program --title "Engine Part 1a-i: model registry, cache metering, one retry, dead Gemini/DeepSeek code removed" --body "$(cat <<'EOF'
Part 1a-i of the engine program (spec docs/superpowers/specs/2026-12-10-three-models-design.md).

- Every model is named in one registry (src/lib/engine/qwen/roles.ts) by role; every call site reads it. Models are unchanged in this PR (pinned by roles.test.ts; scoring requests snapshot-tested byte-identical).
- Guard test: a model id anywhere else in src/ fails the suite.
- The ledger records cached input tokens (new nullable column usage_costs.cached_input_tokens, already applied) and prices them at the published cache-hit rate.
- A 429/5xx from DashScope is retried once, under the meter.
- Dead Gemini/DeepSeek code deleted; Qwen files that kept those names renamed (apollo-judge.ts, strategy-analysis.ts, viral-explainer.ts, video-analysis-schemas.ts). Persisted field names unchanged.
- docs/engine/QWEN-CAPABILITIES.md: what DashScope International honours (strict schemas, cache options, default thinking, image input) and the cache prices.

Checks: tsc 0, lint 0, full suite, next build, live smoke on four roles.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01ETskKCFR5LWE2cC1aSgvFk
EOF
)"
```

- [ ] **Step 5: Merge only on the owner's word**

Merging deploys to production. After the owner says merge: `gh pr merge <n> --merge`, wait for the deploy, then check prod rows:

```sql
select model, count(*), sum(coalesce(cached_input_tokens,0)) cached, round(sum(usd)::numeric,4) usd
from usage_costs where created_at > now() - interval '1 hour' and env = 'production' group by 1;
```

Expected: rows keep arriving with the same models as before the merge; `cached` is a number (0 or more), never an error.
