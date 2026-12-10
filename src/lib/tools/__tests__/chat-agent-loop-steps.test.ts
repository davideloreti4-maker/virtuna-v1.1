/**
 * chat-agent-loop-steps.test.ts — the chat's steps (spec 2026-12-07-chat-step-progress §4.2): a step starts
 * the moment a bound tool's name streams in, says the model's own words once its arguments are complete, and
 * ends exactly once on every path; a web lookup's sources become a saved block while the model reads the
 * answer alone. The model stream, the web runner and the corpus executor are the scripted I/O boundaries.
 * And F-1 on every path (§4.5): a turn saves only the words streamed after its first card, for an anonymous
 * visitor too, so live, the early-exit save and the done save read the same.
 */
import { describe, expect, it, vi } from "vitest";
import {
  runChatAgentStream,
  type ChatAgentStreamDeps,
  type ChatAgentStreamInput,
  type StreamChunk,
  type StreamingChatComplete,
} from "@/lib/tools/chat-agent-loop";
import type { StepFrame } from "@/lib/tools/chat-steps";
import type { SkillTool } from "@/lib/tools/skill-dispatch";
import { TurnRecord } from "@/lib/tools/turn-record";
import type { WebRunner } from "@/lib/tools/web-tool";

const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const nameChunk = (index: number, id: string, name: string): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name } }] } }],
});
const argsChunk = (index: number, args: unknown): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, function: { arguments: JSON.stringify(args) } }] } }],
});

/** Rounds of chunks; a string in a round is pushed to `events` when the stream reaches it. */
function scripted(rounds: Array<Array<StreamChunk | string>>, events: string[]) {
  let i = 0;
  const fn = vi.fn(async (_params: Record<string, unknown>) => {
    const items = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const item of items) {
        if (typeof item === "string") events.push(item);
        else yield item;
      }
    })();
  });
  return fn as typeof fn & StreamingChatComplete;
}

function recorder() {
  const events: string[] = [];
  const frames: StepFrame[] = [];
  const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
    ask: "x",
    context: { platform: "tiktok", profileRow: null, audience: null },
    systemPrompt: "sys",
    onToken: vi.fn(),
    onBlock: (b) => events.push(`block ${(b as { type: string }).type}`),
    onStep: (f) => {
      frames.push(f);
      events.push(`step ${f.id} ${f.status}${f.detail ? ` ${f.detail}` : ""}`);
    },
    ...over,
  });
  return { events, frames, input };
}

const deps = (streamComplete: StreamingChatComplete, over: Partial<ChatAgentStreamDeps> = {}): ChatAgentStreamDeps => ({
  streamComplete,
  model: "test-model",
  seed: 1,
  skills: [],
  web: null,
  ...over,
});

/**
 * A paying creator's turn binds a generator. `deps` binds none, which the loop treats as a turn its artefact
 * guard covers, and such a turn is offered no `emit_card` (a card carried the paid pack past the guard), so
 * a card's step is measured on a paying turn. Never called here, so it needs no billing.
 */
const PAYING = {
  skills: [
    {
      name: "generate_hooks",
      skillKey: "hooks",
      billable: "hooks",
      schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
      run: vi.fn(),
    } as unknown as SkillTool,
  ],
  sealedVisitor: false,
} satisfies Partial<ChatAgentStreamDeps>;

const SOURCE = { url: "https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools", title: "Camera tools" };
const BRIEF = { cards: [{ recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." }, body: [{ kind: "bullets", items: ["Post before it is ready."] }] }] };
const donesOf = (frames: StepFrame[]) => frames.filter((f) => f.status === "done").map((f) => f.id).sort();

describe("runChatAgentStream [steps]", () => {
  it("a web lookup: active at its name before its arguments, then its question, done, then its sources block", async () => {
    const { events, input } = recorder();
    const web = vi.fn<WebRunner>(async () => ({ ok: true, answer: "Sixty minutes.", sources: [SOURCE] }));
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), "arguments streaming", argsChunk(0, { question: "TikTok max upload length" })], [textChunk("Sixty minutes.")]],
      events,
    );

    await runChatAgentStream(input(), deps(stream, { web }));

    expect(events).toEqual([
      "step 1:0 active",
      "arguments streaming",
      "step 1:0 active TikTok max upload length",
      "step 1:0 done",
      "block web-sources",
    ]);
  });

  it("the model reads the answer alone, exactly as before the sources existed", async () => {
    const { events, input } = recorder();
    const web = vi.fn<WebRunner>(async () => ({ ok: true, answer: "Sixty minutes.", sources: [SOURCE] }));
    const stream = scripted([[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" })], [textChunk("ok")]], events);

    const res = await runChatAgentStream(input(), deps(stream, { web }));

    const second = stream.mock.calls[1]![0] as { messages: { role: string; tool_call_id?: string; content?: string }[] };
    expect(second.messages).toContainEqual({ role: "tool", tool_call_id: "w1", content: JSON.stringify({ ok: true, answer: "Sixty minutes." }) });
    expect(res.uiBlocks).toContainEqual({ type: "web-sources", props: { sources: [SOURCE] } });
  });

  it("no sources block when the lookup failed or kept no link", async () => {
    for (const result of [{ ok: false as const, error: "the web lookup took too long" }, { ok: true as const, answer: "x", sources: [] }]) {
      const { events, input } = recorder();
      const stream = scripted([[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" })], [textChunk("ok")]], events);
      const res = await runChatAgentStream(input(), deps(stream, { web: vi.fn<WebRunner>(async () => result) }));
      expect(events.filter((e) => e.startsWith("block"))).toEqual([]);
      expect(res.uiBlocks).toEqual([]);
    }
  });

  it("a sources block the registry would refuse is neither sent nor kept; the answer still streams", async () => {
    const { events, input } = recorder();
    const tokens: string[] = [];
    const long = `https://shop.example.com/p?q=${"x".repeat(2049 - "https://shop.example.com/p?q=".length)}`;
    const web = vi.fn<WebRunner>(async () => ({ ok: true, answer: "9 euros.", sources: [{ url: long }] }));
    const stream = scripted([[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" })], [textChunk("It is 9 euros.")]], events);

    const res = await runChatAgentStream(input({ onToken: (d) => tokens.push(d) }), deps(stream, { web }));

    expect(events.filter((e) => e.startsWith("block"))).toEqual([]);
    expect(res.uiBlocks).toEqual([]);
    expect(res.text).toBe("It is 9 euros.");
    expect(tokens.join("")).toBe("It is 9 euros.");
  });

  it("a page read says the page's site", async () => {
    const { frames, input } = recorder();
    const stream = scripted([[nameChunk(0, "p1", "read_page"), argsChunk(0, { url: "https://www.lidl.de/offers" })], [textChunk("ok")]], []);
    await runChatAgentStream(input(), deps(stream, { web: vi.fn<WebRunner>(async () => ({ ok: true, answer: "x" })) }));
    expect(frames.map((f) => f.detail).filter(Boolean)).toEqual(["lidl.de"]);
    expect(frames[0]).toEqual({ id: "1:0", kind: "page", status: "active" });
  });

  it("a library search says its query; a repeat the governor refuses ends without one", async () => {
    const { events, input } = recorder();
    const executeCorpus = vi.fn(async () => ({ content: "[]", citable: [] })) as unknown as ChatAgentStreamDeps["executeCorpus"];
    const q = { query: "gym transformation hooks" };
    const stream = scripted(
      [[nameChunk(0, "s1", "search_corpus"), argsChunk(0, q), nameChunk(1, "s2", "search_corpus"), argsChunk(1, q)], [textChunk("ok")]],
      events,
    );

    await runChatAgentStream(input({ grounding: true }), deps(stream, { executeCorpus }));

    expect(events).toEqual([
      "step 1:0 active",
      "step 1:1 active",
      "step 1:0 active gym transformation hooks",
      "step 1:1 done",
      "step 1:0 done",
    ]);
    expect(executeCorpus).toHaveBeenCalledTimes(1);
  });

  it("a card: active at its name, done after its card went out, and never any words", async () => {
    const { events, input } = recorder();
    const stream = scripted([[nameChunk(0, "c1", "emit_card"), argsChunk(0, BRIEF)], [textChunk("That's the brief.")]], events);

    await runChatAgentStream(input({ composedCards: true }), deps(stream, PAYING));

    expect(events).toEqual(["step 1:0 active", "block composed-card", "step 1:0 done"]);
  });

  it("a card that fails its recipe still ends its step", async () => {
    const { frames, input } = recorder();
    const stream = scripted([[nameChunk(0, "c1", "emit_card"), argsChunk(0, { cards: [] })], [textChunk("In words, then.")]], []);
    await runChatAgentStream(input({ composedCards: true }), deps(stream, PAYING));
    expect(donesOf(frames)).toEqual(["1:0"]);
  });

  it("a tool this round does not bind starts no step", async () => {
    const { frames, input } = recorder();
    // No web runner, no grounding, composed cards off: the model calls all three anyway.
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "q" }), nameChunk(1, "s1", "search_corpus"), argsChunk(1, { query: "q" }), nameChunk(2, "c1", "emit_card"), argsChunk(2, BRIEF)], [textChunk("ok")]],
      [],
    );
    await runChatAgentStream(input(), deps(stream));
    expect(frames).toEqual([]);
  });

  it("every started step ends: the third web call over the limit ends without words", async () => {
    const { frames, input } = recorder();
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "a" }), nameChunk(1, "w2", "web_search"), argsChunk(1, { question: "b" }), nameChunk(2, "p1", "read_page"), argsChunk(2, { url: "https://a.com" })], [textChunk("ok")]],
      [],
    );
    await runChatAgentStream(input(), deps(stream, { web: vi.fn<WebRunner>(async () => ({ ok: true, answer: "x" })) }));
    expect(donesOf(frames)).toEqual(["1:0", "1:1", "1:2"]);
    expect(frames.some((f) => f.id === "1:2" && f.detail)).toBe(false);
  });

  it("a Stop during a lookup ends the round's other steps too", async () => {
    const { frames, input } = recorder();
    const stop = new AbortController();
    const web = vi.fn<WebRunner>(async () => {
      stop.abort("stop");
      return { ok: true, answer: "x" };
    });
    const stream = scripted(
      [[nameChunk(0, "w1", "web_search"), argsChunk(0, { question: "a" }), nameChunk(1, "w2", "web_search"), argsChunk(1, { question: "b" })], [textChunk("ok")]],
      [],
    );
    await runChatAgentStream(input(), deps(stream, { web, signal: stop.signal }));
    expect(web).toHaveBeenCalledTimes(1);
    expect(donesOf(frames)).toEqual(["1:0", "1:1"]);
    expect(frames.some((f) => f.id === "1:1" && f.detail)).toBe(false);
  });
});

describe("runChatAgentStream [F-1 for an anonymous visitor]", () => {
  const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
  // The dash is there on purpose: the stream says "3–5" as "3 to 5", so a cut by the model's own text length
  // would land three characters short of the cut the screen and the early-exit save make.
  const PRE = "It costs 3–5 euros, so here it is.";

  /** One turn: what the done path saves (the route trims), what streamed, and what an early exit would save. */
  async function turn(rounds: StreamChunk[][], over: Partial<ChatAgentStreamDeps>) {
    const rec = new TurnRecord();
    const { input } = recorder();
    const res = await runChatAgentStream(
      input({ composedCards: true, onToken: (d) => rec.text(d), onBlock: (b) => rec.block(b) }),
      // As the route does: a skill run's cards reach the record at delivery (`persistRun`), not as blocks.
      deps(scripted(rounds, []), { persistRun: async (run) => rec.runPersisted(run.blocks, run.skillKey), ...over }),
    );
    const early = rec.rowsFor("stopped", TURN).find((r) => (r.blocks[0] as { type: string }).type === "markdown");
    return { saved: res.text.trim(), early: (early?.blocks[0] as { props: { text: string } } | undefined)?.props.text };
  }

  it("a sealed visitor's turn saves only the words after its card, as the screen and an early exit do", async () => {
    // A sealed turn is offered no emit_card (2026-12-10: a composed card carried the paid pack past the
    // artefact guard), so its card here comes from a free skill bound for it, a free tier's shape. The cut
    // on this exit is the same one.
    const FREE_READ = {
      name: "score_hook",
      skillKey: "score",
      primaryArg: "draft",
      schema: { type: "function", function: { name: "score_hook", parameters: { type: "object", properties: {} } } },
      run: async () => ({ blocks: [{ type: "hook-card", props: { hookLine: "x" } }], warnings: [] }),
    } as unknown as SkillTool;
    const read = [[textChunk(PRE), nameChunk(0, "c1", "score_hook"), argsChunk(0, { draft: "x" })], [textChunk("That's the read.")]];
    const sealed = await turn(read, { sealedVisitor: true, skills: [FREE_READ] });
    expect(sealed.saved).toBe("That's the read.");
    expect(sealed.early).toBe("That's the read.");
    // A paying creator's words-only resume (the bound exit) cuts a composed card's turn the same way.
    const composed = [[textChunk(PRE), nameChunk(0, "c1", "emit_card"), argsChunk(0, BRIEF)], [textChunk("That's the brief.")]];
    const paying = await turn(composed, { generatorsWithheld: true, sealedVisitor: false });
    expect(paying.saved).toBe("That's the brief.");
  });

  it("a sealed visitor's emit_card call lands no card, so all its prose is kept", async () => {
    const rounds = [[textChunk(PRE), nameChunk(0, "c1", "emit_card"), argsChunk(0, BRIEF)], [textChunk("In words, then.")]];
    const { saved, early } = await turn(rounds, { sealedVisitor: true });
    expect(saved).toBe("It costs 3 to 5 euros, so here it is.\n\nIn words, then.");
    expect(early).toBe(saved);
  });

  it("a sealed visitor's turn with no card keeps all its prose", async () => {
    // The card fails its recipe, so nothing landed and nothing before it is narration.
    const rounds = [[textChunk(PRE), nameChunk(0, "c1", "emit_card"), argsChunk(0, { cards: [] })], [textChunk("In words, then.")]];
    const { saved, early } = await turn(rounds, { sealedVisitor: true });
    expect(saved).toBe("It costs 3 to 5 euros, so here it is.\n\nIn words, then.");
    expect(early).toBe(saved);
  });
});
