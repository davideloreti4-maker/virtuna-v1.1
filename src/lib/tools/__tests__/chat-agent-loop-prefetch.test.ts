/**
 * chat-agent-loop-prefetch.test.ts — a routed chat question seeded with the library search the route ran beside the
 * router (CHAT_LIBRARY_PREFETCH, Task 15). Round 1 reads the search as a tool exchange already in the conversation,
 * is offered neither search_corpus nor emit_card, and answers in words. The Sources hold only the rows the answer
 * names, sent after the words with the library step (no detail) around them, and kept apart from the turn's blocks;
 * with no named row there is neither. Anything but router mode with no routed decision ignores the seed, byte for byte.
 *
 * I/O faked at the boundary: the model stream, and the library's embedding and match RPC (the search itself, its
 * warrant and its tool result are the real `executeCorpusSearch` + `retrieveCachedExamples`).
 */
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PREFETCH_CALL_ID,
  rowsNamedIn,
  runChatAgentStream,
  type ChatAgentStreamDeps,
  type ChatAgentStreamInput,
  type PrefetchedSearch,
  type StreamChunk,
  type StreamingChatComplete,
} from "@/lib/tools/chat-agent-loop";
import { executeCorpusSearch } from "@/lib/grounding/corpus-tool";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";
import type { SharedMatchRow } from "@/lib/grounding/corpus";
import type { RetrievedExample } from "@/lib/grounding/types";
import { validateBlock } from "@/lib/tools/block-registry";
import type { SkillTool } from "@/lib/tools/skill-dispatch";
import type { StepFrame } from "@/lib/tools/chat-steps";
import type { WebRunner } from "@/lib/tools/web-tool";

// ── The library, at its boundary ──
const row = (handle: string, similarity: number, i: number): SharedMatchRow => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  similarity,
  platform: "tiktok",
  platform_video_id: `v${i}`,
  video_url: `https://example.test/v/${i}`,
  cover_url: null,
  creator_handle: handle,
  source_pool: "curated",
  trust_weight: 1,
  views: 120_000 * (i + 1),
  follower_count: null,
  outlier_multiplier: 6,
  baseline_label: "vs their usual views",
  engagement_rate: null,
  posted_at: null,
  proof_captured_at: null,
  niche: "pottery",
  hook_archetype: "result-first",
  format: "talking-head",
  visual_hook: "studio_set",
  editing_style: "fast-cuts",
  spoken_hook: `Hook line ${i} about a vase that cracked in the kiln`,
  hook_template: "Open on the finished piece, then rewind",
  hook_source: null,
  idea: null,
  template: null,
  why_it_works: null,
  hook_techniques: null,
});
const ON_SUBJECT = [
  row("loopclay.studio", 0.66, 1),
  row("wheelthrown_ana", 0.63, 2),
  row("kiln.notes", 0.6, 3),
  row("glaze.daily", 0.57, 4),
  row("studio.mira", 0.55, 5),
];
/** Above the recall floor, below the warrant floor: rows the model may read, none it may cite. */
const OFF_SUBJECT = ON_SUBJECT.map((r) => ({ ...r, similarity: 0.45 }));

const QUERY = "what makes a pottery reel get rewatched? and for the kiln? pottery";
/** The creator's own words this turn: what the Sources say they matched (never the earlier ask or the niche). */
const ASK = "what makes a pottery reel get rewatched?";
async function prefetch(rows: SharedMatchRow[] = ON_SUBJECT): Promise<PrefetchedSearch> {
  const rpc = vi.fn(async () => ({ data: rows, error: null }));
  const retrieve: typeof retrieveCachedExamples = (input, deps) =>
    retrieveCachedExamples(input, { ...deps, supabase: { rpc } as unknown as SupabaseClient, embedQuery: async () => [0.1, 0.2] });
  const res = await executeCorpusSearch({ query: QUERY }, "tiktok", 0, retrieve, { includeRowIds: false });
  return { args: { query: QUERY }, ask: ASK, content: res.content, citable: res.citable, record: res.record };
}

// ── The model, at its boundary ──
const text = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const call = (name: string, args: unknown, id = "c1"): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index: 0, id, function: { name, arguments: JSON.stringify(args) } }] } }],
});
/** Scripted rounds; each request is copied when it is made (the loop pushes onto the same array later). */
function scripted(rounds: StreamChunk[][], events: string[] = []) {
  let i = 0;
  const seen: Array<Record<string, unknown>> = [];
  const fn = vi.fn(async (params: Record<string, unknown>) => {
    seen.push(JSON.parse(JSON.stringify(params)) as Record<string, unknown>);
    events.push(`round ${i + 1}`);
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  });
  return Object.assign(fn as typeof fn & StreamingChatComplete, { seen });
}

type Msg = { role?: string; content?: string | null; tool_call_id?: string; tool_calls?: Array<{ id?: string; type?: string; function?: { name?: string; arguments?: string } }> };
const toolNames = (p: Record<string, unknown>) => ((p.tools as Array<{ function?: { name?: string } }>) ?? []).map((t) => t.function?.name);

/** A paying creator's turn: a generator is bound, so the artefact guard is off and router mode holds. */
const hooks = (): SkillTool => ({
  name: "generate_hooks",
  skillKey: "hooks",
  billable: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
});
const billing = () => ({ gate: vi.fn(async () => ({ allowed: true, tier: null })), bill: vi.fn(async () => {}) });

function harness(events: string[] = []) {
  const blocks: unknown[] = [];
  const frames: StepFrame[] = [];
  const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
    ask: "[bundle] what makes a pottery reel get rewatched?",
    context: { platform: "tiktok", profileRow: null, audience: null },
    systemPrompt: "sys",
    routerMode: true,
    grounding: true,
    composedCards: true,
    onToken: () => events.push("token"),
    onBlock: (b) => {
      blocks.push(b);
      events.push(`block ${(b as { type: string }).type}`);
    },
    onStep: (f) => {
      frames.push(f);
      events.push(`step ${f.id} ${f.status}${f.detail ? ` ${f.detail}` : ""}`);
    },
    ...over,
  });
  return { blocks, frames, input };
}
const deps = (streamComplete: StreamingChatComplete, over: Partial<ChatAgentStreamDeps> = {}): ChatAgentStreamDeps => ({
  streamComplete,
  model: "m",
  seed: 1,
  skills: [hooks()],
  billing: billing(),
  web: null,
  ...over,
});

const ANSWER =
  "Two proven examples back this up. @wheelthrown_ana opened on the finished vase and rewound, and Kiln.Notes cut " +
  "straight to the crack. A glaze.dailytips account is not one of them.";

describe("runChatAgentStream [library prefetch]", () => {
  it("round 1 is seeded with the search and its result, and is offered neither search_corpus nor emit_card", async () => {
    const seed = await prefetch();
    const stream = scripted([[text(ANSWER)]]);
    const { input } = harness();
    const res = await runChatAgentStream(input({ prefetched: seed }), deps(stream));

    expect(stream).toHaveBeenCalledTimes(1);
    const msgs = stream.seen[0]!.messages as Msg[];
    const [user, assistant, tool] = msgs.slice(-3);
    expect(user).toEqual({ role: "user", content: "[bundle] what makes a pottery reel get rewatched?" });
    expect(assistant).toEqual({
      role: "assistant",
      content: null,
      tool_calls: [{ id: PREFETCH_CALL_ID, type: "function", function: { name: "search_corpus", arguments: JSON.stringify({ query: QUERY }) } }],
    });
    expect(tool!.role).toBe("tool");
    expect(tool!.tool_call_id).toBe(PREFETCH_CALL_ID);
    const result = JSON.parse(tool!.content!) as Record<string, unknown>;
    // Today's result, untouched, plus the one app note.
    const { app_note, ...rest } = result;
    expect(rest).toEqual(JSON.parse(seed.content));
    expect(app_note).toMatch(/ran this search before you spoke/);
    expect(app_note).toMatch(/HONESTY ABOUT PROOF/);
    // Its Sources show only the creators the answer names (walk 2026-12-11: rows used as proof, unnamed, showed none).
    expect(app_note).toMatch(/name its creator by the handle/);
    // Creator-facing words (ruling, fix round 2): the library of proven videos, never "corpus".
    expect(app_note).toMatch(/library of proven videos/);
    expect(app_note).toMatch(/never .*corpus/);

    const offered = toolNames(stream.seen[0]!);
    expect(offered).not.toContain("search_corpus");
    expect(offered).not.toContain("emit_card");
    expect(offered).toEqual(expect.arrayContaining(["ask_user", "request_input"]));
    expect(res.toolCalls).toEqual([{ name: "search_corpus", ran: true, note: "prefetch" }]);
  });

  // Ruling (fix round 2): no library step on a prefetched turn, live or stored; the Sources card carries the proof.
  it("a prefetched turn shows no library step, even with its Sources", async () => {
    const events: string[] = [];
    const stream = scripted([[text(ANSWER)]], events);
    const h = harness(events);
    await runChatAgentStream(h.input({ prefetched: await prefetch() }), deps(stream));
    expect(h.frames).toEqual([]);
    expect(events.filter((e) => !e.startsWith("token"))).toEqual(["round 1", "block corpus-references"]);
  });

  it("the seed counts as the turn's first search: the same query later is refused as a repeat, and later rounds offer both tools again", async () => {
    const executeCorpus = vi.fn(executeCorpusSearch);
    const web: WebRunner = vi.fn(async () => ({ ok: true as const, answer: "It changed last week." }));
    const stream = scripted([
      [call("web_search", { question: "did the rewatch metric change?" })],
      [call("search_corpus", { query: QUERY }, "c2")],
      [text(ANSWER)],
    ]);
    const { input } = harness();
    const res = await runChatAgentStream(input({ prefetched: await prefetch() }), deps(stream, { web, executeCorpus }));

    expect(stream).toHaveBeenCalledTimes(3);
    expect(toolNames(stream.seen[0]!)).toContain("web_search");
    expect(toolNames(stream.seen[1]!)).toEqual(expect.arrayContaining(["search_corpus", "emit_card"]));
    expect(executeCorpus).not.toHaveBeenCalled();
    const refusal = (stream.seen[2]!.messages as Msg[]).find((m) => m.role === "tool" && m.tool_call_id === "c2");
    expect(refusal?.content).toMatch(/already ran this exact search/);
    expect(res.toolCalls).toContainEqual({ name: "search_corpus", ran: false, note: "repeat search" });
  });

  it("Sources hold only the rows the answer names, sent after its last word, under it, apart from the turn's blocks", async () => {
    const events: string[] = [];
    const stream = scripted([[text(ANSWER.slice(0, 60)), text(ANSWER.slice(60))]], events);
    const h = harness(events);
    const res = await runChatAgentStream(h.input({ prefetched: await prefetch() }), deps(stream));

    expect(h.blocks).toHaveLength(1);
    const block = h.blocks[0] as { type: string; props: { under?: boolean; query: string; warrant: string; sources: Array<{ handle: string }> } };
    expect(block.type).toBe("corpus-references");
    // In the rows' own order; "glaze.dailytips" is another word, not glaze.daily.
    expect(block.props.sources.map((s) => s.handle)).toEqual(["wheelthrown_ana", "kiln.notes"]);
    expect(block.props.under).toBe(true);
    expect(block.props.warrant).toBe("topical");
    // The creator's own ask, never the earlier ask or the niche the search also used.
    expect(block.props.query).toBe(ASK);
    expect(events.lastIndexOf("token")).toBeLessThan(events.indexOf("block corpus-references"));
    expect(res.afterText).toEqual([block]);
    expect(res.uiBlocks).toEqual([]);
    const v = validateBlock(block);
    expect(v.ok).toBe(true);
    expect(v.ok && (v.block.props as { under?: boolean }).under).toBe(true);
  });

  it("an answer that names none of them, or rows with no warrant, shows no Sources and no step", async () => {
    for (const [rows, words] of [
      [ON_SUBJECT, "You're welcome. Good luck with the next firing."],
      [OFF_SUBJECT, ANSWER],
    ] as const) {
      const stream = scripted([[text(words)]]);
      const h = harness();
      const seed = await prefetch(rows);
      const res = await runChatAgentStream(h.input({ prefetched: seed }), deps(stream));
      expect(h.blocks).toEqual([]);
      expect(h.frames).toEqual([]);
      expect(res).not.toHaveProperty("afterText");
    }
  });

  it("ignored outside router mode, on a sealed visitor's turn and beside a routed run: the requests are byte-identical", async () => {
    const seed = await prefetch();
    const cases: Array<[string, Partial<ChatAgentStreamInput>, Partial<ChatAgentStreamDeps>]> = [
      ["not router mode", { routerMode: false }, {}],
      ["sealed visitor", {}, { sealedVisitor: true }],
      ["routed run", { routed: { kind: "run", skill: "hooks", args: { topic: "pottery" }, alsoAnswer: false } }, {}],
    ];
    for (const [, over, depsOver] of cases) {
      const run = async (withSeed: boolean) => {
        const stream = scripted([[text(ANSWER)]]);
        const h = harness();
        const res = await runChatAgentStream(h.input({ ...over, ...(withSeed ? { prefetched: seed } : {}) }), deps(stream, depsOver));
        return { seen: JSON.stringify(stream.seen), frames: h.frames, blocks: h.blocks, res };
      };
      const without = await run(false);
      const withSeed = await run(true);
      expect(withSeed.seen).toBe(without.seen);
      expect(withSeed.frames).toEqual(without.frames);
      expect(withSeed.blocks).toEqual(without.blocks);
      expect(withSeed.res.toolCalls).toEqual(without.res.toolCalls);
    }
  });
});

describe("rowsNamedIn", () => {
  const rows = (...handles: string[]) => handles.map((handle) => ({ handle }) as unknown as RetrievedExample);
  const named = (text: string, ...handles: string[]) => rowsNamedIn(text, rows(...handles)).map((r) => r.handle);

  it("a handle, with or without the @, in any case, as a word of its own", () => {
    expect(named("@Wheelthrown_Ana opened on the vase.", "wheelthrown_ana")).toEqual(["wheelthrown_ana"]);
    expect(named("kiln.notes cut to the crack.", "kiln.notes")).toEqual(["kiln.notes"]);
    expect(named("A glaze.dailytips account.", "glaze.daily")).toEqual([]);
    expect(named("Not ana.", "ana.b")).toEqual([]);
  });

  // A probe answer named a creator by a name made of the handle's words, not by the handle.
  it("a handle written as a name: capitalized words that spell it", () => {
    expect(named("Mara Quill's glaze tutorials run that length.", "maraquill")).toEqual(["maraquill"]);
    expect(named("As Juno Frames showed, the ending matters.", "juno.frames")).toEqual(["juno.frames"]);
    expect(named("Quiet Clay Lessons proved it.", "quietclaylessons")).toEqual(["quietclaylessons"]);
  });

  it("ordinary words that happen to spell a handle are not a name", () => {
    expect(named("Quiet clay lessons work for this.", "quietclaylessons")).toEqual([]);
    expect(named("mara quill in lower case is not a name here", "maraquill")).toEqual([]);
  });
});
