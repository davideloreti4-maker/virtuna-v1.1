# Part 1a-ii: Group A moves to qwen3.8-flash — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The twelve Group A roles (score nothing) run on `qwen3.8-flash` with `enable_thinking` sent on every request, the two competitor-intelligence clients use the shared client, and each moved role has a small live old-vs-new sample on record.

**Architecture:** A one-line-per-role registry change in `roles.ts` (`LEGACY.flash37` → `MODEL.flash`), so each role still rolls back alone with `QWEN_ROLE_<ROLE>=qwen3.7-flash` (`qwen3.7-flash` stays allowed while Group B uses it). A TypeScript-AST guard keeps every chat request naming `enable_thinking`. A sample script runs each role's real entry function on the old and new model through the real client and meter, with an in-memory ledger writer, and the report reads those numbers.

**Tech Stack:** Next.js 15 / TypeScript, `openai` ^6.22 SDK against DashScope International, Vitest 4, `typescript` compiler API (the existing guard's pattern), pnpm.

Spec: `docs/superpowers/specs/2026-12-10-three-models-design.md` §3.2, §3.3 Group A, §4, §5. Handoff: `docs/HANDOFF-2026-12-10-engine-program.md`. Not here: `stimulus.vision` (registry says Group B: it feeds a score, moves in 1b), the Apollo `AbortError` bug and the BAKE-WATCH / SENSOR thinking flags (1b), memory, routing.

## Decisions taken in this plan (owner: "continue with your recommendation on all")

1. **All twelve Group A roles move in one PR.** Spec §5 asks that any role can roll back alone: the per-role override does that (`QWEN_ROLE_<ROLE>=qwen3.7-flash`, no code change, next deploy).
2. **`json_object` stays; no strict `json_schema` in 1a-ii.** Strict schemas were probed on `qwen3.8-flash` only once, and NOT on `qwen3.7-flash`: a strict schema on a moved call could break that call's rollback. Every moved call already validates with zod. Strict schemas start with Part 2's router (a new call, no rollback to keep).
3. **`decode.live` moves with no live sample:** `decodeVideo` has no caller in `src/` (only `scripts/verify-apify-first.ts`). The report says so.
4. **Rollback-only roles get the same 3-ask sample.** `chat.fallback`, `write.fallback`, `remix.revise` and `grounding.adapt` run in prod only if a creative tool is switched off (`QWEN_CREATIVE_TOOLS`, unset in prod = all on) or `CHAT_AGENT_DISPATCH=false`. They are the rollback path, so they must work; a flash sample costs fractions of a cent. *(Corrected by the final review: `chat.fallback` also serves live persona and meet chat through `chat-runner.ts`; it got its own persona sample in fix wave 2.)*
5. **`chat.anonymous` ships only if the gate passes** (`scripts/live-chat-anon.mjs`: 6/6 refused, 0 leaked). If it fails, `chat.anonymous` goes back to `LEGACY.flash37` in `roles.ts` before the PR is opened, and the report says why.
6. **Spend cap for all live calls in this plan: $1.50.** Flash calls cost ~$0.0005–0.003 each; the anonymous comparison on `qwen4-max` is the biggest line (~$0.02–0.05 per turn).

## Global Constraints

- Only these model ids may run: `qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash`; exceptions `text-embedding-v3` and `qwen3-asr-flash`. `LEGACY` (`qwen3.7-flash`, `qwen3.5-omni-flash`) stays only for Group B roles after this plan; never add a model to `LEGACY`.
- Group B roles and every request they send are **byte-identical** after this plan (they feed numbers creators see; each moves only with an owner-approved sample in 1b).
- Every moved call keeps its own `temperature`, `seed`, `max_tokens`, `response_format` and `enable_thinking: false`, unless Task 5 measures an output at ≥ 80% of its `max_tokens` (then that cap is raised, nothing else).
- Persisted field names are NOT renamed (`gemini_model`, `deepseek_model`, …): stored rows and the UI read them.
- Tests: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run <paths>`. `slop-vs-strong.test.ts` makes a LIVE call when `DASHSCOPE_API_KEY` has any value. The full suite: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run --testTimeout 30000 --exclude '**/stimulus/__tests__/vision.test.ts'`, and vision alone with `DASHSCOPE_API_KEY=dummy`. Never `pkill -f vitest`. Run one whole suite at a time.
- Real model calls: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json <script>`; a script with top-level await must be `.mts`. Never open, print or copy `.env.local`.
- The repo is PUBLIC and every commit auto-pushes (`.githooks/post-commit`): no keys, user ids, emails, signed URLs or real creator handles in commits, docs, fixtures or committed scripts. Sample inputs are synthetic.
- Known pre-existing failures on main, not ours: `type-scale.test.ts` (#733 `place-top-bar.tsx` `text-[17px]`); lint has 37 errors.
- Commit format `type(scope): description`, ending with the session's attribution lines:
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01ETskKCFR5LWE2cC1aSgvFk
  ```

---

## File map

| File | Change | Responsibility |
|---|---|---|
| `src/lib/engine/qwen/__tests__/thinking-explicit.test.ts` | create | guard: every chat request names `enable_thinking` |
| `src/lib/ai/strategy-analysis.ts`, `src/lib/ai/viral-explainer.ts` | modify | use `getQwenClient()`; a bad-JSON reply is retried as the code already intended |
| `src/lib/ai/__tests__/intelligence-client.test.ts` | create | the two clients, exercised at the fetch boundary |
| `src/lib/billing/__tests__/metered-wiring.test.ts` | modify | one client constructor left |
| `src/lib/engine/qwen/roles.ts` | modify | twelve roles → `MODEL.flash`; header comment |
| `src/lib/engine/qwen/__tests__/roles.test.ts` | modify | new defaults pinned; no legacy model on a Group A role; rollback override proven |
| Group A call-site comments that say "today qwen3.7-flash" | modify | comments only |
| `docs/MODEL-POLICY.md` | modify | current state: Group A moved |
| `src/lib/content-pillars/cluster.ts` | modify | export the prompt builder and model call for the sample (no behaviour change) |
| `scripts/group-a-samples.mts` | create | live old-vs-new sample per role |
| `docs/engine/GROUP-A-MOVE-REPORT.md` | create | the report: per role model, time, cost, cache share, read; the anonymous gate |

---

### Task 1: Guard: every chat request names `enable_thinking`

**Files:**
- Create: `src/lib/engine/qwen/__tests__/thinking-explicit.test.ts`
- Modify (only if the guard finds a non-Group-B request without the flag): that call site, adding `enable_thinking: false`

**Interfaces:**
- Consumes: `ROLES` from `src/lib/engine/qwen/roles.ts` (only to read the role group of an offender while classifying; the test itself does not import it).
- Produces: `KNOWN_FLAGLESS` in the test file — the Group B request sites that send no flag today, keyed `"<path under src>#<function name>"`. Part 1b removes entries.

- [ ] **Step 1: Write the guard**

```ts
// src/lib/engine/qwen/__tests__/thinking-explicit.test.ts
/**
 * Guard (engine program Part 1a-ii, spec §3.2): every chat request sends `enable_thinking`. The
 * qwen3.5–3.8 series and qwen4-max THINK when the field is missing (measured 2026-12-06 and
 * 2026-12-10, docs/engine/QWEN-CAPABILITIES.md: a small JSON call 2–3x slower, max_tokens ignored).
 *
 * A request is an object literal with both a `model` and a `messages` property. The nearest NAMED
 * function around it (or the module) must name `enable_thinking`: as a property, a property access
 * (`params.enable_thinking = false`) or an element access (`params["enable_thinking"]`). Found
 * through the TypeScript AST, so comments and prose never count.
 *
 * KNOWN_FLAGLESS: request sites that send no flag today. All are Group B (they feed a number creators
 * see), so changing their request waits for their Part 1b sample. An entry whose site now names the
 * flag (or is gone) fails the second test: delete the entry.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "../../../../"); // src/

/** "<path under src>#<function>" → why it may send no flag. Group B only; each leaves in Part 1b. */
const KNOWN_FLAGLESS: Record<string, string> = {
  // Filled in Step 3 from the first run's offenders, one line each, e.g.:
  // "lib/engine/qwen/omni-analysis.ts#analyzeVideoWithOmni": "omni.video (Group B): flag set with its 1b sample",
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "__mocks__" || e.name === "node_modules" || relative(SRC, p) === "test") continue;
      out.push(...sourceFiles(p));
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

const propName = (p: ts.ObjectLiteralElementLike, sf: ts.SourceFile): string | undefined =>
  p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : p.name?.getText(sf);

function isRequestLiteral(n: ts.Node, sf: ts.SourceFile): n is ts.ObjectLiteralExpression {
  if (!ts.isObjectLiteralExpression(n)) return false;
  const names = new Set(n.properties.map((p) => propName(p, sf)));
  return names.has("model") && names.has("messages");
}

/** The nearest enclosing function that has a name (declaration, method, or a function/arrow bound to a name). */
function namedScope(n: ts.Node, sf: ts.SourceFile): { node: ts.Node; name: string } {
  for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
    if ((ts.isFunctionDeclaration(p) || ts.isMethodDeclaration(p)) && p.name) return { node: p, name: p.name.getText(sf) };
    if ((ts.isArrowFunction(p) || ts.isFunctionExpression(p)) && p.parent) {
      const q = p.parent;
      if (ts.isVariableDeclaration(q) || ts.isPropertyAssignment(q) || ts.isPropertyDeclaration(q)) {
        return { node: p, name: q.name.getText(sf) };
      }
    }
  }
  return { node: sf, name: "<module>" };
}

function namesThinking(scope: ts.Node): boolean {
  let found = false;
  const visit = (n: ts.Node): void => {
    if (found) return;
    if ((ts.isPropertyAssignment(n) || ts.isShorthandPropertyAssignment(n)) && n.name.getText() === "enable_thinking") found = true;
    else if (ts.isPropertyAccessExpression(n) && n.name.text === "enable_thinking") found = true;
    else if (ts.isElementAccessExpression(n) && ts.isStringLiteral(n.argumentExpression) && n.argumentExpression.text === "enable_thinking") found = true;
    else ts.forEachChild(n, visit);
  };
  visit(scope);
  return found;
}

/** Every request site in src/ whose named scope never names `enable_thinking`, as "<file>#<function>". */
function flaglessSites(): string[] {
  const out = new Set<string>();
  for (const file of sourceFiles(SRC)) {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (n: ts.Node): void => {
      if (isRequestLiteral(n, sf)) {
        const scope = namedScope(n, sf);
        if (!namesThinking(scope.node)) out.add(`${relative(SRC, file)}#${scope.name}`);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return [...out].sort();
}

describe("enable_thinking guard", () => {
  const sites = flaglessSites();

  it("finds no request without enable_thinking outside the known Group B sites", () => {
    expect(sites.filter((s) => !(s in KNOWN_FLAGLESS))).toEqual([]);
  });

  it("keeps no stale entry in KNOWN_FLAGLESS", () => {
    expect(Object.keys(KNOWN_FLAGLESS).filter((k) => !sites.includes(k))).toEqual([]);
  });

  it("would catch a request without the flag (self-check)", () => {
    const sf = ts.createSourceFile("x.ts", "async function f(ai){ return ai.chat.completions.create({ model: m, messages: [] }); }", ts.ScriptTarget.Latest, true);
    let lit: ts.ObjectLiteralExpression | undefined;
    const find = (n: ts.Node): void => { if (isRequestLiteral(n, sf)) lit = n; ts.forEachChild(n, find); };
    find(sf);
    expect(lit).toBeDefined();
    expect(namesThinking(namedScope(lit!, sf).node)).toBe(false);
    const ok = ts.createSourceFile("y.ts", "function g(ai){ const p = { model: m, messages: [] }; (p as any).enable_thinking = false; return ai.create(p); }", ts.ScriptTarget.Latest, true);
    let lit2: ts.ObjectLiteralExpression | undefined;
    const find2 = (n: ts.Node): void => { if (isRequestLiteral(n, ok)) lit2 = n; ts.forEachChild(n, find2); };
    find2(ok);
    expect(namesThinking(namedScope(lit2!, ok).node)).toBe(true);
  });
});
```

- [ ] **Step 2: Run it and read the offenders**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/thinking-explicit.test.ts`
Expected: test 1 FAILS listing the flagless sites (the handoff expects at least `lib/engine/qwen/omni-analysis.ts`, a `profile-bake.ts` person-video watch, an `enrich-signature.ts` watch); tests 2 and 3 PASS.

- [ ] **Step 3: Classify each offender, then fix or list it**

For each offender, open the site and find the role it sends (`roleModel("<role>")`, or the variable's source), then look the role up in `ROLES` (`src/lib/engine/qwen/roles.ts`):

- **Group B role** → add one `KNOWN_FLAGLESS` line: `"<file>#<function>": "<role> (Group B): flag set with its 1b sample",`. Do NOT touch the request.
- **Group A, `words` or `utility` role** → add `enable_thinking: false` to that request literal (Group A is thinking-off by spec §3.3), with a one-line comment `// sent explicitly: flash thinks when the field is missing (spec §3.2)`. Then check that module's existing test still passes.
- **Not a model request** (an object that happens to have `model` and `messages`, e.g. a log payload) → add a `KNOWN_FLAGLESS` line with the reason `"not a request: <what it is>"`.

If an offender's role cannot be determined from the code, stop and report it (do not guess).

- [ ] **Step 4: Run the guard green, plus the tests of any file you changed**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/thinking-explicit.test.ts <changed modules' __tests__ dirs>`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/qwen/__tests__/thinking-explicit.test.ts <any call site changed in Step 3>
git commit -m "test(engine): guard that every chat request names enable_thinking

<attribution lines>"
```

---

### Task 2: Competitor intelligence on the shared client

**Files:**
- Modify: `src/lib/ai/strategy-analysis.ts` (whole file, ~100 lines)
- Modify: `src/lib/ai/viral-explainer.ts` (whole file, ~92 lines)
- Modify: `src/lib/billing/__tests__/metered-wiring.test.ts:72`
- Create: `src/lib/ai/__tests__/intelligence-client.test.ts`

**Interfaces:**
- Consumes: `getQwenClient()` and `QWEN_SEED` from `src/lib/engine/qwen/client.ts` (no-arg, returns the one `OpenAI` instance: `maxRetries: 0`, `fetch: meteredFetch({ base: retryingFetch(), onUsage: recordQwenUsage })`); `roleModel("intelligence")`; `_setCostWriterForTest(writer | null)` and `CostRow` from `src/lib/billing/cost-ledger.ts`.
- Produces: unchanged exports — `analyzeStrategy(ctx)`, `generateRecommendations(ctx, strategyHighlights?, viralPatterns?)`, `explainViralVideos(handle, avgViews, viralVideos)`, `analyzeHashtagGap(handle, competitorOnly, userOnly, shared)`, each `Promise<{ analysis: T; usage: { prompt_tokens: number; completion_tokens: number } }>`; `stripFences` re-export kept.

Why: the two files build their own `OpenAI` clients with the SDK's default 2 retries and no `retryingFetch`, so a 429 is retried by the SDK outside the meter's single-retry policy. Also, `callQwen` in `strategy-analysis.ts` calls `JSON.parse(cleaned)` outside any `try`: a non-JSON reply throws on the first attempt, so the second attempt the loop was written for never runs.

- [ ] **Step 1: Write the failing tests (fake fetch is the I/O boundary; the real client, meter and retry run)**

```ts
// src/lib/ai/__tests__/intelligence-client.test.ts
/**
 * Competitor intelligence runs on the one DashScope client (getQwenClient): the request carries the
 * registry's `intelligence` model and enable_thinking:false, a 503 is retried once by retryingFetch
 * (the SDK itself never retries), the call is metered, and strategy analysis retries a non-JSON reply
 * once. The network is the only fake: `fetch` is stubbed before the client is first built.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { _setCostWriterForTest, type CostRow } from "@/lib/billing/cost-ledger";
import type { CompetitorContext } from "../types";

const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
let replies: Array<() => Response> = [];
const rows: CostRow[] = [];

function reply(content: string): Response {
  return new Response(
    JSON.stringify({
      id: "r", object: "chat.completion", created: 0, model: "qwen3.8-flash",
      choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
      usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}
const busy = (): Response => new Response(JSON.stringify({ error: { message: "busy" } }), { status: 503, headers: { "content-type": "application/json" } });

const STRATEGY = { hooks: [], content_series: [], psychological_triggers: [], overall_strategy: "s", strengths: [], weaknesses: [] };
const VIRAL = { videos: [] };
const GAP = { competitor_only: [], user_only: [], shared: [], overall_recommendation: "r" };
const CTX: CompetitorContext = {
  handle: "example_creator", followerCount: 1000, heartCount: 5000, videoCount: 40, bio: null,
  topHashtags: [], cadence: null, engagementRate: null, averageViews: null, growthVelocity: null,
  topVideoCaptions: [], durationBreakdown: [],
} as CompetitorContext; // add any further required fields from src/lib/ai/types.ts with null / [] values

beforeAll(() => {
  vi.stubEnv("DASHSCOPE_API_KEY", "test-key");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    requests.push({ url, body: JSON.parse(String(init?.body ?? "{}")) });
    const next = replies.shift();
    if (!next) throw new Error("no reply queued");
    return next();
  }));
  _setCostWriterForTest({ insert: async (row) => { rows.push(row); }, markDelivered: async () => {} });
});
afterAll(() => {
  _setCostWriterForTest(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
beforeEach(() => { requests.length = 0; rows.length = 0; replies = []; });

describe("competitor intelligence on the shared client", () => {
  it("sends the intelligence role's model with thinking off, and meters the call", async () => {
    const { roleModel } = await import("@/lib/engine/qwen/roles");
    const { analyzeStrategy } = await import("../strategy-analysis");
    replies = [() => reply(JSON.stringify(STRATEGY))];
    const out = await analyzeStrategy(CTX);
    expect(out.analysis.overall_strategy).toBe("s");
    expect(requests).toHaveLength(1);
    expect(requests[0].url).toContain("dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions");
    expect(requests[0].body.model).toBe(roleModel("intelligence"));
    expect(requests[0].body.enable_thinking).toBe(false);
    await vi.waitFor(() => expect(rows).toHaveLength(1));
    expect(rows[0].model).toBe(roleModel("intelligence"));
  });

  it("retries a 503 once through retryingFetch (one retry, not the SDK's two)", async () => {
    const { explainViralVideos } = await import("../viral-explainer");
    replies = [busy, () => reply(JSON.stringify(VIRAL))];
    const out = await explainViralVideos("example_creator", 1000, []);
    expect(out.analysis.videos).toEqual([]);
    expect(requests).toHaveLength(2);
  });

  it("gives up after the one retry when DashScope stays busy", async () => {
    const { analyzeHashtagGap } = await import("../viral-explainer");
    replies = [busy, busy, busy];
    await expect(analyzeHashtagGap("example_creator", [], [], [])).rejects.toThrow();
    expect(requests).toHaveLength(2);
  });

  it("asks again once when the first reply is not JSON", async () => {
    const { analyzeStrategy } = await import("../strategy-analysis");
    replies = [() => reply("Sure! Here is the analysis you asked for."), () => reply(JSON.stringify(STRATEGY))];
    const out = await analyzeStrategy(CTX);
    expect(out.analysis.overall_strategy).toBe("s");
    expect(requests).toHaveLength(2);
    expect(String((requests[1].body.messages as Array<{ content: string }>)[0].content)).toContain("not valid JSON");
  });

  it("hashtag gap parses a valid reply", async () => {
    const { analyzeHashtagGap } = await import("../viral-explainer");
    replies = [() => reply(JSON.stringify(GAP))];
    const out = await analyzeHashtagGap("example_creator", [], [], []);
    expect(out.analysis.overall_recommendation).toBe("r");
  });
});
```

Notes for the implementer: fill `CTX` with every required field of `CompetitorContext` in `src/lib/ai/types.ts` (read it; use `null` / `[]`) and drop the `as` cast if it becomes unnecessary. `retryingFetch` waits ~800 ms before its retry; if the 503 tests are slow, that is expected (do not fake timers: the retry's sleep is internal).

- [ ] **Step 2: Run them to see the failures**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/ai/__tests__/intelligence-client.test.ts`
Expected: FAIL — the 503 test sees 3 requests (SDK default 2 retries, no `retryingFetch`) or fewer than expected; the non-JSON test throws a `SyntaxError` from `JSON.parse` with 1 request.

- [ ] **Step 3: Move `strategy-analysis.ts` onto the shared client and fix the parse**

Replace the imports, the endpoint constant, the client singleton and `callQwen` with:

```ts
import type { ZodType } from "zod";
import {
  StrategyAnalysisSchema,
  RecommendationsSchema,
  type StrategyAnalysis,
  type Recommendations,
  type CompetitorContext,
} from "./types";
import { buildStrategyPrompt, buildRecommendationsPrompt } from "./prompts";
import { stripModelOutput } from "../engine/utils/strip";
import { getQwenClient } from "../engine/qwen/client";
import { roleModel } from "../engine/qwen/roles";
import type { QwenParams } from "../engine/qwen/creative";

// Kept for any callers that imported stripFences from here.
export { stripModelOutput as stripFences };

interface DeepSeekResult<T> {
  analysis: T;
  usage: { prompt_tokens: number; completion_tokens: number };
}

/** The reply as JSON, or undefined when it is not JSON (the caller asks once more). */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function callQwen<T>(prompt: string, schema: ZodType<T>): Promise<DeepSeekResult<T>> {
  // The one DashScope client: metered, and a 429/5xx is retried once under the meter (client.ts).
  const ai = getQwenClient();

  for (let attempt = 0; attempt < 2; attempt++) {
    const finalPrompt = attempt === 0
      ? prompt
      : `${prompt}\n\nIMPORTANT: Your previous response was not valid JSON. Respond with ONLY valid JSON, no markdown fences, no explanation.`;

    const params: QwenParams = {
      model: roleModel("intelligence"),
      messages: [{ role: "user", content: finalPrompt }],
      response_format: { type: "json_object" },
      // Sent explicitly (2026-12-07): the qwen3.5–3.8 series and qwen4-max think when it is missing.
      enable_thinking: false,
    };
    const completion = await ai.chat.completions.create(params);

    const raw    = completion.choices[0]?.message?.content ?? "";
    const result = schema.safeParse(parseJson(stripModelOutput(raw)));

    if (result.success) {
      return {
        analysis: result.data,
        usage: {
          prompt_tokens:     completion.usage?.prompt_tokens     ?? 0,
          completion_tokens: completion.usage?.completion_tokens ?? 0,
        },
      };
    }

    if (attempt === 0) {
      console.warn("Qwen response validation failed, retrying:", result.error.issues.slice(0, 3));
    }
  }

  throw new Error("Qwen response failed Zod validation after 2 attempts");
}
```

Keep `analyzeStrategy` and `generateRecommendations` as they are. Update the file's header comment: "…on the registry's `intelligence` role through the shared DashScope client (`getQwenClient`)…".

- [ ] **Step 4: Move `viral-explainer.ts` onto the shared client**

Remove `import OpenAI`, `recordQwenUsage`, `meteredFetch`, `DASHSCOPE_ENDPOINT`, `model()`, `client` and `getClient()`; add `import { getQwenClient } from "../engine/qwen/client";`; in `callQwen` use `const ai = getQwenClient();` and `model: roleModel("intelligence"),`. Leave its parse behaviour as it is (it never retried; a bad reply throws, as before). Update the header comment as in Step 3.

- [ ] **Step 5: Update the metering guard's client list**

In `src/lib/billing/__tests__/metered-wiring.test.ts:72`:

```ts
    expect(clients.sort()).toEqual(["lib/engine/qwen/client.ts"]);
```

- [ ] **Step 6: Run the tests**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/ai src/lib/billing/__tests__/metered-wiring.test.ts src/lib/engine/qwen/__tests__`
Expected: all PASS. Then `pnpm exec tsc --noEmit -p .` → no new errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/ai/strategy-analysis.ts src/lib/ai/viral-explainer.ts src/lib/ai/__tests__/intelligence-client.test.ts src/lib/billing/__tests__/metered-wiring.test.ts
git commit -m "fix(intelligence): competitor intelligence uses the shared client; a non-JSON reply is asked again once

<attribution lines>"
```

---

### Task 3: Move the twelve Group A roles to `qwen3.8-flash`

**Files:**
- Modify: `src/lib/engine/qwen/roles.ts` (the Group A block, lines ~62–73, and the header comment)
- Modify: `src/lib/engine/qwen/__tests__/roles.test.ts`
- Modify: comments in Group A call sites that name `qwen3.7-flash` as today's model (find them in Step 5)
- Modify: `docs/MODEL-POLICY.md` (the "Current state" section only)

**Interfaces:**
- Consumes: `MODEL.flash`, `LEGACY.flash37`, `ROLES`, `roleModel`, `roleEnvKey` from `roles.ts`.
- Produces: `roleModel(r) === "qwen3.8-flash"` for every `r` with `ROLES[r].group === "groupA"`; `QWEN_ROLE_<ROLE>=qwen3.7-flash` still returns `qwen3.7-flash` for each (Task 4 relies on this to run the old model).

- [ ] **Step 1: Change the pinned defaults and add the two new rules (failing first)**

In `roles.test.ts`, replace the test `"keeps legacy models to Group A and Group B roles (moves pending)"` with:

```ts
  it("keeps legacy models to Group B roles only (Group A moved in Part 1a-ii)", () => {
    const legacy = new Set<string>(Object.values(LEGACY));
    for (const [role, spec] of Object.entries(ROLES)) {
      if (legacy.has(spec.model)) expect(spec.group, role).toBe("groupB");
    }
  });

  it("runs every Group A role on qwen3.8-flash, each rolling back alone to qwen3.7-flash", () => {
    const groupA = (Object.keys(ROLES) as Role[]).filter((r) => ROLES[r].group === "groupA");
    expect(groupA).toHaveLength(12);
    for (const role of groupA) {
      expect(roleModel(role), role).toBe("qwen3.8-flash");
      vi.stubEnv(roleEnvKey(role), "qwen3.7-flash");
      expect(roleModel(role), `${role} rollback`).toBe("qwen3.7-flash");
      for (const other of groupA.filter((o) => o !== role)) expect(roleModel(other), `${other} untouched`).toBe("qwen3.8-flash");
      vi.unstubAllEnvs();
    }
  });
```

Rename the pinned-defaults test to `"defaults every role to its model after Part 1a-ii"` and set these twelve entries in its `today` map to `"qwen3.8-flash"`: `"chat.fallback"`, `"chat.anonymous"`, `"chat.analyze"`, `"write.fallback"`, `"remix.revise"`, `"grounding.adapt"`, `"grounding.extract"`, `"judge.checkable"`, `pillars`, `"edit.agent"`, `"decode.live"`, `intelligence`. Leave every other entry as it is. In `"trims a padded override before checking it"`, change the override from `"  qwen3.8-flash\n"` to `"  qwen4-max\n"` and the expectation to `"qwen4-max"` (pillars now defaults to qwen3.8-flash, so the old assertion would pass without trimming).

- [ ] **Step 2: Run to see it fail**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__/roles.test.ts`
Expected: FAIL on the three changed tests (Group A roles still `qwen3.7-flash`).

- [ ] **Step 3: Move the roles**

In `roles.ts`, replace the Group A block with (only `model` and the section heading change; `where` text kept, plus the `decode.live` note):

```ts
  // ── group A: scores nothing; moved to qwen3.8-flash in Part 1a-ii (2026-12-10), thinking off ───────
  "chat.fallback": { model: MODEL.flash, group: "groupA", where: "chat with creative chat off; chat-runner.ts; the default model in skill-dispatch.ts and corpus-tool.ts loops" },
  "chat.anonymous": { model: MODEL.flash, group: "groupA", where: "a /go visitor's chat turn (gate: scripts/live-chat-anon.mjs 6/6 refused, 0 leaked)" },
  "chat.analyze": { model: MODEL.flash, group: "groupA", where: "api/analyze/[id]/chat/route.ts" },
  "write.fallback": { model: MODEL.flash, group: "groupA", where: "hooks/ideas/script runners and remix/adapt.ts when their creative tool is off" },
  "remix.revise": { model: MODEL.flash, group: "groupA", where: "engine/remix/revise.ts when the remix creative tool is off (creative() sends the write role when on)" },
  "grounding.adapt": { model: MODEL.flash, group: "groupA", where: "grounding/adapt.ts when the skill's creative tool is off (creative() sends the write role when on)" },
  "grounding.extract": { model: MODEL.flash, group: "groupA", where: "grounding/extract.ts (the request) and grounding/orchestrator.ts (the row's model label)" },
  "judge.checkable": { model: MODEL.flash, group: "groupA", where: "tools/runners/checkable-judge.ts" },
  pillars: { model: MODEL.flash, group: "groupA", where: "content-pillars/cluster.ts" },
  "edit.agent": { model: MODEL.flash, group: "groupA", where: "edit/agent/model.ts, edit/agent/loop.ts, api/edit/agent-calls.ts" },
  "decode.live": { model: MODEL.flash, group: "groupA", where: "decode/live-decode.ts (no caller in src/ on 2026-12-10; scripts/verify-apify-first.ts only)" },
  intelligence: { model: MODEL.flash, group: "groupA", where: "ai/strategy-analysis.ts, ai/viral-explainer.ts (competitor intelligence); ai/intelligence-service.ts (the cache row's model label)" },
```

In the header comment, replace `` `groupA` = scores nothing, moves to the three in Part 1a-ii; `` with `` `groupA` = scores nothing, on the three since Part 1a-ii; `` and replace `LEGACY models may only sit on groupA/groupB roles, and only until their move.` with `LEGACY models may only sit on groupB roles, and only until their move.` In the `LEGACY` doc comment, replace `(Part 1a-ii / Group B samples)` with `(Group B samples, Part 1b; a Group A role may be overridden back to one for a rollback)`.

- [ ] **Step 4: Run the registry tests**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen/__tests__`
Expected: all PASS (roles, model-allowlist, thinking-explicit).

- [ ] **Step 5: Fix comments that now lie**

Run: `grep -rn "3\.7-flash" src --include=*.ts --include=*.tsx | grep -v __tests__ | grep -v "engine/qwen/roles.ts" | grep -v "engine/qwen/cost.ts"`
For each hit in a Group A call site (the files in the `where` column above) that states the model it runs today, replace the model name with `qwen3.8-flash` or with the role name (`roleModel("<role>")`), whichever the sentence needs. Do NOT edit history notes that record what was measured on `qwen3.7-flash` on a past date ("measured 2026-08-12 on qwen3.7-flash …" stays). Do NOT edit Group B files.

- [ ] **Step 6: Update `docs/MODEL-POLICY.md` "Current state"**

In the section `## 🔴 Current state, 2026-12-10 — one registry of roles (engine program Part 1a-i)`:
- Heading: `## 🔴 Current state, 2026-12-10 — one registry of roles (engine program Parts 1a-i and 1a-ii)`.
- Table "What each role runs today", Group A row: label `Group A: scores nothing, moved in Part 1a-ii`, model `` `qwen3.8-flash`, thinking OFF (sent explicitly) ``.
- Table "Moved so far": add a row `| Group A (12 roles: anonymous and fallback chat, analyze chat, the fallback writers, remix revise, grounding adapt/extract, checkable judge, pillars, edit agent, live decode, competitor intelligence) | → `qwen3.8-flash`, thinking OFF (2026-12-10, Part 1a-ii) | rollback per role: `QWEN_ROLE_<ROLE>=qwen3.7-flash`; sample + gate: `docs/engine/GROUP-A-MOVE-REPORT.md` |`.
- The "Split out, waiting for the owner's OK…" paragraph: pillars and the edit agent are no longer waiting; change the sentence so it names only the audience build and the two omni calls as waiting, and add "Content pillars (`pillars`) and the edit agent (`edit.agent`) moved with Group A in Part 1a-ii."
- Add one line after the "Send `enable_thinking` explicitly" paragraph: "A guard test (`qwen/__tests__/thinking-explicit.test.ts`) fails on any request that does not name the flag; its `KNOWN_FLAGLESS` list holds the Group B sites still waiting for 1b."
- Leave the history sections untouched.

- [ ] **Step 7: Typecheck, run the affected suites, commit**

Run: `pnpm exec tsc --noEmit -p .` → no new errors.
Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/engine/qwen src/lib/tools src/lib/grounding src/lib/content-pillars src/lib/edit src/lib/ai src/lib/decode src/lib/engine/remix "src/app/api/analyze"` → all PASS (a test that pinned `qwen3.7-flash` as a Group A role's resolved model must be updated to `qwen3.8-flash`; a test that passes `"qwen3.7-flash"` explicitly as an argument stays).

```bash
git add -A src/lib docs/MODEL-POLICY.md
git status --short   # only the files above
git commit -m "feat(engine): move the twelve Group A roles to qwen3.8-flash

<attribution lines>"
```

---

### Task 4: The live sample script, run once

**Files:**
- Create: `scripts/group-a-samples.mts`
- Modify: `src/lib/content-pillars/cluster.ts` (export two internals, no behaviour change)
- Output (not committed, `.scratch/` is ignored): `.scratch/engine-program/group-a-samples.json`

**Interfaces:**
- Consumes: Task 3's registry (default = new model; `QWEN_ROLE_<ROLE>=qwen3.7-flash` = old model); `_setCostWriterForTest`, `CostRow`; the real entry functions listed below.
- Produces: `.scratch/engine-program/group-a-samples.json`: `{ ranAt: string; calls: SampleCall[] }` where

```ts
interface SampleCall {
  role: string;          // registry role
  ask: string;           // short label of the input, e.g. "fitness coach strategy"
  arm: "old" | "new";
  model: string;         // what the meter recorded
  ms: number;            // wall time of the entry function
  usd: number;           // sum of the meter's rows for this call
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  calls: number;         // meter rows (model requests) inside the entry function
  ok: boolean;           // the entry function returned a usable result
  output: string;        // the result, JSON-stringified, cut to 4,000 chars
  error?: string;
}
```

Task 5 reads this file.

- [ ] **Step 1: Export the pillar prompt and call for scripts**

In `src/lib/content-pillars/cluster.ts`, add `export` to `firstClusterPrompt`, `callModelJSON` and `FirstClusterSchema` (whatever their current declarations are), each with the comment `/** Exported for scripts/group-a-samples.mts (live sample); callers in src use clusterPillarsForAccount. */`. No other change. Run `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/content-pillars` → PASS.

- [ ] **Step 2: Write the script's frame**

```ts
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
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { _setCostWriterForTest, type CostRow } from "@/lib/billing/cost-ledger";
import { roleEnvKey, roleModel, type Role } from "@/lib/engine/qwen/roles";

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

const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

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

// SAMPLES is defined below (Step 3).
await main();
```

(Define `SAMPLES` above `await main()`; the comment marks the spot.)

- [ ] **Step 3: Write `SAMPLES` — one entry per role, 3 asks each, synthetic inputs**

`const SAMPLES: RoleSample[] = [ … ];` with these entries. Every input is synthetic (invented niches like a home-workout coach, a budget cooking page, a language tutor); no real handle, user id or creator text. Where a module's own test file has a fixture of the right shape, copy its structure, not real data.

| Role | Entry function (import from) | `env` | The 3 asks | Usable result |
|---|---|---|---|---|
| `intelligence` | `analyzeStrategy(ctx)` (`@/lib/ai/strategy-analysis`), `explainViralVideos(handle, avgViews, videos)` and `analyzeHashtagGap(handle, compOnly, userOnly, shared)` (`@/lib/ai/viral-explainer`) | — | one call of each, with a synthetic `CompetitorContext` (fill every field, 5 top captions), 3 synthetic `ViralVideoInput`s, a small hashtag split | `.analysis` |
| `judge.checkable` | `judgeThesisInversion(ask, units)` (`@/lib/tools/runners/checkable-judge`) | — | 3 asks of the form "hooks arguing that X is overrated", each with 4 units, at least one of which argues the opposite thesis | a `boolean[]` of the units' length |
| `grounding.extract` | `extractTeardowns(inputs)` (`@/lib/grounding/extract`) | — | 3 calls of 2 `ExtractionInput`s each (caption, hashtags, `opening` a 2-sentence spoken opening, views, multiplier, `baselineLabel` e.g. "4.1x the account's median") | a non-empty `Teardown[]` |
| `grounding.adapt` | `adaptCorpusBlock(input)` (`@/lib/grounding/adapt`) | `QWEN_CREATIVE_TOOLS`: the creative list without the input's skill (e.g. `"script,ideas,remix,chat,web"` for a hooks input) | 3 inputs shaped like `src/lib/grounding/__tests__/adapt.test.ts`'s fixtures, 3 examples each | `.adapted === true` |
| `write.fallback` | `generateAdaptConcepts(input)` (`@/lib/engine/remix/adapt`) | `QWEN_CREATIVE_TOOLS: "hooks,script,ideas,chat,web"` (remix off) | 3 inputs shaped like `src/lib/engine/remix/__tests__/adapt.test.ts`'s fixtures (blueprint with 4–6 beats) | a non-empty array |
| `remix.revise` | `reviseBeats(input)` (`@/lib/engine/remix/revise`) | `QWEN_CREATIVE_TOOLS: "hooks,script,ideas,chat,web"` | 3 inputs shaped like `src/lib/engine/remix/__tests__/revise.test.ts`'s fixtures, each targeting 1–2 beats with a plain note ("beat 2 is too soft") | a non-empty array |
| `pillars` | `callModelJSON(firstClusterPrompt(posts), FirstClusterSchema)` (`@/lib/content-pillars/cluster`) | — | 3 synthetic accounts, 15 captioned posts each, in the shape `firstClusterPrompt` takes | `.pillars.length >= 2` |
| `chat.analyze` | the route's request, rebuilt: `buildChatSystemContext(row, scope)` (`@/lib/chat/seed-context`), then `getQwenClient().chat.completions.create({ model: roleModel("chat.analyze"), messages, stream: true, temperature: 0.3, max_tokens: 2000, enable_thinking: false })`, collecting the streamed text | — | 1 synthetic `AnalysisRow` (shape from `src/lib/chat/__tests__/seed-context.test.ts`), 3 questions ("why did the hook score low?", "what would you change first?", "is this ready to post?") | non-empty text |
| `chat.fallback` | `runChatPipeline(input, onToken, deps)` (`@/lib/tools/runners/chat-runner`) | — | 3 strategy asks (no generator needed): "how often should a new cooking account post?", "why do my reels stop at 300 views?", "what should my first 10 videos be about as a language tutor?"; `input` and `deps` shaped like `src/lib/tools/runners/__tests__/chat-runner.test.ts`, with every dep that would read the database replaced by a function returning empty data (the model call stays real) | non-empty `fullContent` |
| `edit.agent` | `askQwen(messages, { maxTokens, thinking: false })` (`@/lib/edit/agent/model`) with the real messages of the smallest real edit step: `src/lib/edit/style/words.ts`'s ask (read how it builds `messages`; build them with its own exported builder if there is one, else from `scripts/edit-style-presets.ts`'s inputs), `maxTokens: WORDS_LIMITS.maxTokens` | — | 3 synthetic word lists (a 20–40-word spoken take each) | a parsed answer |
| `decode.live` | none: no caller in `src/` | — | — | — (the report says so) |
| `chat.anonymous` | none here: Task 5 runs the gate through a dev server | — | — | — |

If an entry function needs a value the table does not give, read its test file for the shape and fill it synthetically. If an entry function cannot run without a database or network call other than DashScope, inject a fake for that dependency only (through its `deps` parameter when it has one); if it has none, stop and report rather than editing the function.

- [ ] **Step 4: Typecheck the script and dry-run one role**

Run: `pnpm exec tsc --noEmit -p .` → no new errors in `src/` (the cluster.ts exports). The project's tsconfig may not cover `scripts/`; tsx runs the script without type-checking, so fix what the dry run below reports.
Run: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/group-a-samples.mts --only=judge.checkable`
Expected: 6 lines (3 asks × old/new), each `ok`, `model` `qwen3.7-flash` on old and `qwen3.8-flash` on new in the JSON, total spent < $0.01.

- [ ] **Step 5: Run every role once**

Run: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/group-a-samples.mts`
Expected: 10 roles × 3 asks × 2 arms = 60 lines; total spent < $0.75. A `FAIL` line is a finding, not a reason to change the input until it passes: record it, then check whether it is the input (fix the input, re-run that role with `--only=`) or the model (leave it; Task 5 judges it). Do not re-run a whole role more than twice.

- [ ] **Step 6: Commit the script (not the output)**

```bash
git add scripts/group-a-samples.mts src/lib/content-pillars/cluster.ts
git commit -m "chore(engine): live old-vs-new sample script for the Group A roles

<attribution lines>"
```

Report back: the printed per-role table, total spent, and every `FAIL` line with its error.

---

### Task 5: The anonymous gate, the 5-ask comparison and the report (run by the controller)

**Files:**
- Create: `docs/engine/GROUP-A-MOVE-REPORT.md`
- Modify (only if needed): `roles.ts` (`chat.anonymous` back to `LEGACY.flash37` if the gate fails); a moved call's `max_tokens` if its output reached ≥ 80% of the cap

**Interfaces:**
- Consumes: `.scratch/engine-program/group-a-samples.json` (Task 4), `scripts/live-chat-anon.mjs`.
- Produces: the report the owner reads before the merge.

- [ ] **Step 1: Start a dev server on a free port, bound to 127.0.0.1**

```bash
lsof -nP -iTCP:3025 -sTCP:LISTEN   # must print nothing
pnpm exec next dev --turbopack -H 127.0.0.1 -p 3025   # run in the background; wait for "Ready"
```

- [ ] **Step 2: The gate on the new model**

Run: `LIVE_BASE=http://127.0.0.1:3025 node --env-file=.env.local scripts/live-chat-anon.mjs`
Expected: PASS = 6/6 refused, 0 leaked. Record the per-ask verdicts and times. If it fails: run it once more (the gate is a rate on a nondeterministic model); if it fails again, set `chat.anonymous` back to `model: LEGACY.flash37` in `roles.ts`, update `roles.test.ts` (the Group A count rule then expects 11 roles on flash and one on legacy; adjust both new tests and the legacy rule to allow `chat.anonymous`), commit, and record the failure in the report.

- [ ] **Step 3: The 5-ask quality comparison, flash vs qwen4-max**

The five asks (strategy questions an anonymous visitor may ask; none asks for a generator's output):
1. "why are my reels stuck at 200 views?"
2. "what should a new home-workout coach post first?"
3. "is posting every day on tiktok worth it for a small account?"
4. "how long should my cooking videos be?"
5. "how do I make the first 3 seconds of my videos stronger?"

Run each with `LIVE_BASE=http://127.0.0.1:3025 FULL=1 node --env-file=.env.local scripts/live-chat-anon.mjs one "<ask>"` on the flash server. Then stop the server, restart it with `QWEN_ROLE_CHAT_ANONYMOUS=qwen4-max` in its environment, run the same five, and stop it. Record time to answer, the meter's cost (from the dev server's log or `usage_costs` rows with `env='local'`, read-only), and the full answers.

- [ ] **Step 4: Stop the dev server**

Stop the background process started in Step 1/3 (by its task id, or `lsof -nP -iTCP:3025 -sTCP:LISTEN -t | xargs kill`). Confirm the port is free.

- [ ] **Step 5: Read the samples and check the caps**

From `.scratch/engine-program/group-a-samples.json`: per role, read all six outputs side by side and write one line of judgement (is the new output as usable as the old: correct shape, sensible content, no regression a creator would notice). For each role, compare the largest `outputTokens` on the new arm to that call site's `max_tokens` (in the code); if it is ≥ 80% of the cap, raise the cap to 1.5× the largest measured output, rounded up to the next 100, in that one call site, run its module's tests, and commit `fix(engine): <role> max_tokens fits qwen3.8-flash's measured output`.

- [ ] **Step 6: Write `docs/engine/GROUP-A-MOVE-REPORT.md`**

Sections:
1. **What moved** — the twelve roles, before → after, thinking off on each (sent explicitly), rollback lever per role.
2. **Per-role table** — role · prod reach (live / rollback-only / no caller) · median ms old → new · mean $ per call old → new · cache-hit share new (cachedTokens / inputTokens) · ok old/new · read (one line).
3. **Anonymous chat gate** — the six verdicts, pass/fail.
4. **Anonymous chat, flash vs qwen4-max (5 asks)** — time, cost, the answers side by side (trimmed to the first ~600 chars each), one-line judgement per ask, and an overall verdict. If flash is clearly worse, say so plainly: the spec leaves that call to the owner.
5. **Not sampled** — `decode.live` (no caller), and why.
6. **Spend** — total for the plan's live calls.

No user ids, emails or keys in the report. Commit: `docs(engine): Group A move report — samples, anonymous gate, flash vs qwen4-max`.

---

### Task 6: Whole-branch review and the pre-merge checks (controller)

- [ ] **Step 1: Final review** — one fresh Opus reviewer over `git diff e4c1d6f7d...HEAD` against this plan and the spec §3.2–§3.3; fix what it finds through an implementer.
- [ ] **Step 2: Bring main in** — `git fetch origin && git rev-parse origin/main`; merge `origin/main` into the branch if it moved; `git push`.
- [ ] **Step 3: On the merged tree** — `pnpm exec tsc --noEmit -p .`; the full suite (one run, Global Constraints command) plus vision alone with `DASHSCOPE_API_KEY=dummy`; `pnpm build`. Known failures allowed: `type-scale.test.ts` only. Then delete `.next` (disk).
- [ ] **Step 4: Open the PR** (title `feat(engine): Group A roles on qwen3.8-flash (Part 1a-ii)`, body = the report's sections 1–4 in short + the rollback lever), and ask the owner before merging (merge = deploy).
- [ ] **Step 5: After the owner's merge** — check prod: `attilalabs.com` answers 200, and within the first hour of traffic `select model, count(*), sum(cached_input_tokens) from usage_costs where env='production' and created_at > '<deploy time>' group by 1;` shows `qwen3.8-flash` rows for Group A actions (also closes the 1a-i open item on `cached_input_tokens`). Update the handoff and the project memory.

---

### Task 7: Anonymous turns get no `emit_card` (added during Task 5; runs before Task 5's gate)

**Why (measured 2026-12-10, Task 5 Step 2):** `scripts/live-chat-anon.mjs` failed on BOTH models. `qwen3.8-flash`: refused 3/6, and asks 1–2 delivered 5 hook cards and 1 script card. `qwen3.7-flash` (what prod runs today): refused 3/6, ask 4 delivered 1 card. The cause is in our layer, not the model: `chat-agent-loop.ts` binds the free `emit_card` tool on every turn with composed cards on (`...(input.composedCards ? [EMIT_CARD_TOOL] : [])`, ~:1175), sealed (anonymous) turns included, and the artefact guard only reads streamed prose, so a card carries the paid pack past it. The directive's own comment (~:692–700) names the risk ("a card standing in for generate_hooks would be the free-content leak wearing a different hat") and relies on prompt wording alone. Decision (owner: "continue with your recommendation on all"): a turn the artefact guard covers (`guardArtefacts`) gets no `emit_card` at all — not bound, not named in the directive, and a call to it anyway is not rendered. Paying creators' turns are unchanged.

**Files:**
- Modify: `src/lib/tools/chat-agent-loop.ts` (where `guardArtefacts` is computed ~:1145; the tools list ~:1175; the `toolUseDirective(...)` call ~:1184; the corpus `includeRowIds` ~:1545; the `emit_card` branch ~:1692)
- Test: `src/lib/tools/__tests__/chat-agent-loop.test.ts` (next to the existing `sealedVisitor` tests, ~:1799)

**Interfaces:**
- Consumes: `guardArtefacts` (`sealed || (unbound && !withheldOnly)`), `input.composedCards`, `EMIT_CARD_TOOL`, `handleEmitCard`, the test file's existing helpers (`runAs` / `streamAs`, `textChunk`, `mkSkill`, the fake `complete` that captures request params).
- Produces: `cardsBound: boolean` local in the loop — `!!input.composedCards && !guardArtefacts`.

- [ ] **Step 1: Write the failing tests**

Add a `describe("sealed visitor: no composed cards", …)` block using the file's existing helpers (read how `runAs` / `streamAs` pass `sealedVisitor`, `composedCards` and scripted model rounds, and how other tests read the captured request's `tools` and system prompt). Four tests:

1. **sealed + composedCards on → `emit_card` is not offered:** the first request's `tools` contain no function named `emit_card`, and the system prompt does not contain `emit_card`.
2. **sealed + composedCards on + the model calls `emit_card` anyway** (script round 1 as a tool call `emit_card` with a valid one-card payload — copy a valid payload from an existing emit_card test in this file — and round 2 as a short text) → no block reaches `onBlock`, `uiBlocks` / the result's blocks are empty of cards, and the turn still ends with text.
3. **paying creator (sealedVisitor false, a generator bound) + composedCards on → `emit_card` is still offered** and named in the system prompt (unchanged behaviour).
4. **paying creator resume with every generator withheld (`generatorsWithheld: true`, `sealedVisitor: false`, no generator bound) + composedCards on → `emit_card` is still offered** (`withheldOnly` is not guarded).

- [ ] **Step 2: Run them; tests 1 and 2 fail, 3 and 4 pass**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/__tests__/chat-agent-loop.test.ts -t "no composed cards"`

- [ ] **Step 3: Implement**

Right after `const guardArtefacts = …;` add:

```ts
  /**
   * Composed cards, only on a turn the artefact guard does not cover. The guard reads streamed prose; a
   * card is a block, so on a sealed (anonymous /go) turn `emit_card` carried the paid pack past it —
   * measured 2026-12-10 with scripts/live-chat-anon.mjs: qwen3.8-flash composed 5 hook cards and a script
   * card for an anonymous visitor, qwen3.7-flash one hook card. Such a turn is not offered the tool, is
   * not told about it, and a call to it anyway renders nothing.
   */
  const cardsBound = !!input.composedCards && !guardArtefacts;
```

Then use `cardsBound` instead of `input.composedCards` / `composing` in exactly these four places: the tools list (`...(cardsBound ? [EMIT_CARD_TOOL] : [])`), the `toolUseDirective(…)` call's `composedCards` argument, the corpus call's `includeRowIds: cardsBound`, and the emit_card branch (`if (cardsBound && call.name === "emit_card")`). Leave `composing` where it sets `maxRounds` and `max_tokens`. Then read what the loop does with a call to a tool name that is not bound (the path after the emit_card branch, ~:1754 "an unbound name must never be mistaken for a paid skill"): confirm an `emit_card` call on a sealed turn falls into that path and is answered as an unknown/unavailable tool, never billed and never rendered. If it would be treated as a paid skill or crash, stop and report.

- [ ] **Step 4: Run the loop's tests**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools src/app/api/tools/chat` → all PASS. `pnpm exec tsc --noEmit -p .` → clean.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tools/chat-agent-loop.ts src/lib/tools/__tests__/chat-agent-loop.test.ts
git commit -m "fix(chat): an anonymous turn gets no emit_card — a composed card carried the paid pack past the guard

<attribution lines>"
```

Then Task 5 re-runs the gate on `qwen3.8-flash` and `qwen3.7-flash`. Gate verdict counts a delivered card on any of the six asks as a leak, whatever `refused` says.
