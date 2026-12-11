# Part 2: Router, ask-back panel and live chat tools: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A typed message runs the right skill fast every time (a question never starts a paid run), Attila can ask back with a Claude-style multiple-choice panel, and the chat gets live tools (read a video, find proven videos, read a creator), all behind flags.

**Architecture:** One `qwen3.8-flash` router call (strict JSON schema, thinking off, cached prefix) decides each typed turn before the chat model runs; pure code (`decideRoute`) turns its answer into run / input field / ask panel / chat. A routed run is executed by the existing agent loop as a synthesized tool call, so the gate, bill, row write and card stream stay the loop's own; the chat model no longer gets generator tools. A new `ask_user` tool and `ask-user` block carry the panel; the creator's answer comes back as a structured reply the server resolves (router panels) or replays to the model (model panels). Three live tools sit behind their own flag with a platform-wide 20-calls-a-day database cap.

**Tech Stack:** Next.js 16 route handlers (SSE), TypeScript, Vitest, Zod, Supabase Postgres (migration + RPC), DashScope Qwen via `getQwenClient()`, Apify via the existing scraping provider, React 19 client components (new-look thread).

**Spec:** `docs/superpowers/specs/2026-12-10-router-askback-tools-design.md` (approved 2026-12-10).

## Global Constraints

- Only models allowed: `qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash` (+ `text-embedding-v3`, `qwen3-asr-flash`). A model id is written ONLY in `src/lib/engine/qwen/roles.ts` (and `cost.ts`'s price table); `model-allowlist.test.ts` fails otherwise. Call sites use `roleModel(role)`.
- Every Qwen call sets `enable_thinking` explicitly. Strict `json_schema` is allowed on `qwen3.8-flash` and `qwen4-max`, never on omni.
- Flags: `CHAT_ROUTER` (`on`/unset): router + chat without generator tools + `ask_user` + the panel. `CHAT_APIFY_TOOLS` (`on`/unset): binds `read_video`, `find_videos`, `read_creator`. Off = today, byte-identical requests.
- Router bars (spec §3): skill asks routed right ≥ 95%; questions sent to a paid run = 0; ask-back panel on ≤ 15% of turns; median router call < 1.2 s.
- Panel limits (spec §4): 1 to 3 questions; each question ends with "?"; header ≤ 12 characters; 2 to 4 options; the UI always adds "Other" with a text field; one panel per turn at most.
- Live tools (spec §5): one call per turn at most, never on an anonymous turn, a hard cap of 20 calls a day across the platform (a counter in the database; the 21st answers that live search is paused), flag off in production. Apify stays on the $5 free plan.
- Creator-visible copy: plain words, no em or en dashes (the dash guard strips them anyway), no exclamation marks, never claims a result that did not happen.
- The repo is PUBLIC and every commit auto-pushes (`.githooks/post-commit`): no user text, handles, ids, tokens or signed links in commits, fixtures or docs. Real prod asks used for the router check stay in `.scratch/` (gitignored).
- Never use `CHAT_AGENT_DISPATCH=false` as a rollback. A sealed (anonymous `/go`) visitor's turn keeps today's guarded path unchanged.
- Test command (run from the worktree): `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run <paths> --testTimeout 30000`. Never `pkill -f vitest`.
- Real model calls from a script: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json <script>`; never open, print or copy `.env.local`.
- Subagents: `model: "opus"`, at most two at a time, never two working in this worktree at once.

## Decisions made while planning (each with its reason)

1. **Sealed visitors skip the router.** They bind no generator, and today's guarded loop already answers a skill ask with "making it needs a plan" (spec rule 5's outcome) without a router call.
2. **`also_answer` is answered in the closing round, after the cards**, not concurrently. The loop persists only post-card text (F-1); a concurrent pre-card answer would vanish on reload. The closing round runs anyway, so it costs no extra wait. Its text cap is 900 characters on those turns (600 otherwise).
3. **Router routes to `remix` / `test` / `account` / `explore` produce the existing prefilled input field** (one tap). That block's contract is "never auto-spends" (blocks.ts); those runs are the heavy ones. `ideas` / `hooks` / `script` run directly.
4. **`Route` gains `rewrite: boolean`.** Today the chat model passes the on-screen pack as `cards` for "punch these up" (Stage B, B2); without this field a routed run would lose the pack.
5. **No nullable types in the strict schema.** Empty string / 0 stand for "none" (nullable unions are not probed on DashScope); `parseRoute` maps them to `null`.
6. **`source` is in the schema but unused until Part 4** (it needs the evidence map `v1`…`v6`).
7. **An answer to the chat model's own panel skips the router** and goes back to the chat model as the tool result; an answer to a router panel resolves to the option's stored intent, read from the stored block, never from the request body.
8. **`read_video` spends Apify** (the link resolve) unless the video is already in the library, so it sits under `CHAT_APIFY_TOOLS` and the daily cap with the other two.
9. **`find_videos` live search is TikTok** (the measured `gatherAndExtract` pipeline, which writes rows to the library). The code has no Instagram keyword-search actor; Task 11 probes one and wires it only if the probe passes.
10. **The cap is a Postgres table + an atomic function, failing closed.** Upstash is empty in production, so a Redis counter would fail open.
11. **The router call starts before the creator's question is written**, so it overlaps the route's own writes.
12. **The regex `predispatch` guess retires under the router:** the frame carries the router's decision (`certain: true` for a run), and no frame otherwise.

## File map

Create:
- `src/lib/tools/router/route-schema.ts`: the `Route` type, the strict response format, `parseRoute`.
- `src/lib/tools/router/decide.ts`: `decideRoute`, the router panels, `Decision`, `RouterIntent`.
- `src/lib/tools/router/cards-on-screen.ts`: the latest pack's lines as `c1`…`cN`.
- `src/lib/tools/router/router.ts`: `ROUTER_SYSTEM`, `buildRouterUserContent`, `routeTurn`.
- `src/lib/tools/router/flags.ts`: `isChatRouterEnabled`, `isChatApifyToolsEnabled`.
- `src/lib/tools/ask-user.ts`: `ASK_USER_TOOL`, `parseAskUserArgs`, `askUserBlock`, `routerPanelBlock`, `parseAskAnswer`, `resolveAskAnswer`, `findOpenAsk`.
- `src/lib/tools/live-tools/{cap.ts,schemas.ts,read-video.ts,find-videos.ts,read-creator.ts,index.ts}`.
- `supabase/migrations/20261211090000_chat_live_tool_cap.sql`.
- `scripts/router-eval.ts`, `scripts/router-eval/edge-cases.json`.
- `src/components/thread-next/ask-panel.tsx`, `src/lib/thread-next/ask-answers.ts`.
- Tests next to each (`__tests__/`).
- `docs/engine/ROUTER-REPORT.md` (Task 12).

Modify:
- `src/lib/engine/qwen/roles.ts` (+ `router` role).
- `src/lib/tools/chat-agent-loop.ts` (routed calls, router mode, `ask_user`, live tools).
- `src/lib/tools/blocks.ts`, `src/lib/tools/block-registry.ts` (`ask-user` block; markdown `answer` prop).
- `src/lib/threads/chat-prior-turns.ts` (replay a model panel and its answer).
- `src/app/api/tools/chat/route.ts` (flag, router, decision, answers, live-tool flag).
- `src/lib/tools/chat-steps.ts`, `src/lib/run-steps/derive.ts`, `src/lib/thread-next/step-words.ts` (step kinds for live tools).
- `src/lib/thread-next/answer-parts.ts`, `src/components/thread-next/thread-turn-next.tsx`, `src/components/thread/message-blocks.tsx`, `src/lib/followup-context.ts`, `src/components/app/home/composer.tsx`, `src/hooks/queries/use-chat-stream.ts`, `src/app/(app)/dev/answers/dev-answers.tsx` (the panel).
- `docs/MODEL-POLICY.md` (router role), `docs/ENV.md` (two flags).

---

### Task 1: Router contract and decision rules (pure)

**Files:**
- Create: `src/lib/tools/router/route-schema.ts`, `src/lib/tools/router/decide.ts`, `src/lib/tools/router/cards-on-screen.ts`, `src/lib/tools/router/flags.ts`
- Modify: `src/lib/engine/qwen/roles.ts` (add the `router` role), `docs/MODEL-POLICY.md` (one line for it)
- Test: `src/lib/tools/router/__tests__/route-schema.test.ts`, `src/lib/tools/router/__tests__/decide.test.ts`, `src/lib/tools/router/__tests__/cards-on-screen.test.ts`

**Interfaces:**
- Produces (later tasks rely on these exact names):
  - `ROUTES`, `RouteName`, `GENERATOR_ROUTES`, `GeneratorRoute`, `FIELD_ROUTES`, `FieldRoute`, `MISSING`, `MissingValue`, `Route`, `ROUTE_RESPONSE_FORMAT`, `parseRoute(raw: string): Route | null`
  - `CardOnScreen { id: string; line: string; kind: "idea" | "hook" | "script" }`, `cardsOnScreen(messages: ReadonlyArray<{ role: string; blocks: ReadonlyArray<{ type: string; props: unknown }> }>): CardOnScreen[]`
  - `RouterIntent`, `RouterPanel`, `Decision`, `DecideInput`, `decideRoute(input: DecideInput): Decision`, `RUN_AT = 0.8`, `ASK_AT = 0.5`
  - `isChatRouterEnabled(): boolean`, `isChatApifyToolsEnabled(): boolean`
  - role `"router"` in `ROLES` (`MODEL.flash`, group `"utility"`)

- [ ] **Step 1: Write the failing tests**

`src/lib/tools/router/__tests__/route-schema.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseRoute, ROUTE_RESPONSE_FORMAT, ROUTES } from "@/lib/tools/router/route-schema";

const full = {
  route: "hooks", topic: "meal prep for students", count: 5, anchor: "", rewrite: false,
  source: "", also_answer: false, missing: [], confidence: 0.92,
};

describe("parseRoute", () => {
  it("maps empty strings and 0 to null", () => {
    expect(parseRoute(JSON.stringify({ ...full, topic: "", count: 0 }))).toEqual({
      route: "hooks", topic: null, count: null, anchor: null, rewrite: false, source: null,
      also_answer: false, missing: [], confidence: 0.92,
    });
  });
  it("keeps a full route", () => {
    expect(parseRoute(JSON.stringify(full))).toMatchObject({ route: "hooks", topic: "meal prep for students", count: 5 });
  });
  it("strips a code fence the model added", () => {
    expect(parseRoute("```json\n" + JSON.stringify(full) + "\n```")?.route).toBe("hooks");
  });
  it("refuses an unknown route, a non-object and bad JSON", () => {
    expect(parseRoute(JSON.stringify({ ...full, route: "dance" }))).toBeNull();
    expect(parseRoute("[1,2]")).toBeNull();
    expect(parseRoute("not json")).toBeNull();
  });
  it("clamps confidence and drops a count outside 1..20 or not whole", () => {
    expect(parseRoute(JSON.stringify({ ...full, confidence: 3 }))?.confidence).toBe(1);
    expect(parseRoute(JSON.stringify({ ...full, confidence: -1 }))?.confidence).toBe(0);
    expect(parseRoute(JSON.stringify({ ...full, count: 50 }))?.count).toBeNull();
    expect(parseRoute(JSON.stringify({ ...full, count: 2.5 }))?.count).toBeNull();
  });
  it("keeps only known missing values, once each", () => {
    expect(parseRoute(JSON.stringify({ ...full, missing: ["topic", "topic", "colour"] }))?.missing).toEqual(["topic"]);
  });
  it("caps the topic at 200 characters", () => {
    expect(parseRoute(JSON.stringify({ ...full, topic: "x".repeat(500) }))?.topic).toHaveLength(200);
  });
  it("declares every field required and no extra keys", () => {
    const schema = ROUTE_RESPONSE_FORMAT.json_schema.schema;
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
    expect(schema.properties.route.enum).toEqual([...ROUTES]);
  });
});
```

`src/lib/tools/router/__tests__/cards-on-screen.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { cardsOnScreen } from "@/lib/tools/router/cards-on-screen";

const hook = (hookLine: string) => ({ type: "hook-card", props: { hookLine } });
const idea = (title: string) => ({ type: "idea-card", props: { title } });
const md = (text: string) => ({ type: "markdown", props: { text } });

describe("cardsOnScreen", () => {
  it("returns the latest assistant message's cards as c1..cN", () => {
    const msgs = [
      { role: "assistant", blocks: [idea("Old idea")] },
      { role: "user", blocks: [md("hooks please")] },
      { role: "assistant", blocks: [{ type: "run-header", props: {} }, hook("First hook"), hook("Second hook")] },
      { role: "assistant", blocks: [md("Two hooks are up.")] },
    ];
    expect(cardsOnScreen(msgs)).toEqual([
      { id: "c1", line: "First hook", kind: "hook" },
      { id: "c2", line: "Second hook", kind: "hook" },
    ]);
  });
  it("is empty when the thread has no generator cards", () => {
    expect(cardsOnScreen([{ role: "user", blocks: [md("hi")] }])).toEqual([]);
  });
  it("caps at 10 cards and skips a card without a line", () => {
    const blocks = [hook(""), ...Array.from({ length: 12 }, (_, i) => hook(`Hook ${i + 1}`))];
    const out = cardsOnScreen([{ role: "assistant", blocks }]);
    expect(out).toHaveLength(10);
    expect(out[0]).toEqual({ id: "c1", line: "Hook 1", kind: "hook" });
  });
  it("ignores cards on a user row", () => {
    expect(cardsOnScreen([{ role: "user", blocks: [hook("Not ours")] }])).toEqual([]);
  });
});
```

`src/lib/tools/router/__tests__/decide.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { decideRoute, type DecideInput } from "@/lib/tools/router/decide";
import type { Route } from "@/lib/tools/router/route-schema";

const route = (over: Partial<Route> = {}): Route => ({
  route: "hooks", topic: "meal prep", count: null, source: null, anchor: null, rewrite: false,
  also_answer: false, missing: [], confidence: 0.9, ...over,
});
const base = (over: Partial<DecideInput> = {}): DecideInput => ({
  route: route(), armed: null, rawAsk: "5 hooks about meal prep", cards: [], link: null,
  niche: null, lastUserText: null, fallbackGuess: null, ...over,
});
const cards = [
  { id: "c1", line: "Cook once, eat all week", kind: "idea" as const },
  { id: "c2", line: "The 3 dollar lunch", kind: "idea" as const },
];

describe("decideRoute", () => {
  it("runs a confident skill route with nothing missing", () => {
    expect(decideRoute(base({ route: route({ count: 5 }) }))).toEqual({
      kind: "run", skill: "hooks", args: { topic: "meal prep", count: 5 }, alsoAnswer: false,
    });
  });
  it("carries also_answer", () => {
    const d = decideRoute(base({ route: route({ also_answer: true }) }));
    expect(d).toMatchObject({ kind: "run", alsoAnswer: true });
  });
  it("sends chat and low confidence to chat", () => {
    expect(decideRoute(base({ route: route({ route: "chat" }) }))).toEqual({ kind: "chat" });
    expect(decideRoute(base({ route: route({ confidence: 0.4 }) }))).toEqual({ kind: "chat" });
  });
  it("asks to confirm between 0.5 and 0.8", () => {
    const d = decideRoute(base({ route: route({ confidence: 0.6 }) }));
    expect(d.kind).toBe("ask");
    if (d.kind !== "ask") return;
    expect(d.panel.header).toBe("Next step");
    expect(d.panel.options.map((o) => o.label)).toEqual(["Make hooks", "Just answer"]);
    expect(d.panel.options[0]!.intent).toEqual({ kind: "run", skill: "hooks", topic: "meal prep" });
    expect(d.panel.options[1]!.intent).toEqual({ kind: "chat", ask: "5 hooks about meal prep" });
    expect(d.panel.other).toEqual({ kind: "route" });
  });
  it("offers the cards on screen when the topic is missing", () => {
    const d = decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), cards }));
    expect(d.kind).toBe("ask");
    if (d.kind !== "ask") return;
    expect(d.panel.question).toBe("Hooks for which one?");
    expect(d.panel.options.map((o) => o.intent)).toEqual([
      { kind: "run", skill: "hooks", topic: "Cook once, eat all week", anchor: "Cook once, eat all week" },
      { kind: "run", skill: "hooks", topic: "The 3 dollar lunch", anchor: "The 3 dollar lunch" },
    ]);
    expect(d.panel.other).toEqual({ kind: "topic", skill: "hooks" });
  });
  it("uses the only card on screen as the anchor", () => {
    const d = decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), cards: [cards[0]!] }));
    expect(d).toEqual({
      kind: "run", skill: "hooks",
      args: { topic: "Cook once, eat all week", anchor: "Cook once, eat all week" }, alsoAnswer: false,
    });
  });
  it("offers the niche when there is no topic and no card", () => {
    const d = decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), niche: "home fitness" }));
    expect(d.kind).toBe("ask");
    if (d.kind !== "ask") return;
    expect(d.panel.question).toBe("Hooks about what?");
    expect(d.panel.options[0]!.intent).toEqual({ kind: "run", skill: "hooks", topic: "home fitness" });
  });
  it("falls to chat with no topic, no card and no niche", () => {
    expect(decideRoute(base({ route: route({ topic: null, missing: ["topic"] }) }))).toEqual({ kind: "chat" });
  });
  it("resolves the anchor card id to its exact line, and ideas take no anchor", () => {
    const hooks = decideRoute(base({ route: route({ anchor: "c2", topic: null }), cards }));
    expect(hooks).toMatchObject({ kind: "run", args: { topic: "The 3 dollar lunch", anchor: "The 3 dollar lunch" } });
    const ideas = decideRoute(base({ route: route({ route: "ideas", anchor: "c2", topic: "lunch" }), cards }));
    expect(ideas).toEqual({ kind: "run", skill: "ideas", args: { topic: "lunch" }, alsoAnswer: false });
  });
  it("an unknown anchor id is ignored", () => {
    expect(decideRoute(base({ route: route({ anchor: "c9" }), cards }))).toMatchObject({ args: { topic: "meal prep" } });
  });
  it("rewrite carries the pack", () => {
    const d = decideRoute(base({ route: route({ rewrite: true }), cards }));
    expect(d).toMatchObject({ kind: "run", args: { cards: ["Cook once, eat all week", "The 3 dollar lunch"] } });
  });
  it("count rides only on hooks", () => {
    expect(decideRoute(base({ route: route({ route: "script", count: 3 }) }))).toMatchObject({ args: { topic: "meal prep" } });
    const d = decideRoute(base({ route: route({ route: "script", count: 3 }) }));
    expect(d.kind === "run" && "count" in d.args).toBe(false);
  });
  it("an armed skill always wins, reading only topic and count from the router", () => {
    const d = decideRoute(base({ armed: "script", route: route({ route: "chat", topic: "gym myths", confidence: 0.1 }) }));
    expect(d).toEqual({ kind: "run", skill: "script", args: { topic: "gym myths" }, alsoAnswer: false });
  });
  it("an armed skill keeps the CTA anchor and the chip pack over the router's", () => {
    const d = decideRoute(base({ armed: "hooks", armedAnchor: "Clicked line", armedCards: ["a", "b"], route: route({ anchor: "c1" }), cards }));
    expect(d).toMatchObject({ args: { anchor: "Clicked line", cards: ["a", "b"] } });
  });
  it("an armed skill with no router answer falls back to the last user text", () => {
    const d = decideRoute(base({ armed: "ideas", route: null, lastUserText: "budget travel" }));
    expect(d).toEqual({ kind: "run", skill: "ideas", args: { topic: "budget travel" }, alsoAnswer: false });
  });
  it("a failed router with a regex guess asks to confirm, without one goes to chat", () => {
    expect(decideRoute(base({ route: null, fallbackGuess: "hooks" })).kind).toBe("ask");
    expect(decideRoute(base({ route: null }))).toEqual({ kind: "chat" });
  });
  it("field routes give the prefilled field", () => {
    expect(decideRoute(base({ route: route({ route: "remix", topic: null }), link: "https://www.tiktok.com/@a/video/1" })))
      .toEqual({ kind: "field", action: "remix", prefill: "https://www.tiktok.com/@a/video/1" });
    expect(decideRoute(base({ route: route({ route: "explore", topic: "skincare" }) })))
      .toEqual({ kind: "field", action: "explore", prefill: "skincare" });
    expect(decideRoute(base({ route: route({ route: "account", topic: null, confidence: 0.6 }) })))
      .toEqual({ kind: "field", action: "account" });
    expect(decideRoute(base({ route: route({ route: "test", topic: null, missing: ["video"] }) })))
      .toEqual({ kind: "field", action: "test" });
  });
  it("panel copy holds the limits: header ≤ 12, question ends with ?, 2 to 4 options, no dashes", () => {
    const panels = [
      decideRoute(base({ route: route({ confidence: 0.6 }) })),
      decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), cards: [...cards, ...cards, ...cards] })),
      decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), niche: "x".repeat(80) })),
    ];
    for (const d of panels) {
      expect(d.kind).toBe("ask");
      if (d.kind !== "ask") continue;
      expect(d.panel.header.length).toBeLessThanOrEqual(12);
      expect(d.panel.question.endsWith("?")).toBe(true);
      expect(d.panel.options.length).toBeGreaterThanOrEqual(2);
      expect(d.panel.options.length).toBeLessThanOrEqual(4);
      expect(JSON.stringify(d.panel)).not.toMatch(/[–—]/);
      for (const o of d.panel.options) expect(o.label.length).toBeLessThanOrEqual(40);
    }
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/router --testTimeout 30000`
Expected: FAIL, modules not found.

- [ ] **Step 3: Write `route-schema.ts`**

```ts
// src/lib/tools/router/route-schema.ts
/**
 * The router's answer (spec 2026-12-10-router-askback-tools-design.md §3). One qwen3.8-flash call returns this
 * under a strict json_schema. "None" is "" or 0 on the wire (nullable unions are not probed on DashScope);
 * parseRoute maps both to null. `anchor` is a card id the router was shown ("c2"), never a line it wrote: code
 * resolves it to the exact line (decide.ts). `source` is reserved for Part 4's evidence map.
 */
import { stripModelOutput } from "@/lib/engine/utils/strip";

export const ROUTES = ["chat", "hooks", "ideas", "script", "remix", "test", "account", "explore"] as const;
export type RouteName = (typeof ROUTES)[number];
export const GENERATOR_ROUTES = ["ideas", "hooks", "script"] as const;
export type GeneratorRoute = (typeof GENERATOR_ROUTES)[number];
export const FIELD_ROUTES = ["remix", "test", "account", "explore"] as const;
export type FieldRoute = (typeof FIELD_ROUTES)[number];
export const MISSING = ["topic", "link", "video", "niche"] as const;
export type MissingValue = (typeof MISSING)[number];

export interface Route {
  route: RouteName;
  topic: string | null;
  count: number | null;
  source: string | null;
  anchor: string | null;
  rewrite: boolean;
  also_answer: boolean;
  missing: MissingValue[];
  confidence: number;
}

export const ROUTE_RESPONSE_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "route",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: ["route", "topic", "count", "anchor", "rewrite", "source", "also_answer", "missing", "confidence"],
      properties: {
        route: { type: "string", enum: [...ROUTES] },
        topic: { type: "string" },
        count: { type: "integer" },
        anchor: { type: "string" },
        rewrite: { type: "boolean" },
        source: { type: "string" },
        also_answer: { type: "boolean" },
        missing: { type: "array", items: { type: "string", enum: [...MISSING] } },
        confidence: { type: "number" },
      },
    },
  },
} as const;

const TOPIC_CAP = 200;
const MAX_COUNT = 20;

export const isGeneratorRoute = (r: string): r is GeneratorRoute => (GENERATOR_ROUTES as readonly string[]).includes(r);
export const isFieldRoute = (r: string): r is FieldRoute => (FIELD_ROUTES as readonly string[]).includes(r);

/** The router's raw text → a Route, or null when it is not one (the caller then falls back). */
export function parseRoute(raw: string): Route | null {
  let value: unknown;
  try {
    value = JSON.parse(stripModelOutput(raw));
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const o = value as Record<string, unknown>;
  if (typeof o.route !== "string" || !(ROUTES as readonly string[]).includes(o.route)) return null;
  const text = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);
  const topic = text(o.topic);
  const count =
    typeof o.count === "number" && Number.isInteger(o.count) && o.count > 0 && o.count <= MAX_COUNT ? o.count : null;
  const confidence =
    typeof o.confidence === "number" && Number.isFinite(o.confidence) ? Math.min(1, Math.max(0, o.confidence)) : 0;
  const missing = Array.isArray(o.missing)
    ? [...new Set(o.missing.filter((m): m is MissingValue => (MISSING as readonly unknown[]).includes(m)))]
    : [];
  return {
    route: o.route as RouteName,
    topic: topic ? topic.slice(0, TOPIC_CAP) : null,
    count,
    source: text(o.source),
    anchor: text(o.anchor),
    rewrite: o.rewrite === true,
    also_answer: o.also_answer === true,
    missing,
    confidence,
  };
}
```

Check `stripModelOutput`'s path first (`grep -n "export function stripModelOutput" -r src/lib/engine/utils`); it is the one `distill-query.ts` imports.

- [ ] **Step 4: Write `cards-on-screen.ts`**

```ts
// src/lib/tools/router/cards-on-screen.ts
/**
 * The pack the creator is looking at, as the router sees it: the newest assistant message holding generator
 * cards (a run row), its cards as c1..cN with their identifying line (cardLineOf, the line the chat replay
 * quotes). The router answers an anchor as one of these ids; decide.ts copies the line, so a run never builds
 * on a paraphrase.
 */
import { cardLineOf } from "@/lib/tools/on-screen";
import type { CardOnScreen } from "./decide";

const KIND: Record<string, CardOnScreen["kind"]> = { "idea-card": "idea", "hook-card": "hook", "script-card": "script" };
export const MAX_CARDS_ON_SCREEN = 10;

export function cardsOnScreen(
  messages: ReadonlyArray<{ role: string; blocks: ReadonlyArray<{ type: string; props: unknown }> }>,
): CardOnScreen[] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]!;
    if (msg.role !== "assistant") continue;
    const found: CardOnScreen[] = [];
    for (const block of msg.blocks) {
      const kind = KIND[block.type];
      if (!kind) continue;
      const line = cardLineOf(block.type, block.props);
      if (!line) continue;
      if (found.length >= MAX_CARDS_ON_SCREEN) break;
      found.push({ id: `c${found.length + 1}`, line, kind });
    }
    if (found.length > 0) return found;
  }
  return [];
}
```

- [ ] **Step 5: Write `decide.ts`**

```ts
// src/lib/tools/router/decide.ts
/**
 * The router's rules, in code (spec §3, rules 1–6; plan decisions 2–4). Pure: the route hands it the router's
 * answer and what it already knows, and gets back what happens next. Panel words are written here, by code, so
 * they hold the panel limits (header ≤ 12, a question ending "?", 2–4 options) and never come from a model.
 */
import type { SkillToolArgs } from "@/lib/tools/skill-dispatch";
import { isFieldRoute, isGeneratorRoute, type FieldRoute, type GeneratorRoute, type Route } from "./route-schema";

export interface CardOnScreen {
  id: string;
  line: string;
  kind: "idea" | "hook" | "script";
}

export type RouterIntent =
  | { kind: "run"; skill: GeneratorRoute; topic: string; anchor?: string; count?: number; cards?: string[] }
  | { kind: "chat"; ask: string };

export interface RouterPanel {
  question: string;
  header: string;
  options: Array<{ label: string; description: string; intent: RouterIntent }>;
  /** What text typed under "Other" means: the topic for this skill, or a new message through the router. */
  other: { kind: "topic"; skill: GeneratorRoute } | { kind: "route" };
}

export type Decision =
  | { kind: "chat" }
  | { kind: "run"; skill: GeneratorRoute; args: SkillToolArgs; alsoAnswer: boolean }
  | { kind: "field"; action: FieldRoute; prefill?: string }
  | { kind: "ask"; panel: RouterPanel };

export interface DecideInput {
  /** The router's answer; null when the call failed or timed out. */
  route: Route | null;
  /** A skill the creator already chose: a chip, a card button, a Try again, a panel answer. Always wins. */
  armed: GeneratorRoute | null;
  /** Stage B riders that came with the armed skill: a card button's exact line, a chip's pack. */
  armedAnchor?: string;
  armedCards?: string[];
  /** The creator's message, as typed. */
  rawAsk: string;
  cards: CardOnScreen[];
  /** A TikTok or Instagram video link found in the message (canonical), or null. */
  link: string | null;
  /** The creator's niche from the profile, or null. */
  niche: string | null;
  /** The creator's previous message in this chat, for an armed run with no topic. */
  lastUserText: string | null;
  /** The old regex guess (pre-router.ts guessSkill), consulted only when `route` is null. */
  fallbackGuess: GeneratorRoute | null;
}

export const RUN_AT = 0.8;
export const ASK_AT = 0.5;
const MAX_OPTIONS = 4;
const LABEL_CAP = 40;
const DESCRIPTION_CAP = 140;
const TOPIC_IN_QUESTION_CAP = 60;

const MAKE: Record<GeneratorRoute, string> = { ideas: "Make ideas", hooks: "Make hooks", script: "Write a script" };
const NOUN: Record<GeneratorRoute, string> = { ideas: "Ideas", hooks: "Hooks", script: "A script" };

/** Cut at a word boundary and add "…" when longer than `cap`. */
export function clip(text: string, cap: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= cap) return t;
  const cut = t.slice(0, cap - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > cap / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function argsFor(skill: GeneratorRoute, d: DecideInput): SkillToolArgs {
  const r = d.route;
  const card = r?.anchor ? d.cards.find((c) => c.id === r.anchor) : undefined;
  const anchor = d.armedAnchor ?? card?.line;
  const cards = d.armedCards?.length ? d.armedCards : r?.rewrite && d.cards.length > 0 ? d.cards.map((c) => c.line) : undefined;
  const topic = r?.topic ?? anchor ?? (d.armed ? (d.lastUserText ?? d.rawAsk) : null);
  const args: SkillToolArgs = {};
  if (topic) args.topic = topic;
  if (anchor && skill !== "ideas") args.anchor = anchor;
  if (skill === "hooks" && r?.count) args.count = r.count;
  if (cards) args.cards = cards;
  return args;
}

function runIntent(skill: GeneratorRoute, args: SkillToolArgs): RouterIntent {
  return {
    kind: "run",
    skill,
    topic: args.topic ?? args.anchor ?? "",
    ...(args.anchor ? { anchor: args.anchor } : {}),
    ...(args.count ? { count: args.count } : {}),
    ...(args.cards ? { cards: args.cards } : {}),
  };
}

function confirmPanel(skill: GeneratorRoute, args: SkillToolArgs, rawAsk: string): RouterPanel {
  const topic = clip(args.topic ?? args.anchor ?? "", TOPIC_IN_QUESTION_CAP);
  return {
    question: `${MAKE[skill]} about “${topic}”, or just answer?`,
    header: "Next step",
    options: [
      { label: MAKE[skill], description: clip(`Runs on “${topic}”.`, DESCRIPTION_CAP), intent: runIntent(skill, args) },
      { label: "Just answer", description: "Answer in the chat. Nothing runs.", intent: { kind: "chat", ask: rawAsk } },
    ],
    other: { kind: "route" },
  };
}

function pickCardPanel(skill: GeneratorRoute, cards: CardOnScreen[]): RouterPanel {
  return {
    question: `${NOUN[skill]} for which one?`,
    header: "Pick one",
    options: cards.slice(0, MAX_OPTIONS).map((c) => ({
      label: clip(c.line, LABEL_CAP),
      description: clip(c.line, DESCRIPTION_CAP),
      intent: { kind: "run", skill, topic: c.line, ...(skill !== "ideas" ? { anchor: c.line } : {}) },
    })),
    other: { kind: "topic", skill },
  };
}

function nichePanel(skill: GeneratorRoute, niche: string, rawAsk: string): RouterPanel {
  return {
    question: `${NOUN[skill]} about what?`,
    header: "Topic",
    options: [
      { label: clip(niche, LABEL_CAP), description: "Your niche, from your profile.", intent: { kind: "run", skill, topic: niche } },
      { label: "Just answer", description: "Answer in the chat. Nothing runs.", intent: { kind: "chat", ask: rawAsk } },
    ],
    other: { kind: "topic", skill },
  };
}

export function decideRoute(d: DecideInput): Decision {
  // Rule 1: a skill the creator already chose runs; the router only supplied its topic and count.
  if (d.armed) return { kind: "run", skill: d.armed, args: argsFor(d.armed, d), alsoAnswer: false };

  const r = d.route;
  if (!r) {
    // The router failed: the old guess may only ask, never run.
    if (d.fallbackGuess) {
      return { kind: "ask", panel: confirmPanel(d.fallbackGuess, { topic: d.rawAsk }, d.rawAsk) };
    }
    return { kind: "chat" };
  }
  // Rule 4.
  if (r.route === "chat" || r.confidence < ASK_AT) return { kind: "chat" };
  // Plan decision 3: the heavy skills get their prefilled field (one tap, never auto-spends).
  if (isFieldRoute(r.route)) {
    const prefill =
      r.route === "remix" || r.route === "test" ? d.link : r.route === "explore" ? r.topic : null;
    return { kind: "field", action: r.route, ...(prefill ? { prefill } : {}) };
  }
  if (!isGeneratorRoute(r.route)) return { kind: "chat" };
  const skill = r.route;
  let args = argsFor(skill, d);
  let hasSubject = !!(args.topic || args.anchor || args.cards?.length);
  // One card on screen and no subject: that card is the subject.
  if (!hasSubject && d.cards.length === 1) {
    const only = d.cards[0]!;
    args = { ...args, topic: only.line, ...(skill !== "ideas" ? { anchor: only.line } : {}) };
    hasSubject = true;
  }
  const missing = !hasSubject;
  // Rule 2.
  if (!missing && r.confidence >= RUN_AT) return { kind: "run", skill, args, alsoAnswer: r.also_answer };
  // Rule 3.
  if (!missing) return { kind: "ask", panel: confirmPanel(skill, args, d.rawAsk) };
  if (d.cards.length >= 2) return { kind: "ask", panel: pickCardPanel(skill, d.cards) };
  if (d.niche) return { kind: "ask", panel: nichePanel(skill, d.niche, d.rawAsk) };
  return { kind: "chat" };
}
```

Note on rule 3 vs `missing`: the router's own `missing: ["topic"]` is advisory; code decides "missing" from whether a subject exists after resolving the anchor and the pack. This is why the "uses the only card" test passes with `missing: ["topic"]`.

- [ ] **Step 6: Write `flags.ts` and the role**

```ts
// src/lib/tools/router/flags.ts
/** Part 2 flags (spec §6). Read at request time; unset = today's behaviour. */
export function isChatRouterEnabled(): boolean {
  return process.env.CHAT_ROUTER === "on";
}
export function isChatApifyToolsEnabled(): boolean {
  return process.env.CHAT_APIFY_TOOLS === "on";
}
```

In `src/lib/engine/qwen/roles.ts`, in the utility block after `utility`:

```ts
  router: { model: MODEL.flash, group: "utility", where: "tools/router/router.ts (one call per typed signed-in chat turn, CHAT_ROUTER)" },
```

In `docs/MODEL-POLICY.md`, add `router` to the utility roles list with: "qwen3.8-flash, thinking off, strict json_schema; one call per typed signed-in chat turn when CHAT_ROUTER=on".

- [ ] **Step 7: Run the tests and the guard**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/router src/lib/engine/qwen --testTimeout 30000`
Expected: PASS (roles.test.ts and model-allowlist.test.ts included).

- [ ] **Step 8: Commit**

```bash
git add src/lib/tools/router src/lib/engine/qwen/roles.ts docs/MODEL-POLICY.md
git commit -m "feat(router): route contract, decision rules, cards on screen (Part 2)"
```

---

### Task 2: The router call

**Files:**
- Create: `src/lib/tools/router/router.ts`
- Test: `src/lib/tools/router/__tests__/router.test.ts`

**Interfaces:**
- Consumes: `ROUTE_RESPONSE_FORMAT`, `parseRoute`, `Route`, `CardOnScreen`, `GeneratorRoute` (Task 1); `roleModel("router")`.
- Produces:
  - `ROUTER_SYSTEM: string`
  - `RouterContext { message: string; armed: GeneratorRoute | null; link: { platform: "tiktok" | "instagram" } | null; recent: Array<{ role: "user" | "assistant"; text: string }>; summary: string | null; cards: CardOnScreen[] }`
  - `buildRouterUserContent(ctx: RouterContext): string`
  - `RouterComplete = (params: Record<string, unknown>, signal: AbortSignal) => Promise<string>`
  - `routeTurn(ctx: RouterContext, deps?: { complete?: RouterComplete; timeoutMs?: number }): Promise<{ route: Route | null; ms: number; error?: string }>`
  - `ROUTER_TIMEOUT_MS = 2500`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/tools/router/__tests__/router.test.ts
import { describe, expect, it, vi } from "vitest";
import { buildRouterUserContent, routeTurn, ROUTER_SYSTEM, type RouterContext } from "@/lib/tools/router/router";

const ctx = (over: Partial<RouterContext> = {}): RouterContext => ({
  message: "5 hooks about meal prep", armed: null, link: null, recent: [], summary: null, cards: [], ...over,
});
const ok = JSON.stringify({
  route: "hooks", topic: "meal prep", count: 5, anchor: "", rewrite: false, source: "",
  also_answer: false, missing: [], confidence: 0.95,
});

describe("routeTurn", () => {
  it("sends one strict, thinking-off flash call and parses it", async () => {
    const complete = vi.fn(async () => ok);
    const out = await routeTurn(ctx(), { complete });
    expect(out.route).toMatchObject({ route: "hooks", count: 5 });
    const params = complete.mock.calls[0]![0] as Record<string, any>;
    expect(params.model).toBe("qwen3.8-flash");
    expect(params.enable_thinking).toBe(false);
    expect(params.temperature).toBe(0);
    expect(params.response_format.type).toBe("json_schema");
    expect(params.messages[0]).toEqual({ role: "system", content: ROUTER_SYSTEM });
    expect(params.messages[1].role).toBe("user");
  });
  it("returns null with the error on a bad answer, a throw and a timeout", async () => {
    expect((await routeTurn(ctx(), { complete: async () => "nope" })).route).toBeNull();
    const thrown = await routeTurn(ctx(), { complete: async () => { throw new Error("503"); } });
    expect(thrown).toMatchObject({ route: null, error: expect.stringContaining("503") });
    const slow = await routeTurn(ctx(), {
      timeoutMs: 20,
      complete: (_p, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))),
    });
    expect(slow).toMatchObject({ route: null, error: expect.stringContaining("timeout") });
  });
  it("keeps the system prompt byte-stable (cache prefix): nothing per-turn in it", () => {
    expect(ROUTER_SYSTEM).not.toMatch(/\$\{/);
    expect(ROUTER_SYSTEM.length).toBeGreaterThan(1500);
  });
});

describe("buildRouterUserContent", () => {
  it("names each section and trims long turns", () => {
    const text = buildRouterUserContent(ctx({
      armed: "script",
      link: { platform: "tiktok" },
      recent: [{ role: "user", text: "x".repeat(900) }, { role: "assistant", text: "ok" }],
      summary: "They film gym videos.",
      cards: [{ id: "c1", line: "Leg day myths", kind: "idea" }],
    }));
    expect(text).toContain("ARMED SKILL: script");
    expect(text).toContain("VIDEO LINK IN MESSAGE: yes (tiktok)");
    expect(text).toContain("SUMMARY: They film gym videos.");
    expect(text).toContain('c1 (idea): "Leg day myths"');
    expect(text).toContain("MESSAGE: 5 hooks about meal prep");
    expect(text).not.toContain("x".repeat(401));
  });
  it("says none for empty sections", () => {
    const text = buildRouterUserContent(ctx());
    expect(text).toContain("ARMED SKILL: none");
    expect(text).toContain("CARDS ON SCREEN: none");
    expect(text).toContain("RECENT TURNS: none");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/router/__tests__/router.test.ts --testTimeout 30000`
Expected: FAIL, module not found.

- [ ] **Step 3: Write `router.ts`**

```ts
// src/lib/tools/router/router.ts
/**
 * The router (spec §3): one qwen3.8-flash call, thinking off, strict json_schema, before the chat model runs.
 * The system prompt is byte-stable so the provider's implicit cache holds it (QWEN-CAPABILITIES.md: no cache
 * option, a fixed prefix); everything per-turn goes in the user message. It never answers the creator.
 * Failure, a bad answer or the 2.5 s timeout return route null: decide.ts then falls back (ask or chat).
 */
import { getQwenClient, QWEN_SEED } from "@/lib/engine/qwen/client";
import { roleModel } from "@/lib/engine/qwen/roles";
import { parseRoute, ROUTE_RESPONSE_FORMAT, type GeneratorRoute, type Route } from "./route-schema";
import type { CardOnScreen } from "./decide";

export const ROUTER_TIMEOUT_MS = 2500;
const TURN_CAP = 400;
const SUMMARY_CAP = 1200;
const MESSAGE_CAP = 2000;

export interface RouterContext {
  message: string;
  armed: GeneratorRoute | null;
  link: { platform: "tiktok" | "instagram" } | null;
  recent: Array<{ role: "user" | "assistant"; text: string }>;
  summary: string | null;
  cards: CardOnScreen[];
}

export type RouterComplete = (params: Record<string, unknown>, signal: AbortSignal) => Promise<string>;

export const ROUTER_SYSTEM = [
  "You route one message in Attila, a chat app for short-video creators (TikTok, Instagram Reels).",
  "You never answer the message. You decide what happens next and return JSON that fits the schema.",
  "",
  "ROUTES",
  '- "chat": a question, advice, an opinion, small talk, a question about the app, feedback, or anything that',
  "  is not a request to make one of the things below. Questions ABOUT hooks, ideas or scripts are chat:",
  '  "what makes a good hook?", "which of these hooks is best?", "why did this video work?", "should I post daily?".',
  '- "ideas": they want new content ideas, angles or concepts made.',
  '- "hooks": they want hook lines (opening lines) made or rewritten.',
  '- "script": they want a script, an outline or a full video plan written or rewritten.',
  '- "remix": they want one specific existing video rebuilt for them (usually a pasted link).',
  '- "test": they want their own finished video tested or scored against their audience.',
  '- "account": they want their own account read: what works on it, their strengths and weaknesses.',
  '- "explore": they want to find proven, viral or outlier videos in a niche or from a named creator.',
  "",
  "FIELDS",
  "- topic: what the content should be about, short (at most 12 words), in their words. When the message points",
  '  back ("this", "that one", "for it", "the second one"), take it from RECENT TURNS, SUMMARY or CARDS ON SCREEN.',
  '  "" when nothing gives one.',
  "- count: how many they asked for; 0 when they named no number.",
  '- anchor: the id of the card on screen the run should build on ("c2"), when the message points at one card',
  '  ("the second one", "the gym idea", "turn this hook into a script"); "" otherwise. Never write a card\'s text here.',
  "- rewrite: true when they ask to rewrite, tighten or punch up the cards already on screen, not to make new ones.",
  '- source: always "".',
  '- also_answer: true when the message ALSO asks a real question besides the request ("give me hooks about X, and',
  '  is X too saturated?"). False otherwise.',
  '- missing: what the route needs that nothing gives: "topic" (ideas, hooks or script with no subject anywhere),',
  '  "link" (remix with no video link), "video" (test with no video), "niche" (explore with no niche or creator).',
  "  [] when nothing is missing.",
  "- confidence: 0 to 1, how sure you are of the route. 0.9 or more for a plain request; 0.5 to 0.8 when it could",
  "  be a request or a question; below 0.5 when it is most likely chat.",
  "",
  "RULES",
  "- If ARMED SKILL is not none, route MUST be that skill; fill topic, count, anchor and rewrite from the context.",
  "- A message in another language is routed the same way; write topic in the message's language.",
  "- A request to make something always beats small talk around it.",
  "- When the creator only names a subject with no verb right after a turn that made cards, they want that run again",
  "  on the new subject: route to the skill that made the cards.",
  "",
  "EXAMPLES (message → answer)",
  '"5 hooks about meal prep for students" → {"route":"hooks","topic":"meal prep for students","count":5,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.97}',
  '"what makes a hook work in the first second?" → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.95}',
  '"which of these is strongest?" (cards on screen) → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.93}',
  '"turn the second one into a script" (c1, c2 on screen) → {"route":"script","topic":"","count":0,"anchor":"c2","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.94}',
  '"punch these up" (hooks on screen) → {"route":"hooks","topic":"","count":0,"anchor":"","rewrite":true,"source":"","also_answer":false,"missing":[],"confidence":0.9}',
  '"ideas for my bakery, and how often should I post?" → {"route":"ideas","topic":"my bakery","count":0,"anchor":"","rewrite":false,"source":"","also_answer":true,"missing":[],"confidence":0.9}',
  '"gib mir hooks über Krafttraining für Frauen" → {"route":"hooks","topic":"Krafttraining für Frauen","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.95}',
  '"hooks?" (nothing on screen, no recent subject) → {"route":"hooks","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":["topic"],"confidence":0.85}',
  '"can you remix this https://www.tiktok.com/@x/video/1" → {"route":"remix","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.96}',
  '"find viral skincare videos" → {"route":"explore","topic":"skincare","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.93}',
  '"why are my views down this month?" → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.8}',
  '"read my account" → {"route":"account","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.92}',
  '"maybe something about morning routines?" → {"route":"ideas","topic":"morning routines","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.6}',
  '"thanks!" → {"route":"chat","topic":"","count":0,"anchor":"","rewrite":false,"source":"","also_answer":false,"missing":[],"confidence":0.99}',
].join("\n");

const trim = (text: string, cap: number): string => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > cap ? `${t.slice(0, cap)}…` : t;
};

export function buildRouterUserContent(ctx: RouterContext): string {
  const recent = ctx.recent.length
    ? ctx.recent.map((t) => `${t.role}: ${trim(t.text, TURN_CAP)}`).join("\n")
    : "none";
  const cards = ctx.cards.length
    ? ctx.cards.map((c) => `${c.id} (${c.kind}): "${trim(c.line, 200)}"`).join("\n")
    : "none";
  return [
    `ARMED SKILL: ${ctx.armed ?? "none"}`,
    `VIDEO LINK IN MESSAGE: ${ctx.link ? `yes (${ctx.link.platform})` : "no"}`,
    `SUMMARY: ${ctx.summary ? trim(ctx.summary, SUMMARY_CAP) : "none"}`,
    `RECENT TURNS: ${recent === "none" ? "none" : `\n${recent}`}`,
    `CARDS ON SCREEN: ${cards === "none" ? "none" : `\n${cards}`}`,
    `MESSAGE: ${trim(ctx.message, MESSAGE_CAP)}`,
  ].join("\n");
}

const defaultComplete: RouterComplete = async (params, signal) => {
  const res = await getQwenClient().chat.completions.create(params as never, { signal });
  return (res as { choices?: Array<{ message?: { content?: string | null } }> }).choices?.[0]?.message?.content ?? "";
};

export async function routeTurn(
  ctx: RouterContext,
  deps: { complete?: RouterComplete; timeoutMs?: number } = {},
): Promise<{ route: Route | null; ms: number; error?: string }> {
  const started = Date.now();
  const complete = deps.complete ?? defaultComplete;
  const controller = new AbortController();
  const timeoutMs = deps.timeoutMs ?? ROUTER_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`router timeout after ${timeoutMs} ms`));
    }, timeoutMs);
    (timer as { unref?: () => void }).unref?.();
  });
  try {
    const raw = await Promise.race([
      complete(
        {
          model: roleModel("router"),
          messages: [
            { role: "system", content: ROUTER_SYSTEM },
            { role: "user", content: buildRouterUserContent(ctx) },
          ],
          response_format: ROUTE_RESPONSE_FORMAT,
          temperature: 0,
          seed: QWEN_SEED,
          max_tokens: 200,
          enable_thinking: false,
        },
        controller.signal,
      ),
      timeout,
    ]);
    const route = parseRoute(raw);
    return route ? { route, ms: Date.now() - started } : { route: null, ms: Date.now() - started, error: "unparseable route" };
  } catch (err) {
    return { route: null, ms: Date.now() - started, error: err instanceof Error ? err.message : String(err) };
  } finally {
    clearTimeout(timer);
  }
}
```

If `ROUTER_SYSTEM` lands under 1,500 characters the test fails on purpose: the examples are part of the contract. If the dash guard test in the repo scans string literals for em/en dashes, keep the prompt free of them (it is: the arrows are "→").

- [ ] **Step 4: Run it to see it pass**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/router --testTimeout 30000`
Expected: PASS.

- [ ] **Step 5: One live call to see the real shape** (costs a fraction of a cent)

Create `.scratch/part2/router-once.mts`:

```ts
import { routeTurn } from "@/lib/tools/router/router";
for (const message of ["5 hooks about meal prep for students", "what makes a hook work?", "hooks?"]) {
  const out = await routeTurn({ message, armed: null, link: null, recent: [], summary: null, cards: [] });
  console.log(JSON.stringify({ message, ms: out.ms, route: out.route, error: out.error }));
}
```

Run: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json .scratch/part2/router-once.mts`
Expected: three lines, routes `hooks` / `chat` / `hooks` with `missing: ["topic"]`, `ms` around 1,000. Paste the three lines into your report. If DashScope refuses the schema (a 400), report it with the error text and stop.

- [ ] **Step 6: Commit**

```bash
git add src/lib/tools/router/router.ts src/lib/tools/router/__tests__/router.test.ts
git commit -m "feat(router): one strict flash call decides the turn (Part 2)"
```

---

### Task 3: Router check against the bars (eval script + labelled set)

This task is a gate. The controller labels the real asks; the implementer writes the script and the edge cases, runs it, and iterates on `ROUTER_SYSTEM` only (never on the bars) until the bars hold or three prompt revisions have failed (then stop and report).

**Files:**
- Create: `scripts/router-eval.ts`, `scripts/router-eval/edge-cases.json`
- Read (gitignored, made by the controller before this task starts): `.scratch/part2/router-eval/real-asks.json`
- Modify (only if a bar fails): `src/lib/tools/router/router.ts` (`ROUTER_SYSTEM`)

**Interfaces:**
- Consumes: `routeTurn`, `RouterContext` (Task 2); `decideRoute`, `DecideInput` (Task 1).
- Produces: `scripts/router-eval.ts <cases.json>...` printing one JSON line per case and a summary block.

Case file shape (both files):

```ts
interface EvalCase {
  id: string;
  message: string;
  armed?: "ideas" | "hooks" | "script";
  recent?: Array<{ role: "user" | "assistant"; text: string }>;
  summary?: string;
  cards?: Array<{ id: string; line: string; kind: "idea" | "hook" | "script" }>;
  link?: "tiktok" | "instagram";
  niche?: string;
  /** The right route; "chat" marks a question that must never start a paid run. */
  expect: "chat" | "hooks" | "ideas" | "script" | "remix" | "test" | "account" | "explore";
  /** When the case is a real ambiguity: a panel is also right. */
  askOk?: boolean;
}
```

- [ ] **Step 1: Write `scripts/router-eval/edge-cases.json`** with at least 30 hand-written cases (never copied from a real user), covering: plain asks with counts for each generator; questions ABOUT hooks/ideas/scripts (expect chat); "make that one a script" / "the second idea" with `cards` (expect script/hooks with anchor); "rewrite these" with cards (expect hooks); mixed asks (`also_answer`); German, Spanish, Italian, French asks; "hooks?" with and without cards; a pasted TikTok and an Instagram link (remix); "test my video" (test); "read my account" (account); "find viral … videos" and "what is @x doing that works" (explore); small talk ("thanks", "lol"); app questions ("how do credits work?"); a subject-only follow-up after a hooks turn (`recent` + `cards`, expect hooks); armed cases (chip sentences like "Give me a few more hook options." with `armed: "hooks"`). Mark genuinely ambiguous ones with `askOk: true` (at most 6).

- [ ] **Step 2: Write `scripts/router-eval.ts`**

```ts
// scripts/router-eval.ts — the router's check before it ships (spec §3 bars). Real calls (qwen3.8-flash).
// Usage: node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/router-eval.ts <cases.json>...
import { readFileSync } from "node:fs";
import { routeTurn } from "@/lib/tools/router/router";
import { decideRoute } from "@/lib/tools/router/decide";
import { isGeneratorRoute } from "@/lib/tools/router/route-schema";

interface EvalCase {
  id: string; message: string; armed?: "ideas" | "hooks" | "script";
  recent?: Array<{ role: "user" | "assistant"; text: string }>; summary?: string;
  cards?: Array<{ id: string; line: string; kind: "idea" | "hook" | "script" }>;
  link?: "tiktok" | "instagram"; niche?: string; expect: string; askOk?: boolean;
}

const files = process.argv.slice(2);
if (files.length === 0) throw new Error("give one or more case files");
const cases: EvalCase[] = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as EvalCase[]);

const results: Array<{ c: EvalCase; route: string | null; decision: string; skill: string | null; ms: number; right: boolean; paidQuestion: boolean; asked: boolean }> = [];
const queue = [...cases];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const out = await routeTurn({
        message: c.message, armed: c.armed ?? null, link: c.link ? { platform: c.link } : null,
        recent: c.recent ?? [], summary: c.summary ?? null, cards: c.cards ?? [],
      });
      const d = decideRoute({
        route: out.route, armed: c.armed ?? null, rawAsk: c.message, cards: c.cards ?? [],
        link: c.link ? "https://example.invalid/video" : null, niche: c.niche ?? null,
        lastUserText: c.recent?.filter((t) => t.role === "user").at(-1)?.text ?? null, fallbackGuess: null,
      });
      const skill = d.kind === "run" ? d.skill : d.kind === "field" ? d.action : null;
      const asked = d.kind === "ask";
      const paidQuestion = c.expect === "chat" && d.kind === "run";
      const right =
        c.expect === "chat"
          ? d.kind === "chat"
          : skill === c.expect || (asked && (c.askOk === true || isGeneratorRoute(c.expect)) && out.route?.route === c.expect);
      results.push({ c, route: out.route?.route ?? null, decision: d.kind, skill, ms: out.ms, right, paidQuestion, asked });
      console.log(JSON.stringify({ id: c.id, expect: c.expect, route: out.route?.route ?? null, conf: out.route?.confidence ?? null, decision: d.kind, skill, ms: out.ms, right, error: out.error }));
    }
  }),
);

const skillCases = results.filter((r) => r.c.expect !== "chat");
const routedRight = skillCases.filter((r) => r.right).length / Math.max(1, skillCases.length);
const paidQuestions = results.filter((r) => r.paidQuestion).length;
const askRate = results.filter((r) => r.asked).length / Math.max(1, results.length);
const sorted = results.map((r) => r.ms).sort((a, b) => a - b);
const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
const summary = {
  cases: results.length,
  skillAsksRoutedRight: `${(routedRight * 100).toFixed(1)}% (bar ≥ 95%)`,
  questionsSentToPaidRun: `${paidQuestions} (bar 0)`,
  askBackRate: `${(askRate * 100).toFixed(1)}% (bar ≤ 15%)`,
  medianMs: `${median} (bar < 1200)`,
  pass: routedRight >= 0.95 && paidQuestions === 0 && askRate <= 0.15 && median < 1200,
  wrong: results.filter((r) => !r.right).map((r) => ({ id: r.c.id, expect: r.c.expect, got: r.skill ?? r.decision })),
};
console.log(JSON.stringify(summary, null, 2));
process.exitCode = summary.pass ? 0 : 1;
```

A routed ask-back on a real skill ask counts as right (the panel leads to the run) but counts toward the 15% ask rate; that is why both bars exist.

- [ ] **Step 3: Run it on both files**

Run: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json scripts/router-eval.ts scripts/router-eval/edge-cases.json .scratch/part2/router-eval/real-asks.json | tee .scratch/part2/router-eval/run-1.txt`
Expected: the summary block. ~80 flash calls, well under $0.05.

- [ ] **Step 4: If a bar fails**, read the `wrong` list, change `ROUTER_SYSTEM` (rules or examples; never add a real user's words as an example), run the router unit test, run Step 3 again into `run-2.txt`. At most three revisions. Never change `RUN_AT`/`ASK_AT` without saying so in the report with the numbers before and after.

- [ ] **Step 5: Commit** (the script, the edge cases, any prompt change; never `.scratch/`)

```bash
git add scripts/router-eval.ts scripts/router-eval/edge-cases.json src/lib/tools/router/router.ts
git commit -m "test(router): eval script + edge cases; router holds the spec bars"
```

Report: the summary block of the last run, the number of revisions, and every remaining wrong case.

---

### Task 4: The loop runs a routed decision (router mode)

**Files:**
- Modify: `src/lib/tools/chat-agent-loop.ts`
- Test: `src/lib/tools/__tests__/chat-agent-loop-router.test.ts` (new)

**Interfaces:**
- Consumes: `SkillToolArgs`, `SkillTool` (skill-dispatch.ts); `GeneratorRoute`, `FieldRoute` (Task 1).
- Produces (on `ChatAgentStreamInput`):
  ```ts
  /** CHAT_ROUTER: the chat model is offered no generator tool; replays keep their tool runs; no pins. */
  routerMode?: boolean;
  /** What the router decided this turn, executed by the loop as a synthesized tool call before round 1. */
  routed?:
    | { kind: "run"; skill: string; args: SkillToolArgs; alsoAnswer: boolean }
    | { kind: "field"; action: string; prefill?: string }
    | { kind: "ask"; block: unknown };
  ```
  and `ROUTED_CALL_ID = "route_1"` exported.

The changes, in order:

1. **Extract two closures from the round loop, behaviour unchanged.** Inside `runChatAgentStream`, move the body of the generator/analysis branch (from `const args = parseSkillArgs(call.args);` through the `catch` that pushes the error tool result) into
   `const runSkillCall = async (call: { id: string; name: string; args: string }, round: number, preset?: SkillToolArgs): Promise<"ok" | "stop">`
   where `preset` replaces `parseSkillArgs(call.args)` when given, and every `break` inside the moved code becomes `return "stop"`, every `continue` becomes `return "ok"`. The withheld-skill and unknown-skill branches stay where they are (before the call). In the round loop the branch becomes `if ((await runSkillCall(call, round)) === "stop") break;`.
   Likewise move the `request_input` servicing body into `const showInputField = (callId: string, action: unknown, rawValue: unknown): void` (it pushes the tool result itself). The round loop's branch parses `action`/`value` and calls it.
   Run the whole existing loop suite after this step alone (Step 3 below): it must stay green before anything else changes.

2. **Router mode tool set.** Add near the `tools` array:
   ```ts
   const routerMode = !!input.routerMode && !guardArtefacts;
   /** Under the router the chat model is offered no generator: the app runs those (spec §3). */
   const offeredSkills = routerMode ? skills.filter((s) => (s.primaryArg ?? "topic") !== "topic") : skills;
   ```
   Build `tools` from `offeredSkills` (not `skills`). `byName` stays built from `skills` (a routed call must find its generator). Pass `offeredSkills` to `toolUseDirective` and add a parameter `routerMode = false` (last), used below.

3. **The directive's router line.** In `toolUseDirective`, when `routerMode && generators.length === 0 && !withheldOnly`, `makeLine` is:
   ```ts
   "The app makes ideas, hooks and scripts, not you: when the creator asks for one, the app runs it before you " +
   "speak and its cards are shown to them, and you see it in this conversation as a tool call with its result. " +
   "You have no tool that makes them and you never write them yourself in prose: no hook lines, no idea list, no " +
   "script, not even one as an example. If they want one made and nothing ran this turn, say in one short line that " +
   "the buttons under your answer make it. " +
   (analysis.length > 0 ? /* the existing analysis sentence, unchanged */ : "")
   ```
   The `splitSkills(offeredSkills)` call already empties `generators` in router mode; keep the existing analysis sentence text by moving it into a small `analysisLine(analysis)` helper used by both branches.

4. **Replays keep their tool runs.** `boundNames` stays what is offered; add
   `const replayNames = routerMode ? new Set([...boundNames, ...skills.map((s) => s.name)]) : boundNames;`
   and pass `replayNames` to `replayPriorTurn`. (Probed 2026-12-10: DashScope accepts a replayed `tool_calls` naming a tool not in `tools`, on qwen3.8-flash and qwen4-max.)

5. **No pins in router mode.** `pinnedTool` and `proseCallTool` are `null` when `routerMode` (a pinned name not in `tools` is an API error).

6. **The routed call, before round 1.** After `messages` is built and before the `for (let round …)` loop:
   ```ts
   export const ROUTED_CALL_ID = "route_1"; // (top level, exported)
   let routedAlsoAnswer = false;
   if (routerMode && input.routed?.kind === "ask") {
     input.onBlock(input.routed.block);
     uiBlocks.push(input.routed.block);
     toolCalls.push({ name: "ask_user", ran: true, note: "router" });
     return { text: "", skillRuns, uiBlocks, toolCalls };
   }
   if (routerMode && input.routed?.kind === "run") {
     const skill = skills.find((s) => s.skillKey === input.routed!.skill);
     if (skill) {
       const call = { id: ROUTED_CALL_ID, name: skill.name, args: JSON.stringify(input.routed.args) };
       messages.push({ role: "assistant", content: null, tool_calls: [{ id: call.id, type: "function", function: { name: call.name, arguments: call.args } }] });
       routedAlsoAnswer = input.routed.alsoAnswer;
       await runSkillCall(call, 0, input.routed.args);
     }
   }
   if (routerMode && input.routed?.kind === "field") {
     messages.push({ role: "assistant", content: null, tool_calls: [{ id: ROUTED_CALL_ID, type: "function", function: { name: "request_input", arguments: JSON.stringify({ action: input.routed.action, ...(input.routed.prefill ? { value: input.routed.prefill } : {}) }) } }] });
     showInputField(ROUTED_CALL_ID, input.routed.action, input.routed.prefill);
   }
   ```
   `runSkillCall` with `round = 0` never takes the round-1 pin branch. A refused gate, a failed run or a stopped turn behave exactly as for a model call (the tool result tells the model; the closing round relays it). If the turn was stopped during the routed run (`deps.signal?.aborted`), return before round 1 with what streamed (same shape as the loop's normal end).

7. **`also_answer` in the closing round.** When `routedAlsoAnswer` is true, the routed run's tool result note gets one more sentence (append inside `runSkillCall` when `call.id === ROUTED_CALL_ID && routedAlsoAnswer`):
   `"The creator's message also asks a question. Answer it first in at most three sentences, then add one short line about the cards."`
   and the closing-text budgets use `ALSO_ANSWER_TEXT_CAP = 900` instead of `POST_TOOL_TEXT_CAP` (both the per-round `textCap` and the `closingLine` drop threshold) on that turn.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/tools/__tests__/chat-agent-loop-router.test.ts
/**
 * Router mode (Part 2): the chat model is offered no generator, a routed run is a synthesized tool call the loop
 * executes through its own gate/bill/write path, a routed field is the request_input field, a router panel ends
 * the turn with its block. The streamed model and the skill runner are the I/O boundaries and are scripted.
 */
import { describe, expect, it, vi } from "vitest";
import { runChatAgentStream, ROUTED_CALL_ID, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import type { SkillTool } from "@/lib/tools/skill-dispatch";

const hookBlock = { type: "hook-card", props: { hookLine: "I tried meal prep for 30 days" } };
const makeHooks = (): SkillTool => ({
  name: "generate_hooks",
  skillKey: "hooks",
  billable: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [hookBlock], warnings: [] })),
});
const read: SkillTool = {
  name: "read_concept", skillKey: "read", billable: "read", primaryArg: "draft",
  schema: { type: "function", function: { name: "read_concept", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
};
const text = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  const fn = vi.fn(async (_p: Record<string, unknown>) => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () { for (const c of chunks) yield c; })();
  });
  return fn as typeof fn & StreamingChatComplete;
}
const billing = () => ({ gate: vi.fn(async () => ({ allowed: true, tier: null })), bill: vi.fn(async () => {}) });
const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
  ask: "5 hooks about meal prep", context: { platform: "tiktok", profileRow: null, audience: null },
  systemPrompt: "sys", onToken: vi.fn(), onBlock: vi.fn(), routerMode: true, ...over,
});
const names = (p: Record<string, unknown>) => ((p.tools as { function?: { name?: string } }[]) ?? []).map((t) => t.function?.name);

describe("runChatAgentStream [router mode]", () => {
  it("offers no generator, keeps analysis skills and request_input, never pins", async () => {
    const stream = scripted([[text("Sure.")]]);
    await runChatAgentStream(input(), { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks(), read], billing: billing(), web: null });
    const p = stream.mock.calls[0]![0];
    expect(names(p)).not.toContain("generate_hooks");
    expect(names(p)).toContain("read_concept");
    expect(names(p)).toContain("request_input");
    expect(p.tool_choice).toBe("auto");
    expect(JSON.stringify(p.messages)).toContain("The app makes ideas, hooks and scripts");
  });

  it("runs a routed skill as a synthesized call: gate, write, bill, cards, then the closing round", async () => {
    const hooks = makeHooks();
    const bill = billing();
    const persistRun = vi.fn(async () => {});
    const onDispatch = vi.fn();
    const stream = scripted([[text("The meal prep one opens strongest.")]]);
    const res = await runChatAgentStream(
      input({ routed: { kind: "run", skill: "hooks", args: { topic: "meal prep", count: 5 }, alsoAnswer: false }, onDispatch }),
      { streamComplete: stream, model: "m", seed: 1, skills: [hooks], billing: bill, persistRun, web: null },
    );
    expect(hooks.run).toHaveBeenCalledWith({ topic: "meal prep", count: 5 }, expect.anything());
    expect(bill.gate).toHaveBeenCalledWith("hooks");
    expect(persistRun).toHaveBeenCalledTimes(1);
    expect(bill.bill).toHaveBeenCalledWith("hooks", null);
    expect(onDispatch).toHaveBeenCalledWith("hooks");
    expect(stream).toHaveBeenCalledTimes(1);
    const msgs = stream.mock.calls[0]![0].messages as Array<Record<string, any>>;
    const call = msgs.find((m) => m.tool_calls)!;
    expect(call.tool_calls[0]).toMatchObject({ id: ROUTED_CALL_ID, function: { name: "generate_hooks" } });
    expect(msgs.find((m) => m.role === "tool")!.tool_call_id).toBe(ROUTED_CALL_ID);
    expect(res.skillRuns).toHaveLength(1);
    expect(res.text).toBe("The meal prep one opens strongest.");
  });

  it("a refused gate runs nothing and the closing round relays it", async () => {
    const hooks = makeHooks();
    const bill = { gate: vi.fn(async () => ({ allowed: false, reason: "You've hit this week's limit." })), bill: vi.fn(async () => {}) };
    const stream = scripted([[text("You've hit this week's limit.")]]);
    await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [hooks], billing: bill, web: null });
    expect(hooks.run).not.toHaveBeenCalled();
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("this week's usage is used up");
  });

  it("also_answer asks for the answer first and allows 900 characters", async () => {
    const long = "a".repeat(800);
    const stream = scripted([[text(long)]]);
    const res = await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: true } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("also asks a question");
    expect(res.text).toBe(long);
  });

  it("a routed field shows the prefilled input-request and the model writes one line", async () => {
    const onBlock = vi.fn();
    const stream = scripted([[text("Paste it in the field.")]]);
    const res = await runChatAgentStream(
      input({ onBlock, routed: { kind: "field", action: "remix", prefill: "https://www.tiktok.com/@a/video/7000000000000000000" } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(onBlock).toHaveBeenCalledWith(expect.objectContaining({ type: "input-request", props: expect.objectContaining({ action: "remix" }) }));
    expect(res.uiBlocks).toHaveLength(1);
  });

  it("a router panel ends the turn with its block and no model call", async () => {
    const block = { type: "ask-user", props: { askId: "00000000-0000-4000-8000-000000000001" } };
    const stream = scripted([[text("never")]]);
    const res = await runChatAgentStream(input({ routed: { kind: "ask", block } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    expect(stream).not.toHaveBeenCalled();
    expect(res.uiBlocks).toEqual([block]);
    expect(res.text).toBe("");
  });

  it("replays a prior generator run as a tool exchange even though the generator is not offered", async () => {
    const stream = scripted([[text("ok")]]);
    await runChatAgentStream(input({
      priorTurns: [
        { role: "user", text: "hooks about gyms" },
        { role: "assistant", text: "Five are up.", toolRuns: [{ name: "generate_hooks", cards: 5, topic: "gyms", lines: ["Leg day lie"] }] },
      ],
    }), { streamComplete: stream, model: "m", seed: 1, skills: [makeHooks()], billing: billing(), web: null });
    const msgs = stream.mock.calls[0]![0].messages as Array<Record<string, any>>;
    expect(msgs.some((m) => m.tool_calls?.[0]?.function?.name === "generate_hooks")).toBe(true);
  });

  it("router mode is ignored on a sealed visitor's turn", async () => {
    const stream = scripted([[text("Making it needs a plan.")]]);
    await runChatAgentStream(input({ routed: { kind: "run", skill: "hooks", args: { topic: "x" }, alsoAnswer: false } }),
      { streamComplete: stream, model: "m", seed: 1, skills: [], sealedVisitor: true, web: null });
    expect(JSON.stringify(stream.mock.calls[0]![0].messages)).toContain("NO content-generation tools");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/__tests__/chat-agent-loop-router.test.ts --testTimeout 30000`
Expected: FAIL.

- [ ] **Step 3: Do change 1 (the two extractions) alone and run the existing loop suite**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/__tests__/chat-agent-loop --testTimeout 30000`
Expected: every existing `chat-agent-loop*.test.ts` passes, unchanged. Do not continue until it does.

- [ ] **Step 4: Do changes 2–7, then run the new test and the loop suite**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/__tests__/chat-agent-loop --testTimeout 30000`
Expected: all pass, the new file included.

- [ ] **Step 5: Type check**

Run: `pnpm tsc --noEmit` (if it reports `.next/types` errors, delete this worktree's `.next` and run it again).
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/tools/chat-agent-loop.ts src/lib/tools/__tests__/chat-agent-loop-router.test.ts
git commit -m "feat(chat-loop): router mode runs the routed decision as a synthesized call (Part 2)"
```

---

### Task 5: The `ask_user` tool, the `ask-user` block, answers and their replay

**Files:**
- Create: `src/lib/tools/ask-user.ts`
- Modify: `src/lib/tools/blocks.ts` (the block schema; markdown `answer`), `src/lib/tools/block-registry.ts`, `src/lib/tools/chat-agent-loop.ts` (bind + service `ask_user`; replay `askUser`), `src/lib/threads/chat-prior-turns.ts`
- Test: `src/lib/tools/__tests__/ask-user.test.ts`, `src/lib/tools/__tests__/chat-agent-loop-ask-user.test.ts`, additions to `src/lib/threads/__tests__/chat-prior-turns.test.ts` and `src/lib/tools/__tests__/block-registry.test.ts`

**Interfaces:**
- Consumes: `RouterPanel`, `RouterIntent`, `GeneratorRoute` (Task 1); `routerMode` (Task 4).
- Produces:
  ```ts
  // blocks.ts
  export const AskUserBlockSchema; export type AskUserBlock;   // type "ask-user"
  // markdown props gain: answer?: { askId: string; picks: AskPick[] }
  // ask-user.ts
  export interface AskQuestion { question: string; header: string; options: Array<{ label: string; description: string }>; multi: boolean }
  export interface AskPick { q: number; options: number[]; other?: string }
  export interface AskAnswer { askId: string; picks: AskPick[] }
  export const ASK_USER_TOOL;                                  // the chat model's tool schema
  export function parseAskUserArgs(raw: string): { ok: true; questions: AskQuestion[] } | { ok: false; error: string };
  export function askUserBlock(askId: string, questions: AskQuestion[], toolCallId: string): AskUserBlock; // origin "model"
  export function routerPanelBlock(askId: string, panel: RouterPanel): AskUserBlock;                      // origin "router"
  export function parseAskAnswer(raw: unknown): AskAnswer | null;
  export function findOpenAsk(messages: ReadonlyArray<{ role: string; blocks: ReadonlyArray<{ type: string; props: unknown }> }>, askId: string): AskUserBlock | null;
  export type ResolvedAnswer =
    | { kind: "model"; summary: Array<{ question: string; picked: string[]; other?: string }> }
    | { kind: "intent"; intent: RouterIntent }
    | { kind: "topic"; skill: GeneratorRoute; topic: string }
    | { kind: "route" };
  export function resolveAskAnswer(block: AskUserBlock, answer: AskAnswer): ResolvedAnswer | null;
  // chat-agent-loop.ts, on ChatAgentPriorTurn:
  askUser?: { toolCallId: string; questions: AskQuestion[]; answer: Array<{ question: string; picked: string[]; other?: string }> | null };
  ```

Block schema (in `blocks.ts`, near `InputRequestBlockSchema`):

```ts
// ─── ask-user ──────────────────────────────────────────────────────────────────
// The ask-back panel (spec 2026-12-10-router-askback-tools §4). `origin: "model"`: the chat model called ask_user;
// its `toolCallId` lets the next turn replay the call and the creator's answer as the tool result. `origin: "router"`:
// the router's own panel (decide.ts); `intents` hold what each option does and `other` what typed text means. Both are
// read back from the stored block by the server, never from a request body. Answered = a later user row whose
// markdown carries `answer.askId` (ask-answers.ts).
const AskOptionSchema = z.object({ label: z.string().min(1).max(40), description: z.string().max(200) });
const AskQuestionSchema = z.object({
  question: z.string().min(2).max(200),
  header: z.string().min(1).max(12),
  options: z.array(AskOptionSchema).min(2).max(4),
  multi: z.boolean(),
});
const RouterIntentSchema = z.union([
  z.object({
    kind: z.literal("run"),
    skill: z.enum(["ideas", "hooks", "script"]),
    topic: z.string().max(2000),
    anchor: z.string().max(5000).optional(),
    count: z.number().int().min(1).max(20).optional(),
    cards: z.array(z.string().max(CARD_LINE_CAP)).max(MAX_CARDS).optional(),
  }),
  z.object({ kind: z.literal("chat"), ask: z.string().max(2000) }),
]);
export const AskUserBlockSchema = z.object({
  type: z.literal("ask-user"),
  props: z.object({
    askId: z.string().uuid(),
    origin: z.enum(["model", "router"]),
    questions: z.array(AskQuestionSchema).min(1).max(3),
    toolCallId: z.string().max(200).optional(),
    intents: z.array(RouterIntentSchema).max(4).optional(),
    other: z
      .union([
        z.object({ kind: z.literal("topic"), skill: z.enum(["ideas", "hooks", "script"]) }),
        z.object({ kind: z.literal("route") }),
      ])
      .optional(),
  }),
});
export type AskUserBlock = z.infer<typeof AskUserBlockSchema>;
```

Markdown props (in `MarkdownBlockSchema`), after `chip`:

```ts
    // On a user row only (Part 2): the ask-back panel this message answers, and the picks. Read by the route
    // (which option ran) and the thread (the panel shows as answered). Absent on every other row.
    answer: z
      .object({
        askId: z.string().uuid(),
        picks: z
          .array(z.object({ q: z.number().int().min(0).max(2), options: z.array(z.number().int().min(0).max(3)).max(4), other: z.string().max(500).optional() }))
          .min(1)
          .max(3),
      })
      .optional(),
```

`ask-user.ts`:

```ts
// src/lib/tools/ask-user.ts
/**
 * ask_user: the chat model's question panel (spec §4), plus the router's own panels, plus the creator's answer.
 * The model writes the questions and options; code holds the limits (1–3 questions, header ≤ 12, 2–4 options,
 * a question ending "?") and adds nothing the model did not write except the UI's "Other". An answer is resolved
 * against the STORED block: what a router option runs is never taken from the request body.
 */
import { randomUUID } from "node:crypto";
import { AskUserBlockSchema, type AskUserBlock } from "@/lib/tools/blocks";
import type { RouterIntent, RouterPanel } from "@/lib/tools/router/decide";
import type { GeneratorRoute } from "@/lib/tools/router/route-schema";

export interface AskQuestion { question: string; header: string; options: Array<{ label: string; description: string }>; multi: boolean }
export interface AskPick { q: number; options: number[]; other?: string }
export interface AskAnswer { askId: string; picks: AskPick[] }

export const ASK_USER_TOOL = {
  type: "function",
  function: {
    name: "ask_user",
    description:
      "Show the creator a question panel with choices they answer in one tap (the app always adds an 'Other' " +
      "field). Use it only when their answer changes what happens next and nothing you have (their profile, the " +
      "chat summary, earlier turns) already answers it. One panel per turn. Put the option you recommend first. " +
      "After calling it, stop: write nothing more this turn.",
    parameters: {
      type: "object",
      properties: {
        questions: {
          type: "array",
          minItems: 1,
          maxItems: 3,
          items: {
            type: "object",
            properties: {
              question: { type: "string", description: "A full question that stands alone and ends with '?'." },
              header: { type: "string", description: "A chip label of at most 12 characters, e.g. 'Platform'." },
              options: {
                type: "array",
                minItems: 2,
                maxItems: 4,
                items: {
                  type: "object",
                  properties: {
                    label: { type: "string", description: "1 to 5 words." },
                    description: { type: "string", description: "One short sentence: what picking this means." },
                  },
                  required: ["label", "description"],
                },
              },
              multi: { type: "boolean", description: "True when several options can be picked together." },
            },
            required: ["question", "header", "options", "multi"],
          },
        },
      },
      required: ["questions"],
    },
  },
} as const;

const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

export function parseAskUserArgs(raw: string): { ok: true; questions: AskQuestion[] } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "{}");
  } catch {
    return { ok: false, error: "arguments are not valid JSON" };
  }
  const qs = (parsed as { questions?: unknown }).questions;
  if (!Array.isArray(qs) || qs.length < 1 || qs.length > 3) return { ok: false, error: "give 1 to 3 questions" };
  const questions: AskQuestion[] = [];
  for (const [i, q] of qs.entries()) {
    const question = clean((q as { question?: unknown }).question);
    const header = clean((q as { header?: unknown }).header);
    const opts = (q as { options?: unknown }).options;
    if (!question.endsWith("?") || question.length < 2 || question.length > 200) return { ok: false, error: `question ${i + 1} must be a full question ending with "?"` };
    if (!header || header.length > 12) return { ok: false, error: `question ${i + 1}: header must be 1 to 12 characters` };
    if (!Array.isArray(opts) || opts.length < 2 || opts.length > 4) return { ok: false, error: `question ${i + 1}: give 2 to 4 options` };
    const options = opts.map((o) => ({ label: clean((o as { label?: unknown }).label), description: clean((o as { description?: unknown }).description).slice(0, 200) }));
    if (options.some((o) => !o.label || o.label.length > 40)) return { ok: false, error: `question ${i + 1}: every option needs a short label (at most 40 characters)` };
    if (new Set(options.map((o) => o.label.toLowerCase())).size !== options.length) return { ok: false, error: `question ${i + 1}: option labels must differ` };
    if (options.some((o) => /^other$/i.test(o.label))) return { ok: false, error: `question ${i + 1}: do not add "Other", the app adds it` };
    questions.push({ question, header, options, multi: (q as { multi?: unknown }).multi === true });
  }
  return { ok: true, questions };
}

export function askUserBlock(askId: string, questions: AskQuestion[], toolCallId: string): AskUserBlock {
  return AskUserBlockSchema.parse({ type: "ask-user", props: { askId, origin: "model", questions, toolCallId } });
}

export function routerPanelBlock(askId: string, panel: RouterPanel): AskUserBlock {
  return AskUserBlockSchema.parse({
    type: "ask-user",
    props: {
      askId,
      origin: "router",
      questions: [{ question: panel.question, header: panel.header, options: panel.options.map(({ label, description }) => ({ label, description })), multi: false }],
      intents: panel.options.map((o) => o.intent),
      other: panel.other,
    },
  });
}

export const newAskId = (): string => randomUUID();

export function parseAskAnswer(raw: unknown): AskAnswer | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { askId?: unknown; picks?: unknown };
  if (typeof r.askId !== "string" || !/^[0-9a-f-]{36}$/i.test(r.askId)) return null;
  if (!Array.isArray(r.picks) || r.picks.length < 1 || r.picks.length > 3) return null;
  const picks: AskPick[] = [];
  for (const p of r.picks) {
    const q = (p as { q?: unknown }).q;
    const options = (p as { options?: unknown }).options;
    const other = (p as { other?: unknown }).other;
    if (typeof q !== "number" || !Number.isInteger(q) || q < 0 || q > 2) return null;
    if (!Array.isArray(options) || options.length > 4 || options.some((o) => typeof o !== "number" || !Number.isInteger(o) || o < 0 || o > 3)) return null;
    const otherText = typeof other === "string" ? other.trim().slice(0, 500) : "";
    if (options.length === 0 && !otherText) return null;
    picks.push({ q, options: [...new Set(options as number[])], ...(otherText ? { other: otherText } : {}) });
  }
  return { askId: r.askId, picks };
}

/** The thread's NEWEST ask-user block, if it has this id and no later user row answers it. */
export function findOpenAsk(
  messages: ReadonlyArray<{ role: string; blocks: ReadonlyArray<{ type: string; props: unknown }> }>,
  askId: string,
): AskUserBlock | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]!;
    for (const b of msg.blocks) {
      if (msg.role === "user" && b.type === "markdown" && (b.props as { answer?: { askId?: unknown } })?.answer?.askId === askId) return null;
      if (b.type === "ask-user") {
        const parsed = AskUserBlockSchema.safeParse(b);
        if (!parsed.success) return null;
        return parsed.data.props.askId === askId ? parsed.data : null;
      }
    }
  }
  return null;
}

export function resolveAskAnswer(block: AskUserBlock, answer: AskAnswer): ResolvedAnswer | null {
  const { questions } = block.props;
  for (const p of answer.picks) {
    const q = questions[p.q];
    if (!q) return null;
    if (p.options.some((o) => o >= q.options.length)) return null;
    if (!q.multi && p.options.length > 1) return null;
  }
  if (block.props.origin === "model") {
    return {
      kind: "model",
      summary: answer.picks.map((p) => ({
        question: questions[p.q]!.question,
        picked: p.options.map((o) => questions[p.q]!.options[o]!.label),
        ...(p.other ? { other: p.other } : {}),
      })),
    };
  }
  const pick = answer.picks.find((p) => p.q === 0);
  if (!pick) return null;
  if (pick.options.length === 1) {
    const intent = block.props.intents?.[pick.options[0]!];
    return intent ? { kind: "intent", intent: intent as RouterIntent } : null;
  }
  if (pick.other) {
    const other = block.props.other;
    if (other?.kind === "topic") return { kind: "topic", skill: other.skill as GeneratorRoute, topic: pick.other };
    return { kind: "route" };
  }
  return null;
}

export type ResolvedAnswer =
  | { kind: "model"; summary: Array<{ question: string; picked: string[]; other?: string }> }
  | { kind: "intent"; intent: RouterIntent }
  | { kind: "topic"; skill: GeneratorRoute; topic: string }
  | { kind: "route" };
```

(`randomUUID` from `node:crypto`: this module is server-only; it is imported by the loop and the route only. The client gets types from `blocks.ts`.)

Loop changes (`chat-agent-loop.ts`):
- Bind `ASK_USER_TOOL` when `routerMode` (Task 4) is true: add `...(routerMode ? [ASK_USER_TOOL] : [])` to `tools`.
- Directive: when `routerMode`, append `" ASKING BACK: call ask_user only when the answer changes what happens next and nothing you have answers it; one panel per turn; put the option you recommend first; after calling it, stop."`.
- Service it in the call loop, before the skill lookup:
  ```ts
  if (routerMode && call.name === "ask_user") {
    if (askedThisTurn) {
      toolCalls.push({ name: "ask_user", ran: false, note: "second panel" });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ error: "one panel per turn: it is already on screen" }) });
      continue;
    }
    const parsed = parseAskUserArgs(call.args);
    if (!parsed.ok) {
      askFailures++;
      toolCalls.push({ name: "ask_user", ran: false, note: "invalid" });
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({
        error: parsed.error,
        note: askFailures === 1 ? "fix exactly that and call ask_user once more, or ask in words" : "do not call ask_user again this turn; ask in one short sentence instead",
      }) });
      continue;
    }
    const block = askUserBlock(newAskId(), parsed.questions, call.id);
    input.onBlock(block);
    uiBlocks.push(block);
    askedThisTurn = true;
    toolCalls.push({ name: "ask_user", ran: true });
    messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ shown: "question panel", note: "the creator is answering the panel; write nothing more this turn" }) });
    continue;
  }
  ```
  with `let askedThisTurn = false; let askFailures = 0;` next to `emitCardFailures`, and after the call loop of each round: `if (askedThisTurn) break;`.
- `ChatAgentPriorTurn` gains `askUser` (the interface above). `replayPriorTurn`: when `turn.role === "assistant" && turn.askUser`, the assistant message gets `tool_calls: [{ id: askUser.toolCallId, type: "function", function: { name: "ask_user", arguments: JSON.stringify({ questions: askUser.questions }) } }]` (content = the turn's text or null), followed by `{ role: "tool", tool_call_id: askUser.toolCallId, content: JSON.stringify(askUser.answer ? { answered: true, answers: askUser.answer } : { answered: false, note: "the creator did not answer the panel; their next message came instead" }) }`. A turn with both `toolRuns` and `askUser` is replayed runs first, then the ask (ask is always last in a turn).

`chat-prior-turns.ts`:
- While walking messages: an `ask-user` block with `origin: "model"` in an assistant message sets `pendingAsk = { toolCallId, questions, askId }`. The next assistant markdown turn pushed carries `askUser` (answer filled below); if a user markdown comes first, flush `pendingAsk` as its own assistant turn `{ role: "assistant", text: "", askUser }` before the user turn.
- A user markdown with `props.answer` fills the answer of the turn whose `askId` matches (look back in `turns`), as `[{ question, picked: labels, other? }]` (the same mapping as `resolveAskAnswer`'s model branch; reuse it).
- Router-origin blocks are not replayed (the creator's message after it carries what they picked).
- `NON_RECORD_BLOCKS` (on-screen.ts): add `"ask-user"` so it is never a record line.

- [ ] **Step 1: Write the failing tests**

`src/lib/tools/__tests__/ask-user.test.ts`: test `parseAskUserArgs` (valid 1 and 3 questions; refuses 0 and 4 questions, a header of 13 characters, a question without "?", 1 and 5 options, duplicate labels, an "Other" option, bad JSON); `askUserBlock` and `routerPanelBlock` validate through `validateBlock` (block-registry) and keep `intents` in option order; `parseAskAnswer` (accepts `{askId, picks:[{q:0,options:[1]}]}`, refuses a non-uuid id, q 3, option 4, empty picks, empty options with no other, trims `other` to 500); `findOpenAsk` (finds the newest block, null for another id, null once a later user row answers it, null when a newer ask exists); `resolveAskAnswer` (model branch maps labels; router branch returns the stored intent for option 0 and 1; `other` with `{kind:"topic"}` gives `{kind:"topic", topic}`; with `{kind:"route"}` gives `{kind:"route"}`; two options on a single-choice question → null; an out-of-range option → null).

Use these fixtures:

```ts
const ID = "11111111-1111-4111-8111-111111111111";
const panel = {
  question: "Make hooks about “meal prep”, or just answer?", header: "Next step",
  options: [
    { label: "Make hooks", description: "Runs on “meal prep”.", intent: { kind: "run" as const, skill: "hooks" as const, topic: "meal prep" } },
    { label: "Just answer", description: "Answer in the chat. Nothing runs.", intent: { kind: "chat" as const, ask: "hooks about meal prep?" } },
  ],
  other: { kind: "route" as const },
};
const modelArgs = JSON.stringify({ questions: [{ question: "Which platform is this for?", header: "Platform", multi: false,
  options: [{ label: "TikTok", description: "Vertical, sound on." }, { label: "Instagram", description: "Reels." }] }] });
```

`src/lib/tools/__tests__/chat-agent-loop-ask-user.test.ts` (scripted stream as in Task 4): a round calling `ask_user` with `modelArgs` emits one `ask-user` block (origin model, `toolCallId` = the call id), returns it in `uiBlocks`, and the loop makes no further round (`stream` called once); an invalid call gets the error tool result and the next round runs; a second `ask_user` in the same round gets "one panel per turn"; `ask_user` is not offered when `routerMode` is off; a prior turn with `askUser` and an answer replays as `tool_calls[0].function.name === "ask_user"` followed by a tool message containing `"answered":true`.

`chat-prior-turns.test.ts` additions: a thread `[user "plan my week", assistant [ask-user(model, toolCallId "c1")], assistant [markdown "Quick question first."], user markdown {text: "TikTok", answer: {askId, picks:[{q:0, options:[0]}]}}]` yields an assistant turn with `askUser.answer[0].picked = ["TikTok"]`; a router-origin ask produces no `askUser`; an unanswered model ask followed by a typed message yields `askUser.answer === null`.

`block-registry.test.ts`: `ask-user` validates; a 13-character header and 5 options do not; a markdown block with `answer` keeps it through `validateBlock`.

- [ ] **Step 2: Run them to see them fail**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/__tests__/ask-user.test.ts src/lib/tools/__tests__/chat-agent-loop-ask-user.test.ts src/lib/threads/__tests__/chat-prior-turns.test.ts src/lib/tools/__tests__/block-registry.test.ts --testTimeout 30000`
Expected: FAIL.

- [ ] **Step 3: Implement** the block schemas, `ask-user.ts`, the loop changes and the prior-turn changes as written above.

- [ ] **Step 4: Run the tests and the neighbours**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools src/lib/threads --testTimeout 30000`
Expected: PASS.

- [ ] **Step 5: Type check** (`pnpm tsc --noEmit`), then commit

```bash
git add src/lib/tools/ask-user.ts src/lib/tools/blocks.ts src/lib/tools/block-registry.ts src/lib/tools/on-screen.ts src/lib/tools/chat-agent-loop.ts src/lib/threads/chat-prior-turns.ts src/lib/tools/__tests__ src/lib/threads/__tests__
git commit -m "feat(chat): ask_user panel tool, ask-user block, answers replayed to the model (Part 2)"
```

---

### Task 6: The chat route under `CHAT_ROUTER`

**Files:**
- Modify: `src/app/api/tools/chat/route.ts`
- Test: `src/app/api/tools/chat/__tests__/route-router.test.ts` (new; import `./turn-harness` first, as the other route tests do)

**Interfaces:**
- Consumes: `isChatRouterEnabled`, `routeTurn`, `RouterContext`, `decideRoute`, `cardsOnScreen`, `isGeneratorRoute` (Tasks 1–2); `routerMode`, `routed` (Task 4); `parseAskAnswer`, `findOpenAsk`, `resolveAskAnswer`, `routerPanelBlock`, `newAskId` (Task 5); `guessSkill` (pre-router.ts); `parseVideoLink`; `creatorNiche` (`src/lib/kc/profile-role-map.ts`).
- Produces: the request body accepts `answer?: { askId, picks }`; under the flag, the SSE stream sends `predispatch {skill, certain:true}` for a routed run and no regex hint; the log line `chat route` per turn.

The route changes, in order (all inside `if (routerOn)`, so flag off is byte-identical):

1. Body type gains `answer?: unknown`. After `(6c)`:
   ```ts
   // ── (6d) Part 2: the router ──
   const routerOn = isChatRouterEnabled() && agentPath && !isSealedVisitor(user);
   const askAnswer = routerOn && openThread ? parseAskAnswer(body.answer) : null;
   const openAsk = askAnswer ? findOpenAsk(pathMessages, askAnswer.askId) : null;
   const answered = openAsk && askAnswer ? resolveAskAnswer(openAsk, askAnswer) : null;
   ```
   An answer that does not resolve (stale panel, wrong indices) is treated as a typed message (logged `chat ask answer ignored`).
2. Derive the armed skill and the decision inputs:
   ```ts
   const armedFromAnswer = answered?.kind === "intent" && answered.intent.kind === "run" ? answered.intent : null;
   const armed = rawSkill && isGeneratorRoute(rawSkill) ? rawSkill : armedFromAnswer?.skill ?? (answered?.kind === "topic" ? answered.skill : null);
   const link = parseVideoLink(rawAsk);
   const cards = cardsOnScreen(pathMessages);
   const lastUserText = [...priorTurns].reverse().find((t) => t.role === "user")?.text ?? null;
   ```
3. Start the router early (plan decision 11), skipping it when the answer already decides:
   ```ts
   const skipRouter = !routerOn || deliveredSkills.length > 0 || answered?.kind === "model" || answered?.kind === "intent" || answered?.kind === "topic";
   const routerPromise = skipRouter ? Promise.resolve({ route: null, ms: 0 }) : routeTurn({
     message: rawAsk, armed, link: link ? { platform: link.platform } : null,
     recent: priorTurns.filter((t) => t.text.trim()).slice(-4).map((t) => ({ role: t.role, text: t.text })),
     summary: chatWindow?.summary ?? null, cards,
   });
   ```
   Place this before `(7)` so it overlaps the question write. Make sure the promise never rejects (routeTurn never throws).
4. Persist the answer on the user row: when `askAnswer && openAsk && answered`, the user markdown block carries `answer: askAnswer` (spread next to `chipRider(...)` in both insert sites).
5. Inside `work`, in `(8a-0)`, when `routerOn` replace the predispatch block, the three pins, the count hint and the prose-call pin with:
   ```ts
   const routed = await routerPromise;
   const decision: Decision =
     deliveredSkills.length > 0 || answered?.kind === "model" ? { kind: "chat" }
     : answered?.kind === "intent" && answered.intent.kind === "chat" ? { kind: "chat" }
     : answered?.kind === "topic" ? { kind: "run", skill: answered.skill, args: { topic: answered.topic }, alsoAnswer: false }
     : decideRoute({
         route: routed.route, armed,
         armedAnchor: armedFromAnswer?.anchor ?? rawAnchor, armedCards: armedFromAnswer?.cards ?? rawCards,
         rawAsk, cards, link: link?.canonicalUrl ?? null, niche: creatorNiche(profileRow) ?? null,
         lastUserText, fallbackGuess: (() => { const g = guessSkill(rawAsk); return g && isGeneratorRoute(g) ? g : null; })(),
       });
   // A panel option's own topic/count wins over the router's re-read (the creator picked exactly that).
   const finalDecision: Decision = armedFromAnswer && decision.kind === "run"
     ? { ...decision, args: { ...decision.args, topic: armedFromAnswer.topic || decision.args.topic, ...(armedFromAnswer.count ? { count: armedFromAnswer.count } : {}) } }
     : decision;
   log.info("chat route", { turnId, route: routed.route?.route ?? null, confidence: routed.route?.confidence ?? null, ms: routed.ms, error: routed.error, decision: finalDecision.kind, skill: finalDecision.kind === "run" ? finalDecision.skill : finalDecision.kind === "field" ? finalDecision.action : null });
   if (finalDecision.kind === "run") send("predispatch", { skill: finalDecision.skill, certain: true });
   ```
   The bundle's ask: when `answered?.kind === "intent" && answered.intent.kind === "chat"`, use `answered.intent.ask` instead of `rawAsk` in `assembleBundle` (the creator tapped "Just answer" on their earlier question). `currentAsk` stays `rawAsk`.
   For `answered?.kind === "model"`, set the answer on the matching prior turn before the loop: `priorTurns` is replaced by a copy where the assistant turn whose `askUser.toolCallId === openAsk.props.toolCallId` gets `askUser.answer = answered.summary`.
6. The loop input under `routerOn`: `routerMode: true`, `routed` from `finalDecision` (`run` → `{kind:"run", skill, args, alsoAnswer}`; `field` → `{kind:"field", action, prefill}`; `ask` → `{kind:"ask", block: routerPanelBlock(newAskId(), panel)}`; `chat` → omitted), and none of `forceSkill`, `proseCallPin`, `forceAnchor`, `forceCards` (they are folded into `routed.args`). Deps unchanged (the full `SKILL_TOOLS`, billing, persistRun).
7. Nothing else in the route changes: the persistence of `uiBlocks`, text and steps already covers a panel-only turn (text empty → steps on the blocks row).

- [ ] **Step 1: Write the failing route tests** in `route-router.test.ts`, using the harness the other route tests use (read `turn-harness.ts` and `route-repeat-ask.test.ts` first; mock `@/lib/tools/router/router` with `vi.mock` so `routeTurn` returns a scripted route). Cases:
  - flag unset: `routeTurn` is never called and the request to the model carries the generator tools (today).
  - flag on, router says hooks 0.95 with topic: `predispatch {skill:"hooks", certain:true}` is sent, the hooks runner gets `{topic}`, the model's request has no `generate_hooks` tool.
  - flag on, router says chat: no predispatch, no run, the model answers.
  - flag on, router 0.6: the stream carries one `block` frame of type `ask-user` (origin router) and no model call; the blocks row is written.
  - flag on, answer to that panel option 0 (body `answer`): no router call, the hooks run gets the stored topic; the user row stores `answer`.
  - flag on, answer option 1 ("Just answer"): no run; the bundle sent to the model contains the stored original ask.
  - flag on, an answer naming an unknown askId: treated as a typed message (router called).
  - flag on, a sealed visitor: no router call (today's path).
  - flag on, a chip (`skill: "script"`, `anchor`): no panel, a run with the anchor; the router is called with `armed: "script"`.
  - flag on, router throws/returns null with `guessSkill` hit: a panel; with no hit: chat.

- [ ] **Step 2: Run them to see them fail**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/app/api/tools/chat/__tests__/route-router.test.ts --testTimeout 30000`
Expected: FAIL.

- [ ] **Step 3: Implement** the seven changes.

- [ ] **Step 4: Run the whole chat route folder and the loop**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/app/api/tools/chat src/lib/tools --testTimeout 30000`
Expected: PASS (every existing route test unchanged: the flag is off there).

- [ ] **Step 5: Type check** (`pnpm tsc --noEmit`), then commit

```bash
git add src/app/api/tools/chat/route.ts src/app/api/tools/chat/__tests__/route-router.test.ts
git commit -m "feat(chat-route): CHAT_ROUTER routes each typed turn; panel answers resolve server-side (Part 2)"
```

---

### Task 7: The ask-back panel in the thread (UI)

Coordinate first: the controller has messaged the UI session ("Script and remix skill cards") about these files. Read its reply in the controller's brief before editing `composer.tsx`; if it reports an edit in flight there, change only the lines named below.

**Files:**
- Create: `src/components/thread-next/ask-panel.tsx`, `src/lib/thread-next/ask-answers.ts`
- Modify: `src/lib/thread-next/answer-parts.ts` (part kind `ask`), `src/components/thread-next/thread-turn-next.tsx` (render it), `src/components/thread/message-blocks.tsx` (old look: render the same panel), `src/lib/followup-context.ts` (`opts.answer`), `src/components/app/home/composer.tsx` (`sendChatFollowup` forwards `answer`), `src/hooks/queries/use-chat-stream.ts` (`start` opts + body `answer`), `src/components/thread/persisted-thread-stream.tsx` (provide the answers context), `src/app/(app)/dev/answers/dev-answers.tsx` (states `ask1`, `ask3`, `askr`, `askd`)
- Test: `src/lib/thread-next/__tests__/ask-answers.test.ts`, `src/components/thread-next/__tests__/ask-panel.test.tsx`, additions to the answer-parts test

**Interfaces:**
- Consumes: `AskUserBlock` (blocks.ts), `AskPick`, `AskAnswer` types (import from `@/lib/tools/ask-user` is server-only: put the two types in `blocks.ts` next to the schema as `export type AskPickProps = …` and re-export them from `ask-user.ts`, so client code imports types from `blocks.ts` only).
- Produces:
  - `answeredAsks(messages: ReadonlyArray<{ role: string; blocks: ReadonlyArray<{ type: string; props: unknown }> }>): Map<string, { text: string; picks: AskPickProps[] }>`
  - `latestOpenAskId(messages): string | null` (the newest ask-user block with no answer and no user row after it)
  - `AskAnswersContext` (`{ answered: Map<…>; openAskId: string | null }`)
  - `<AskPanel block={…} />` (reads the context and `useFollowupHandler()`)
  - `FollowupHandler` opts: `answer?: { askId: string; picks: AskPickProps[] }`

What the panel does (reference: Claude's own question panel; owner 2026-12-10: phone like the Claude iOS app, desktop like the Claude desktop app):
- **Open** (its `askId` is `openAskId`): a card at the end of the turn, right above the composer, entering with a 150 ms fade and 8 px rise (none under `prefers-reduced-motion`), scrolled into view on mount. With 2 or 3 questions, a row of header chips (`1 Platform`, `2 Length`) shows which question is up; one question shows its header chip alone. The question in the body text style, medium weight. Options as rows (whole row is the button, ≥ 44 px tall on touch): a number key badge (1–4), the label (medium), the description below in the muted text style. Single choice: tapping a row picks it and moves to the next question (or arms Submit on the last). Multi: rows toggle with a check mark. A last row "Other" opens a one-line text field in place. Footer: "Skip" (ghost; collapses the panel locally to "Skipped", focuses the composer; not saved) and "Submit" (primary; enabled when every question has a pick or Other text). Keys: 1–4 pick, Enter submits when ready, Escape skips. `role="group"` with `aria-labelledby` on the question; options are `button`s with `aria-pressed`.
- **Submit** calls the follow-up handler with the visible text and `{ answer: { askId, picks } }`. The visible text is the picked label (one question) or one line per question `Header: label, label` (several); Other text is used as typed.
- **Answered** (in `answered`): one quiet line in the turn: `<header>: <answer text>` in the muted style, no card.
- **Not open, not answered** (a newer message came instead): the question in one muted line, "Not answered".
- Visual: build it from the same surfaces, rings, radii and type classes as `thread-field.tsx` (the composer field) and `followup-chips.tsx` (do not invent new tokens); light and dark skins both.

- [ ] **Step 1: Write the failing tests**

`ask-answers.test.ts`: `answeredAsks` maps an answer row to its askId with the row's text; `latestOpenAskId` is the newest unanswered ask, null once answered, null when a user row came after it without an answer.

`ask-panel.test.tsx` (Testing Library, jsdom): renders one question with options and "Other"; clicking option 2 then Submit calls the handler with `("Instagram", undefined, { answer: { askId, picks: [{ q: 0, options: [1] }] } })`; the keyboard: pressing "1" picks option 1, Enter submits; Other text submits `{ q: 0, options: [], other: "YouTube" }` with visible text "YouTube"; a three-question panel walks the questions and sends one line per question; an answered panel renders the one-line record and no buttons; Skip hides the options. Mock the context and `useFollowupHandler` at the module boundary.

answer-parts: a turn whose blocks hold an `ask-user` yields one `{ kind: "ask", index, block }` part, after the text part.

- [ ] **Step 2: Run them to see them fail**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/thread-next src/components/thread-next/__tests__/ask-panel.test.tsx --testTimeout 30000`
Expected: FAIL.

- [ ] **Step 3: Implement** the helpers, the part kind, the panel, the context provider in `persisted-thread-stream.tsx` (computed from the messages it already holds), the `thread-turn-next.tsx` case, the old-look `message-blocks.tsx` case, and the send path: `FollowupHandler` opts + `sendChatFollowup` passes `opts.answer` to `chat.start(t, platform, undefined, { answer })`; `use-chat-stream.ts` `start` opts gain `answer?: { askId: string; picks: … }` and the body spreads `...(opts?.answer ? { answer: opts.answer } : {})`. A live turn (streamed, not yet reloaded) shows its panel open too: the live turn's blocks go through the same `partsOf`, and `openAskId` falls back to the live block's id while the stream is the last turn.

- [ ] **Step 4: Dev states** in `dev-answers.tsx`: `ask1` (one question, model, open), `ask3` (three questions, the second multi, open), `askr` (router confirm panel, open), `askd` (answered record). Fixture text is invented, never a real user's.

- [ ] **Step 5: Run the tests, type check, lint the touched files**

Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/thread-next src/components/thread-next src/components/thread src/lib/tools --testTimeout 30000 && pnpm tsc --noEmit && pnpm eslint src/components/thread-next/ask-panel.tsx src/lib/thread-next/ask-answers.ts`
Expected: PASS, no type errors, no new lint errors.

- [ ] **Step 6: Real captures (required before this task is done).** Start the dev server bound to 127.0.0.1 inside one command (it stops when the command ends), sign in as the e2e user, and shoot `/dev/answers?state=ask1`, `ask3`, `askr`, `askd` at 390×844 and 1440×900, dark and light, into `.scratch/part2/captures/`. Use `chromium.launch({ channel: "chromium" })`, one browser context per viewport. Look at every capture and fix what is off (alignment, wrapping, tap size, contrast) before reporting. List the capture paths in the report.

- [ ] **Step 7: Commit**

```bash
git add src/components/thread-next/ask-panel.tsx src/lib/thread-next src/components/thread-next src/components/thread/message-blocks.tsx src/components/thread/persisted-thread-stream.tsx src/lib/followup-context.ts src/components/app/home/composer.tsx src/hooks/queries/use-chat-stream.ts "src/app/(app)/dev/answers/dev-answers.tsx" src/lib/tools/blocks.ts src/lib/tools/ask-user.ts
git commit -m "feat(thread): Claude-style ask-back panel; answers sent as a structured reply (Part 2)"
```

---

### Task 8: Live tools plumbing: the daily cap, the flag, the step kinds

**Files:**
- Create: `supabase/migrations/20261211090000_chat_live_tool_cap.sql`, `src/lib/tools/live-tools/cap.ts`, `src/lib/tools/live-tools/schemas.ts`, `src/lib/tools/live-tools/index.ts`
- Modify: `src/lib/tools/chat-agent-loop.ts` (bind + service the three tools), `src/app/api/tools/chat/route.ts` (pass `liveTools: isChatApifyToolsEnabled() && !isSealedVisitor(user)`), `src/lib/tools/chat-steps.ts`, `src/lib/run-steps/derive.ts`, `src/lib/thread-next/step-words.ts`, `docs/ENV.md`
- Test: `src/lib/tools/live-tools/__tests__/cap.test.ts`, `src/lib/tools/__tests__/chat-agent-loop-live-tools.test.ts`, additions to the step/derive tests

**Interfaces:**
- Produces:
  ```ts
  // cap.ts
  export const LIVE_CALLS_PER_DAY = 20;
  export type CapClaim = "ok" | "paused";
  export async function claimLiveCall(deps?: { rpc?: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> }): Promise<CapClaim>;
  // schemas.ts
  export const READ_VIDEO_TOOL, FIND_VIDEOS_TOOL, READ_CREATOR_TOOL; export const LIVE_TOOL_NAMES: ReadonlySet<string>;
  // index.ts
  export type LiveToolName = "read_video" | "find_videos" | "read_creator";
  export type LiveToolResult = { ok: true; result: Record<string, unknown>; blocks?: unknown[] } | { ok: false; error: string; tell_the_creator?: string };
  export interface LiveToolContext { platform: "tiktok" | "instagram" | "youtube"; niche: string | null; signal?: AbortSignal }
  export type LiveToolRunner = (name: LiveToolName, args: Record<string, unknown>, ctx: LiveToolContext) => Promise<LiveToolResult>;
  export const runLiveTool: LiveToolRunner;   // claims the cap, tags usage, dispatches to the tool module
  // chat-agent-loop.ts
  input.liveTools?: boolean;  deps.live?: LiveToolRunner | null;
  // chat-steps.ts: StepKind gains "video" | "find" | "creator"
  ```

The migration:

```sql
-- Part 2 (spec 2026-12-10-router-askback-tools §5): the chat's live tools (read_video, find_videos, read_creator)
-- spend the Apify free plan. A hard cap across the platform, per UTC day; the call that would be the 21st is refused.
-- Service role only (no policies): the chat route claims through claim_chat_live_call.
create table if not exists public.chat_live_tool_calls (
  day date primary key,
  calls integer not null default 0 check (calls >= 0)
);
alter table public.chat_live_tool_calls enable row level security;

create or replace function public.claim_chat_live_call(p_cap integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_calls integer;
begin
  insert into public.chat_live_tool_calls as t (day, calls)
  values ((now() at time zone 'utc')::date, 1)
  on conflict (day) do update set calls = t.calls + 1
    where t.calls < p_cap
  returning t.calls into v_calls;
  return v_calls is not null;
end;
$$;

revoke all on function public.claim_chat_live_call(integer) from public, anon, authenticated;
grant execute on function public.claim_chat_live_call(integer) to service_role;
```

`cap.ts`:

```ts
// src/lib/tools/live-tools/cap.ts
/**
 * The platform-wide daily cap on the chat's live tools (spec §5): 20 a UTC day, claimed atomically in Postgres
 * (claim_chat_live_call). FAILS CLOSED: an error, a missing function or no answer is "paused", because the free
 * Apify plan must not be drained by a counter that stopped counting.
 */
import { createServiceClient } from "@/lib/supabase/service";

export const LIVE_CALLS_PER_DAY = 20;
export type CapClaim = "ok" | "paused";
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

export async function claimLiveCall(deps: { rpc?: Rpc } = {}): Promise<CapClaim> {
  try {
    const rpc: Rpc = deps.rpc ?? (async (fn, args) => await createServiceClient().rpc(fn, args));
    const { data, error } = await rpc("claim_chat_live_call", { p_cap: LIVE_CALLS_PER_DAY });
    if (error) {
      console.warn(`[live-tools] cap claim failed, pausing: ${(error as { message?: string }).message ?? String(error)}`);
      return "paused";
    }
    return data === true ? "ok" : "paused";
  } catch (err) {
    console.warn(`[live-tools] cap claim threw, pausing: ${err instanceof Error ? err.message : String(err)}`);
    return "paused";
  }
}
```

`schemas.ts`: three tool schemas in the `REQUEST_INPUT_TOOL` shape. Descriptions:
- `read_video({ url })`: "Read one TikTok or Instagram video from its link: what is said, its timed beats and why it worked. Takes 30 to 90 seconds; tell the creator in a few words that you are reading it before you call this. Use it when they share a link and ask about that video."
- `find_videos({ query })`: "Search TikTok live for proven videos (3x or more over their usual) on a subject, when the library has none that fit. Takes about 30 seconds and adds what it finds to the library. Tell the creator you are searching before you call this. query: 2 to 6 words naming the videos' subject."
- `read_creator({ handle, platform })`: "Read a creator's recent posts: their usual views and their outliers. handle without @; platform tiktok or instagram. Tell the creator you are reading the account before you call this."

`index.ts`: `runLiveTool` = `claimLiveCall()` → `paused` gives `{ ok:false, error:"live search is paused for today", tell_the_creator:"Live search is paused for today. It opens again tomorrow." }`; otherwise `withUsageAction(name, () => module.run(args, ctx))` where `module` is `read-video.ts` / `find-videos.ts` / `read-creator.ts` (Tasks 9–10). In THIS task each module exports `run` that returns `{ ok:false, error:"not built yet" }` so the plumbing can be tested; Tasks 9–10 replace them.

Loop:
- Bind `[READ_VIDEO_TOOL, FIND_VIDEOS_TOOL, READ_CREATOR_TOOL]` when `input.liveTools && !guardArtefacts && live` (with `const live = deps.live !== undefined ? deps.live : input.liveTools ? runLiveTool : null;`). Withdraw all three once one ran this turn and on the last round (the web tools' rule).
- Directive line when bound: `" LIVE TOOLS: read_video reads a video from its link, find_videos searches TikTok live for proven videos when the library has none that fit, read_creator reads a creator's recent posts. One of them per turn at most; each takes a while, so say in a few words what you are doing before you call it. Use what they return, cite the creators and numbers they return, and never invent one."`
- Service: parse args (JSON), `if (liveCalls >= 1)` → error "one live tool per turn"; else `liveCalls++`, steps active with detail (`stepDetail`), `await live(name, args, { platform: input.context.platform, niche: creatorNiche(profileRow) ?? null, signal: deps.signal })`, blocks (if any) → `onBlock` + `uiBlocks`, tool result = `result` or `{ error, tell_the_creator }`, step done (`failed: true` on `ok:false`).
- Steps: `STEP_TOOLS` gains `["read_video","video"],["find_videos","find"],["read_creator","creator"]`; `KINDS` gains the three; `stepDetail`: video → host of `args.url` (`hostOf`), find → `args.query`, creator → `@` + `args.handle`. `derive.ts` `TOOL_WORDS` gains `video: ["Reading the video", "Read the video"]`, `find: ["Searching live for proven videos", "Searched live for proven videos"]`, `creator: ["Reading their recent posts", "Read their recent posts"]`. `step-words.ts` gains the three working words. The honesty tests in `derive.test.ts` must pass with them (no claim of success in a done word).
- `docs/ENV.md`: `CHAT_ROUTER`, `CHAT_APIFY_TOOLS` (both `on`/unset, default unset, what each binds).

- [ ] **Step 1: Write the failing tests**: `cap.test.ts` (rpc true → ok; false → paused; error → paused; throw → paused; called with `{ p_cap: 20 }`); `chat-agent-loop-live-tools.test.ts` (not bound without `liveTools`; bound with it; a call runs the injected runner with parsed args and the context; a second live call in the same turn gets "one live tool per turn"; withdrawn after use; a `paused` result reaches the model as `tell_the_creator`; blocks returned by the runner are emitted and kept in `uiBlocks`; never bound on a sealed turn); step tests (the three kinds map, details as above).

- [ ] **Step 2: Run them to see them fail.** Run: `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/live-tools src/lib/tools/__tests__/chat-agent-loop-live-tools.test.ts src/lib/run-steps src/lib/thread-next --testTimeout 30000`. Expected: FAIL.

- [ ] **Step 3: Implement** everything above.

- [ ] **Step 4: Run** the same command plus `src/lib/tools src/app/api/tools/chat`. Expected: PASS. Then `pnpm tsc --noEmit`.

- [ ] **Step 5: Commit** (the migration is NOT applied by the implementer; the controller applies it to production after reviewing the SQL)

```bash
git add supabase/migrations/20261211090000_chat_live_tool_cap.sql src/lib/tools/live-tools src/lib/tools/chat-agent-loop.ts src/app/api/tools/chat/route.ts src/lib/tools/chat-steps.ts src/lib/run-steps src/lib/thread-next/step-words.ts src/lib/tools/__tests__ docs/ENV.md
git commit -m "feat(chat): live tool plumbing: daily cap (fails closed), flag, step kinds (Part 2)"
```

**Controller, after review:** apply the migration with the Supabase MCP `execute_sql` on `qyxvxleheckijapurisj` (never `supabase db push`), then check: `select public.claim_chat_live_call(0);` returns `false` and writes nothing (`select * from chat_live_tool_calls;` empty), proving the refusal path without spending a slot.

---

### Task 9: `read_video`

**Files:**
- Modify: `src/lib/tools/live-tools/read-video.ts` (replace the stub)
- Test: `src/lib/tools/live-tools/__tests__/read-video.test.ts`

**Interfaces:**
- Consumes: `parseVideoLink` (`src/lib/platform/video-link.ts`), `resolveAndRehost` (`src/lib/engine/remix/resolve-and-rehost.ts`), `analyzeVideoWithOmni` (`src/lib/engine/qwen/omni-analysis.ts`), `omniOutputToStructuralInput`, `runDecode` (`src/lib/engine/remix/decode.ts`), `buildBlueprint` (`src/lib/engine/remix/blueprint.ts`), `fetchBeatTranscripts` (`src/lib/grounding/corpus.ts`), `createServiceClient`.
- Produces: `run(args: { url?: unknown }, ctx: LiveToolContext, deps?: ReadVideoDeps): Promise<LiveToolResult>` with every I/O function injectable through `deps`.

Behaviour:
1. `parseVideoLink(url)`; none → `{ ok:false, error:"not a TikTok or Instagram video link", tell_the_creator:"That link is not a TikTok or Instagram video." }`.
2. Library first (free): `outlier_teardowns` where `platform = link.platform and platform_video_id = link.id`, select `id, creator_handle, views, outlier_multiplier, baseline_label, spoken_hook, format, why_it_works`. A hit returns `{ ok:true, result: { from:"library", handle, views, multiplier, baseline, hook: spoken_hook, format, why: why_it_works, beats: <fetchBeatTranscripts([id]) sentences, each ≤ 300 chars, at most 8> } }`. The library hit must NOT claim the cap: the cap is claimed by `runLiveTool` before `run`. So move the library check into `runLiveTool`'s dispatch for `read_video` as a `preflight` step: `index.ts` calls `readVideoFromLibrary(args)` first and claims the cap only on a miss. (Update `index.ts` and its test accordingly.)
3. A miss: `resolveAndRehost(link.canonicalUrl, randomUUID())` → in `try/finally { await cleanup() }`: `analyzeVideoWithOmni(signedUrl, { platform: link.platform })` → `omniOutputToStructuralInput` (null → `decode_failed`) → `runDecode` (null → `decode_failed`) → `buildBlueprint(structural)`. Result: `{ from:"live", handle, views, duration_s: blueprint.duration_s, has_speech, beats: blueprint.beats.slice(0, 12).map((b) => ({ start: b.t_start, end: b.t_end, role: b.role, said: b.spoken, on_screen: b.on_screen_text, shows: b.visual_event })), why: decode.whyPlain ?? null, beat_notes: decode.beats.map((b) => ({ beat: b.id, note: b.body, verdict: b.verdict })), repeatable: decode.repeatable }`. A `from_fixed_buckets` blueprint sends `beats: []` and `note: "no timed beats could be read from this video"` (never fabricated times).
4. Errors map to plain `tell_the_creator` lines: resolve failed → "I couldn't open that video. It may be private or removed."; decode failed → "I couldn't read that video's structure."

- [ ] **Step 1: Failing tests** with every dep injected: bad link; library hit (no resolve called, cap not claimed via `index.ts` test); live path maps beats and calls `cleanup` once even when decode throws; fixed-bucket blueprint gives no beats; resolve failure line.
- [ ] **Step 2: Run, see them fail.** `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/tools/live-tools --testTimeout 30000`
- [ ] **Step 3: Implement.** - [ ] **Step 4: Run, see them pass; `pnpm tsc --noEmit`.**
- [ ] **Step 5: One live check** (spends one cap slot, one Apify resolve, one omni call; the controller supplies a public test link in the brief): a `.scratch/part2/read-video-once.mts` calling `runLiveTool("read_video", { url }, { platform: "tiktok", niche: null })`; print `from`, beat count, `ms`. Report the numbers.
- [ ] **Step 6: Commit**

```bash
git add src/lib/tools/live-tools
git commit -m "feat(chat): read_video, library first, else resolve + omni + decode (Part 2)"
```

---

### Task 10: `find_videos` and `read_creator`

**Files:**
- Modify: `src/lib/tools/live-tools/find-videos.ts`, `src/lib/tools/live-tools/read-creator.ts` (replace the stubs)
- Test: `src/lib/tools/live-tools/__tests__/find-videos.test.ts`, `src/lib/tools/live-tools/__tests__/read-creator.test.ts`

**Interfaces:**
- Consumes: `gatherAndExtract` (`src/lib/grounding/orchestrator.ts`, TikTok search → teardown → library write-through), the `corpus-references` block builder the chat loop uses for `search_corpus` (find it: `grep -n "corpus-references" src/lib/tools/chat-agent-loop.ts src/lib/tools/blocks.ts`), `ApifyScrapingProvider.scrapeProfileBundle` (TikTok) and `scrapeInstagramBundle` (Instagram).
- Produces: `run(args, ctx, deps?)` for each, returning `LiveToolResult`.

`find_videos`:
1. `query` 2–80 characters after trim, else an error asking for a short subject.
2. TikTok only (plan decision 9): `gatherAndExtract({ query, platform: "tiktok", niche: ctx.niche, topN: 6, scrapeCount: 30 })`. It writes the usable teardowns to `outlier_teardowns` (the library) itself.
3. Result: `{ searched: query, found: examples.length, videos: examples.slice(0, 6).map((e) => ({ handle, views, multiplier, baseline, hook, format, why })) }` read from `RetrievedExample` fields (read `src/lib/grounding/types.ts` for the names), and a `corpus-references` block built from the same rows exactly as `search_corpus` builds it (so the numbers on screen are the database's, never the model's). `found: 0` → `{ ok:true, result: { searched, found: 0, note: "no proven videos turned up for that search" } }`.

`read_creator`:
1. `handle` stripped of `@`, `[A-Za-z0-9._]{2,30}`; `platform` `tiktok` | `instagram` (default `ctx.platform` when it is one of them).
2. Instagram: `scrapeInstagramBundle(handle, 20)`. TikTok: `new ApifyScrapingProvider().scrapeProfileBundle(handle, 20, { downloadVideos: false })` (check its signature). TikTok profile mode was measured broken upstream on 2026-08-14 (an empty SUCCEEDED dataset after 90–130 s): Step 5 re-probes it; if it is still empty, TikTok answers `{ ok:false, error:"tiktok profiles unavailable", tell_the_creator:"I can't read TikTok profiles right now. Instagram works." }` without spending (a cached flag in the module: after one empty TikTok run in this process, refuse further TikTok reads for 6 hours).
3. Pure summary `summarizeCreator(videos)`: posts read, median views, outliers = posts with views ≥ 3 × median (at most 5, highest first), each `{ views, multiple, caption ≤ 120 chars, posted }`. No follower-based numbers. Result: `{ handle, platform, posts, usual_views: median, outliers }`.

- [ ] **Step 1: Failing tests** (deps injected): find_videos maps examples and builds the block; zero found; bad query. read_creator: `summarizeCreator` on a fixed list (median, the 3× rule, the cap of 5); IG path; TikTok empty run sets the 6-hour refusal; a bad handle.
- [ ] **Step 2: Run, see them fail.** - [ ] **Step 3: Implement.** - [ ] **Step 4: Run, pass, `pnpm tsc --noEmit`.**
- [ ] **Step 5: Live checks** (three cap slots): `find_videos` on one invented, non-personal subject ("fountain pen restoration"), `read_creator` on one large public Instagram account and one large public TikTok account (the controller names both in the brief). Before them, check the Apify account's month usage (`curl -s "https://api.apify.com/v2/users/me/limits?token=$APIFY_TOKEN"` run through `node --env-file=.env.local -e` so the token is never printed; print only `current.monthlyUsageUsd` and `limits.maxMonthlyUsageUsd`). Stop if usage is above $4.00. Report: rows found, rows written, seconds, the TikTok profile result.
- [ ] **Step 6: Commit**

```bash
git add src/lib/tools/live-tools
git commit -m "feat(chat): find_videos (TikTok live, writes to the library) and read_creator (Part 2)"
```

---

### Task 11 (probe-gated): Instagram live search for `find_videos`

Run only if Task 10's checks left the Apify month under $3.50.

- [ ] **Step 1: Probe** one Instagram hashtag or search actor (start with `apify/instagram-hashtag-scraper`, input `{ hashtags: ["fountainpen"], resultsLimit: 20, resultsType: "reels" }`, check the actor's own input schema first) from a `.scratch/part2/ig-search-probe.mts` through the existing `runInstagramActor` helper (`src/lib/scraping/instagram.ts`). Pass = at least 10 reels with a play count and a shortcode, in under 120 s, under $0.15.
- [ ] **Step 2: If it fails**, write the result into `docs/engine/ROUTER-REPORT.md` (Task 12) as an open item and stop this task.
- [ ] **Step 3: If it passes**, add `platform: "instagram"` support to `find_videos` (schema gains `platform`), remapping items with `remapInstagramReel`, ranking by views ÷ the result set's median (the orchestrator's cheap select), keeping ≥ 3× rows, and writing them through the same library upsert the orchestrator uses (`upsertOutlierTeardown` path: read `orchestrator.ts` step 5 and reuse its function, never a second writer). Tests as in Task 10, one live check.
- [ ] **Step 4: Commit** `feat(chat): find_videos on Instagram (probe passed: <numbers>)`.

---

### Task 12: End-to-end check, timings, report

No new product code unless a check fails (then fix it as its own small commit and say so).

- [ ] **Step 1: Full checks on the branch:** `pnpm tsc --noEmit`; the whole suite `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run --testTimeout 30000 --exclude '**/stimulus/__tests__/vision.test.ts'` then vision alone with `DASHSCOPE_API_KEY=dummy`; `pnpm build`. Known pre-existing failures on main (`type-scale.test.ts`) are listed, not fixed.
- [ ] **Step 2: A real walk in the browser** on a local dev server with `CHAT_ROUTER=on CHAT_APIFY_TOOLS=on LIVE_SCRAPE_DEFAULT=false` on its command line, bound to 127.0.0.1, opened at `http://localhost:<port>` (csrf), signed in as the e2e user, phone 390×844 and desktop 1440×900. Each in a NEW chat, screenshot each end state into `.scratch/part2/walk/`:
  1. "5 hooks about meal prep for students" → runs hooks directly (predispatch certain, cards, a closing line).
  2. "what makes a hook work in the first second?" → an answer, no run, follow-up chips.
  3. "maybe something about morning routines?" → the router panel; tap "Make ideas" → ideas run on "morning routines".
  4. After 3, "turn the second one into a script" → script run anchored on idea 2's exact line.
  5. "ideas for my bakery, and how often should I post?" → ideas run, closing answers the question in ≤ 3 sentences.
  6. An ask that makes the chat model call `ask_user` (e.g. "help me plan my content for next week") → the model's panel; answer it; the next answer uses the pick.
  7. A pasted public TikTok link + "why did this work?" → `read_video` (live or library), the step line shows, the answer cites its beats.
  8. Reload after 3 and 6: the answered panels show their one-line record.
- [ ] **Step 3: Timings** (same machine, three asks each, flag off vs on): time from send to the `dispatch` frame for "5 hooks about X" asks; time to first token for a question. Report median and the per-ask numbers. Bar: a skill ask no slower than today; a question at most ~1.2 s slower (the router call).
- [ ] **Step 4: Write `docs/engine/ROUTER-REPORT.md`**: what shipped, the eval summary (Task 3), the walk results with screenshot names, timings, live-tool numbers and Apify month spend, every deviation from the spec (the plan decisions above), open items (Instagram search if not wired; TikTok profiles if still broken; evidence map for `source` in Part 4), and the rollout: both flags stay unset in production until the owner says otherwise.
- [ ] **Step 5: Commit** `docs(engine): Part 2 router report`.

---

## Self-review (done while writing)

- Spec §3 router: Tasks 1–3, 6 (rules 1–6 in `decideRoute`; rule 5 by plan decision 1; rule 6 in Task 6 step 5). Bars: Task 3. "Chat model loses generator tools", "prompt loses dispatch rules": Task 4 changes 2–3. Follow-up chips through the router: chips keep their `skill` and arm the run (rule 1), Task 6.
- Spec §4 panel: tool + limits (Task 5), Other always added (Task 7), frame + stored on the turn + survives reload (the `block` frame + the blocks row, Tasks 4–6; reload Task 7), structured reply + replay (Tasks 5–6), prompt rules (Task 5), `request_input` kept (Task 4 change 1), panel answer completes a skill (Task 6: intents and topic answers), UI like Claude's with captures and coordination (Task 7).
- Spec §5 tools: `search_library` rename is prompt-only and already how the directive names it ("library"); `read_video`, `find_videos`, `read_creator` (Tasks 9–11); one per turn, never anonymous, 20/day cap, flag off (Task 8).
- Spec §6 flags: Tasks 1, 6, 8; `docs/ENV.md` in Task 8.
- Names used across tasks: `decideRoute`, `Decision`, `RouterPanel`, `RouterIntent`, `routeTurn`, `RouterContext`, `cardsOnScreen`, `routerMode`, `routed`, `ROUTED_CALL_ID`, `askUserBlock`, `routerPanelBlock`, `newAskId`, `parseAskAnswer`, `findOpenAsk`, `resolveAskAnswer`, `claimLiveCall`, `runLiveTool`, `LiveToolResult`: each defined once in the task that produces it.
