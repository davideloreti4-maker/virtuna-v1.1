# Qwen unlock, step 1: the writing tools on qwen4-max — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hooks, script, ideas and remix (adapt, revise) write with `qwen4-max`, thinking on and capped at 1,500 tokens, through one seam that switches each tool back alone.

**Architecture:** A pure function `creative(tool, params)` in a new module rewrites a call's params when its tool is on (`QWEN_CREATIVE_TOOLS`, unset = all). The six writing call sites wrap their params in it; nothing else changes (no streaming: DashScope answers capped thinking without it, measured 2026-11-30). Kept out of `client.ts` because dozens of tests mock that module.

**Tech Stack:** TypeScript, the `openai` SDK against DashScope's compatible endpoint, Vitest.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-11-30-qwen-unlock-design.md`, decisions U1 and U5.
- Model `qwen4-max` (env `QWEN_CREATIVE_MODEL` overrides); `enable_thinking: true`; `thinking_budget: 1500`; `max_tokens: 32000`; `temperature` and `seed` dropped.
- Off-switch: `QWEN_CREATIVE_TOOLS` comma list of `hooks,script,ideas,remix`; unset = all on; empty = all off.
- Not touched: scoring, simulation, audience, hearing (omni), embeddings, query distilling, judge calls, the chat loop (step 2).
- vitest here needs `NODE_OPTIONS=--no-experimental-webstorage`. Commits auto-push to a public repo: no ids, keys or links to private things in code or messages.

---

### Task 1: The seam

**Files:**
- Create: `src/lib/engine/qwen/creative.ts`
- Test: `src/lib/engine/qwen/__tests__/creative.test.ts`

**Interfaces:**
- Produces: `creative(tool: CreativeTool, params: QwenParams): QwenParams`, `creativeOn(tool): boolean`, `type CreativeTool = "hooks" | "script" | "ideas" | "remix"`, `QWEN_CREATIVE_MODEL`, `CREATIVE_THINKING_BUDGET` (1500), `CREATIVE_MAX_TOKENS` (32000), `type QwenParams` (OpenAI non-streaming params + `enable_thinking?`, `thinking_budget?`).

- [ ] **Step 1: Write the failing test**

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { CREATIVE_MAX_TOKENS, CREATIVE_THINKING_BUDGET, QWEN_CREATIVE_MODEL, creative, creativeOn, type QwenParams } from "../creative";

const flash: QwenParams = {
  model: "qwen3.7-flash",
  messages: [{ role: "system", content: "s" }, { role: "user", content: "u" }],
  response_format: { type: "json_object" },
  temperature: 0,
  seed: 7,
  max_tokens: 1500,
  enable_thinking: false,
};

afterEach(() => vi.unstubAllEnvs());

describe("creative", () => {
  it("moves a tool that is on to the big model: thinking on and capped, a long ceiling, no greedy sampling", () => {
    expect(creative("hooks", flash)).toEqual({
      model: QWEN_CREATIVE_MODEL,
      messages: flash.messages,
      response_format: { type: "json_object" },
      enable_thinking: true,
      thinking_budget: CREATIVE_THINKING_BUDGET,
      max_tokens: CREATIVE_MAX_TOKENS,
    });
    expect([QWEN_CREATIVE_MODEL, CREATIVE_THINKING_BUDGET, CREATIVE_MAX_TOKENS]).toEqual(["qwen4-max", 1500, 32000]);
  });

  it("leaves the input as it was", () => {
    const copy = structuredClone(flash);
    creative("script", flash);
    expect(flash).toEqual(copy);
  });

  it("gives a tool that is off its params back untouched", () => {
    vi.stubEnv("QWEN_CREATIVE_TOOLS", "script, ideas");
    expect(creative("hooks", flash)).toBe(flash);
    expect(creative("remix", flash)).toBe(flash);
    expect(creativeOn("script")).toBe(true);
    expect(creativeOn("ideas")).toBe(true);
  });

  it("turns every tool off with an empty list", () => {
    vi.stubEnv("QWEN_CREATIVE_TOOLS", "");
    expect((["hooks", "script", "ideas", "remix"] as const).map(creativeOn)).toEqual([false, false, false, false]);
  });

  it("has every tool on when the list is not set", () => {
    expect(process.env.QWEN_CREATIVE_TOOLS).toBeUndefined();
    expect((["hooks", "script", "ideas", "remix"] as const).map(creativeOn)).toEqual([true, true, true, true]);
  });
});
```

- [ ] **Step 2: Run it, expect FAIL** (`Cannot find module '../creative'`)

Run: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/engine/qwen/__tests__/creative.test.ts`

- [ ] **Step 3: Write `creative.ts`**

```ts
/**
 * creative.ts — the one seam that moves Maven's writing calls to the big model (spec
 * `docs/superpowers/specs/2026-11-30-qwen-unlock-design.md`, U1 + U5).
 *
 * A writing call's params go through `creative(tool, params)`. For a tool that is on, the model becomes
 * `QWEN_CREATIVE_MODEL` with thinking on and capped at `CREATIVE_THINKING_BUDGET` tokens, the answer
 * ceiling becomes `CREATIVE_MAX_TOKENS`, and `temperature` and `seed` are dropped: they are the scoring
 * calls' determinism levers (`client.ts`), and the writing calls were measured without them. For a tool
 * that is off, the params come back untouched, so each tool can go back to `qwen3.7-flash` alone.
 *
 * `QWEN_CREATIVE_TOOLS` lists the tools that are on, comma-separated: unset = every tool, empty = none.
 * Read on every call.
 *
 * Measured 2026-11-30 on the real hooks and script pipelines (3 asks each): thinking capped at 1,500 kept
 * the quality of unlimited thinking at 54 to 79 s a run (unlimited: 80 to 135 s; thinking off broke every
 * script; today's flash: 22 to 28 s, generic). DashScope answers capped thinking without streaming, with
 * `json_object`.
 *
 * Kept apart from `client.ts` on purpose: dozens of tests mock that module whole.
 */
import type OpenAI from "openai";

export const CREATIVE_TOOLS = ["hooks", "script", "ideas", "remix"] as const;
export type CreativeTool = (typeof CREATIVE_TOOLS)[number];

export const QWEN_CREATIVE_MODEL = process.env.QWEN_CREATIVE_MODEL ?? "qwen4-max";
export const CREATIVE_THINKING_BUDGET = 1500;
export const CREATIVE_MAX_TOKENS = 32_000;

/** OpenAI's params plus DashScope's own thinking fields. */
export type QwenParams = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming & {
  enable_thinking?: boolean;
  thinking_budget?: number;
};

export function creativeOn(tool: CreativeTool): boolean {
  const on = process.env.QWEN_CREATIVE_TOOLS;
  if (on === undefined) return true;
  return on.split(",").map((t) => t.trim()).includes(tool);
}

export function creative(tool: CreativeTool, params: QwenParams): QwenParams {
  if (!creativeOn(tool)) return params;
  const { temperature: _temperature, seed: _seed, ...rest } = params;
  return {
    ...rest,
    model: QWEN_CREATIVE_MODEL,
    enable_thinking: true,
    thinking_budget: CREATIVE_THINKING_BUDGET,
    max_tokens: CREATIVE_MAX_TOKENS,
  };
}
```

- [ ] **Step 4: Run it, expect PASS** (same command)

- [ ] **Step 5: Commit** `feat(qwen): one seam for the writing calls (creative.ts)`

### Task 2: The six call sites

**Files:**
- Modify: `src/lib/tools/runners/hooks-runner.ts` (generate call, ~456), `script-runner.ts` (~400), `ideas-runner.ts` (~397)
- Modify: `src/lib/grounding/adapt.ts` (`defaultComplete` ~392; `adaptCorpusBlock` passes `skill`)
- Modify: `src/lib/engine/remix/adapt.ts` (~491; `TIMEOUT_MS` 90 s → 180 s), `src/lib/engine/remix/revise.ts` (~172; `TIMEOUT_MS` 60 s → 120 s)
- Modify: `src/app/api/tools/{hooks,script,ideas,refine,chat}/route.ts`: `export const maxDuration = 300;` (the remix routes already have it)
- Test: `src/lib/engine/remix/__tests__/revise.test.ts:133-136` (pins the old call shape)

**Interfaces:**
- Consumes: `creative`, `QwenParams` from `@/lib/engine/qwen/creative`.

- [ ] **Step 1: Wrap each call's params.** Pattern, shown for hooks (script, ideas the same with `"script"` / `"ideas"`):

```ts
    const res = await ai.chat.completions.create(
      creative("hooks", {
        model: QWEN_REASONING_MODEL,
        messages: [
          { role: "system", content: KC_HOOKS_SYSTEM_PROMPT + outputContract },
          { role: "user", content: userMessage },
        ],
        response_format: { type: "json_object" },
        temperature: 0,
        seed: QWEN_SEED,
        enable_thinking: false, // flash path when hooks is off (creative.ts)
        max_tokens: 1500,       // safety rail: measured 587/791 output, ×~2 headroom
      }),
      { signal: controller.signal },
    );
```

`grounding/adapt.ts`: `defaultComplete(system, user, skill: GroundingSkill)` wraps with `creative(skill, …)` (`GroundingSkill` is `"hooks" | "ideas" | "script"`, a subset of `CreativeTool`); the call becomes `complete(SYSTEM_PROMPTS[skill], buildUserContent(input), skill)` and `AdaptDeps.complete`'s type gains the optional third argument. `remix/adapt.ts` and `remix/revise.ts` wrap with `creative("remix", …)` and drop their `@ts-expect-error` above `enable_thinking` (the seam's type names it).

- [ ] **Step 2: Update `revise.test.ts`** — the call shape now depends on the switch:

```ts
    // Reuses the adapt.ts call shape (spec §6.4), moved to the big model by creative.ts.
    const call = mockCreate.mock.calls[0]![0] as Record<string, unknown>;
    expect(call.model).toBe('qwen4-max');
    expect(call.response_format).toEqual({ type: 'json_object' });
    expect(call.enable_thinking).toBe(true);
    expect(call.thinking_budget).toBe(1500);
    expect(call.temperature).toBeUndefined();
```

- [ ] **Step 3: Run the suites that cover these files, expect PASS**

Run: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/engine/qwen src/lib/tools/runners src/lib/engine/remix src/lib/grounding src/app/api/tools`
Any test that pinned `temperature: 0`, `seed` or `enable_thinking: false` on one of the six calls gets the same update as Step 2.

- [ ] **Step 4: `npx tsc --noEmit`, expect no errors.**

- [ ] **Step 5: Commit** `feat(qwen): hooks, script, ideas and remix write with qwen4-max`

### Task 3: Live check and PR

- [ ] **Step 1:** Run the real pipelines from this worktree with no patching: 1 ask each for hooks, script and ideas (`.scratch/qwen-unlock/live.ts`), and remix adapt on its frozen input (`scripts/probe-adapt-determinism.ts`, 1 run). Expect each to return its card(s), the model in the usage to be `qwen4-max`, a run under 90 s, and adapt under 180 s.
- [ ] **Step 2:** Push, open the PR with the measures and the off-switch in its body. Merge only on the owner's word (merging deploys).
