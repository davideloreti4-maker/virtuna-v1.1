/**
 * A chat turn's own work as checkpoints (spec 2026-12-07 §3.3): the loop's existing step frames and web
 * sources, through the real recorder, become "Searched the web: …", "Read these pages"; a dispatched
 * skill reports its run's end (`onSkillEnd`). The streamed model, the web runner and the skills' engines
 * are the loop's I/O edges and are scripted; the loop and the recorder are real.
 *
 * The generator cases ("a dispatched generator's end") run the REAL hooks skill and runner (the one
 * SKILL_TOOLS binds), so the stage order the recorder reads is the runner's own; only Qwen, retrieval,
 * the query distiller, the assembler and the scorers are faked, as the hooks route's step test fakes
 * them (hooks/__tests__/route-steps.test.ts).
 *
 * (`chat-agent-loop-steps.test.ts` beside it holds the loop's own `step` frames, #673.)
 */
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { RetrievedExample } from "@/lib/grounding/types";

vi.mock("@/lib/engine/qwen/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/engine/qwen/client")>()),
  getQwenClient: vi.fn(),
}));
vi.mock("@/lib/engine/flash/run-flash-text-mode", () => ({ runFlashTextMode: vi.fn(), runFlashTextModeBatch: vi.fn() }));
vi.mock("@/lib/audience/characterize-content", () => ({ characterizeContent: vi.fn() }));
vi.mock("@/lib/tools/runners/predicted-pin", () => ({ pinPredictedSignature: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/kc/assembler", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/kc/assembler")>()),
  // The corpus rides the bundle, as the runner's single-source tests stub it (so the runner announces its source).
  assembleBundle: vi.fn(
    (input: { corpus?: string }) => `PROFILE\n\nGrounded examples:\n<<<USER_CONTENT>>>\n${input.corpus ?? ""}\n<<<END_USER_CONTENT>>>\n\nASK`,
  ),
}));
vi.mock("@/lib/grounding/distill-query", () => ({ distillSearchQuery: vi.fn(async (q: string) => q) }));
vi.mock("@/lib/grounding/retrieve", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/grounding/retrieve")>()),
  retrieveCachedExamples: vi.fn(),
}));

import { runChatAgentStream, type ChatAgentStreamDeps, type ChatAgentStreamInput, type StreamChunk, type StreamingChatComplete } from "@/lib/tools/chat-agent-loop";
import { SKILL_TOOLS, type SkillTool } from "@/lib/tools/skill-dispatch";
import type { WebRunner } from "@/lib/tools/web-tool";
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { retrieveCachedExamples } from "@/lib/grounding/retrieve";

afterEach(() => vi.unstubAllEnvs());

/** A generator: a turn that binds one can make things, so it is not `unbound`. */
const hooks: SkillTool = {
  name: "generate_hooks",
  skillKey: "hooks",
  schema: { type: "function", function: { name: "generate_hooks", parameters: { type: "object", properties: {} } } },
  run: vi.fn(async () => ({ blocks: [], warnings: [] })),
};
/** read_concept as SKILL_TOOLS binds it: its primary argument is the draft (a non-generator). */
const read = (run: SkillTool["run"]): SkillTool => ({
  name: "read_concept",
  skillKey: "read",
  primaryArg: "draft",
  schema: { type: "function", function: { name: "read_concept", parameters: { type: "object", properties: { draft: { type: "string" } } } } },
  run,
});
const textChunk = (s: string): StreamChunk => ({ choices: [{ delta: { content: s } }] });
const toolCall = (index: number, id: string, name: string, args: string): StreamChunk => ({
  choices: [{ delta: { tool_calls: [{ index, id, function: { name, arguments: args } }] } }],
});
function scripted(rounds: StreamChunk[][]) {
  let i = 0;
  const fn = vi.fn(async (_params: Record<string, unknown>) => {
    const chunks = rounds[Math.min(i++, rounds.length - 1)] ?? [];
    return (async function* () {
      for (const c of chunks) yield c;
    })();
  });
  return fn as typeof fn & StreamingChatComplete;
}
const input = (over: Partial<ChatAgentStreamInput> = {}): ChatAgentStreamInput => ({
  ask: "when should I post this week?",
  context: { platform: "tiktok", profileRow: null, audience: null },
  systemPrompt: "sys",
  onToken: vi.fn(),
  onBlock: vi.fn(),
  ...over,
});

describe("a chat turn's own work, through the real recorder", () => {
  it("a web lookup: 'Searched the web' with its question, then 'Read these pages' with the domains its sources name", async () => {
    const stream = scripted([[toolCall(0, "w1", "web_search", '{"question":"best time to post on TikTok"}')], [textChunk("Mornings.")]]);
    const web: WebRunner = async () => ({ ok: true as const, answer: "Mornings.", sources: [{ url: "https://www.later.com/blog/x", title: "Later" }] });
    const frames: string[] = [];
    const recorder = createRunRecorder({ skill: "chat", send: (event) => frames.push(event) });
    await runChatAgentStream(
      input({ onStep: (f) => recorder.send("step", f), onBlock: (b) => recorder.send("block", { block: b }) }),
      { streamComplete: stream, model: "test-model", seed: 1, skills: [hooks], web },
    );
    expect(recorder.steps().map((s) => [s.words, s.status])).toEqual([
      ["Searched the web", "done"],
      ["Read these pages", "done"],
    ]);
    expect(recorder.steps()[0]!.evidence).toEqual({ query: "best time to post on TikTok" });
    expect(recorder.steps()[1]!.evidence).toEqual({ pages: ["later.com"] });
    // The live line's own frames still go out, beside the checkpoints.
    expect(frames).toContain("step");
    expect(frames).toContain("run-step");
  });

  it("a dispatched read reports its run's end: ok, then not ok", async () => {
    const ended: Array<[string, boolean]> = [];
    const okStream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"I spent $40 on meal prep."}')], [textChunk("It lands.")]]);
    await runChatAgentStream(input({ onSkillEnd: (skill, ok) => ended.push([skill, ok]) }), {
      streamComplete: okStream,
      model: "test-model",
      seed: 1,
      skills: [hooks, read(vi.fn(async () => ({ blocks: [], warnings: [] })))],
      web: null,
    });
    const failStream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"x"}')], [textChunk("That did not run.")]]);
    await runChatAgentStream(input({ onSkillEnd: (skill, ok) => ended.push([skill, ok]) }), {
      streamComplete: failStream,
      model: "test-model",
      seed: 1,
      skills: [
        hooks,
        read(
          vi.fn(async () => {
            throw new Error("engine down");
          }),
        ),
      ],
      web: null,
    });
    expect(ended).toEqual([
      ["read", true],
      ["read", false],
    ]);
  });

  it("the dispatched read as one checkpoint, through the recorder", async () => {
    const stream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"I spent $40 on meal prep."}')], [textChunk("It lands.")]]);
    const recorder = createRunRecorder({ skill: "chat", send: () => {} });
    await runChatAgentStream(
      input({ onDispatch: (skill) => recorder.send("dispatch", { skill }), onSkillEnd: (skill, ok) => recorder.skillEnd(skill, ok) }),
      { streamComplete: stream, model: "test-model", seed: 1, skills: [hooks, read(vi.fn(async () => ({ blocks: [], warnings: [] })))], web: null },
    );
    expect(recorder.steps()).toEqual([{ id: "run", words: "Read it past your audience", status: "done" }]);
  });

  it("a listener that throws never stops the turn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const stream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"x"}')], [textChunk("It lands.")]]);
    const res = await runChatAgentStream(
      input({
        onSkillEnd: () => {
          throw new Error("listener down");
        },
      }),
      { streamComplete: stream, model: "test-model", seed: 1, skills: [hooks, read(vi.fn(async () => ({ blocks: [], warnings: [] })))], web: null },
    );
    expect(res.text).toBe("It lands.");
    warn.mockRestore();
  });

  it("a run Stop cancelled reports no end, whether it returns or throws: that end was the turn's, not the run's", async () => {
    const ended: Array<[string, boolean]> = [];
    for (const outcome of ["returns", "throws"] as const) {
      const stop = new AbortController();
      const stream = scripted([[toolCall(0, "r1", "read_concept", '{"draft":"x"}')], [textChunk("It lands.")]]);
      const cancelled = read(
        vi.fn(async () => {
          stop.abort();
          if (outcome === "throws") throw new Error("cancelled");
          return { blocks: [], warnings: [] };
        }),
      );
      await runChatAgentStream(input({ onSkillEnd: (skill, ok) => ended.push([skill, ok]) }), {
        streamComplete: stream,
        model: "test-model",
        seed: 1,
        skills: [hooks, cancelled],
        web: null,
        signal: stop.signal,
      });
    }
    expect(ended).toEqual([]);
  });
});

// ── A dispatched generator's end: the real hooks skill and runner ─────────────────────────────────

const SOURCE: RetrievedExample = {
  teardownId: "td-1",
  handle: "nia.makes",
  videoUrl: "https://www.tiktok.com/@nia.makes/video/7300000000000000001",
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
const hook = (i: number) => ({
  hookLine: `Hook line number ${i} about cheap student meals`,
  mechanism: "Confession first, then the fix.",
  seedHook: `Seed ${i}`,
  channel: "spoken",
  needsTake: false,
  personaStops: 8 - i,
  stopQuote: "Wait, how much?",
  sourceIndex: 1,
});
/** Qwen answers the hooks writer with these hooks. */
function writerReturns(hooks: unknown[]) {
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: JSON.stringify({ hooks }) } }] });
  (getQwenClient as Mock).mockReturnValue({ chat: { completions: { create } } });
}
const REAL_HOOKS = SKILL_TOOLS.find((s) => s.skillKey === "hooks")!;
const REAL_READ = SKILL_TOOLS.find((s) => s.skillKey === "read")!;
/** The till as the route wires it, admitting every run: the ledger is I/O. */
const billing: NonNullable<ChatAgentStreamDeps["billing"]> = { gate: async () => ({ allowed: true }), bill: async () => {} };

/**
 * A turn wired to the recorder exactly as the chat route wires it (route.ts: the context's onStage,
 * onEvidence, onSource, onFind; onDispatch, onStep, onBlock, onSkillEnd), with the model calling each tool in
 * `calls` in its own round, then writing a closing line.
 */
async function turn(skills: SkillTool[], calls: Array<[name: string, args: object]>, web: WebRunner | null = null) {
  const sent: Array<[string, string, string]> = [];
  const recorder = createRunRecorder({
    skill: "chat",
    send: (event, data) => {
      if (event !== "run-step") return;
      const s = data as { id: string; status: string; words: string };
      sent.push([s.id, s.status, s.words]);
    },
  });
  const ended: Array<[string, boolean]> = [];
  const stream = scripted([...calls.map(([name, args], i) => [toolCall(0, `c${i}`, name, JSON.stringify(args))]), [textChunk("Here they are.")]]);
  await runChatAgentStream(
    input({
      ask: "hooks for meal prep",
      context: {
        platform: "tiktok",
        profileRow: null,
        audience: null,
        onStage: (name, status) => recorder.send("stage", { name, status }),
        onEvidence: (evidence) => recorder.send("evidence", evidence),
        onSource: (proof) => recorder.send("source", proof),
        onFind: (find) => recorder.found(find),
      },
      onDispatch: (skill) => recorder.send("dispatch", { skill }),
      onStep: (frame) => recorder.send("step", frame),
      onBlock: (block) => recorder.send("block", { block }),
      onSkillEnd: (skill, ok) => {
        ended.push([skill, ok]);
        recorder.skillEnd(skill, ok);
      },
    }),
    { streamComplete: stream, model: "test-model", seed: 1, skills, web, billing },
  );
  return { steps: recorder.steps().map((s) => [s.id, s.status, s.words]), list: recorder.steps(), sent, ended };
}

describe("a dispatched generator's end (the real hooks skill and runner)", () => {
  beforeEach(() => {
    vi.stubEnv("GROUNDING_HOOKS_ENABLED", "true");
    (retrieveCachedExamples as Mock).mockResolvedValue({
      examples: [SOURCE],
      enough: true,
      stats: { matched: 1, good: 1, minRows: 1, minSimilarity: 0, rank: "structural", archetypes: 1 },
    });
  });

  it("cards made: its end is ok, and its finished list is left as it is", async () => {
    writerReturns([hook(1), hook(2), hook(3)]);
    const { steps, list, ended, sent } = await turn([REAL_HOOKS], [["generate_hooks", { topic: "meal prep" }]]);
    expect(ended).toEqual([["hooks", true]]);
    expect(steps).toEqual([
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "done", "Wrote hooks on its shape"],
    ]);
    // The dispatched run's find report (skill-dispatch → runner → seam): the compared cover on the find
    // step, sent as its own run-step before the pick; the picked video's views in its chip.
    expect(sent.slice(0, 2)).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
    ]);
    expect(list[0]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/cover.jpg" }] });
    expect(list[1]!.evidence!.source).toMatchObject({ handle: "nia.makes", metric: "2.1M views" });
    expect(sent.some(([, status]) => status === "failed")).toBe(false);
  });

  it("no card made (the writer returned none): its end is NOT ok, and its last step gets the cross in its working words", async () => {
    writerReturns([]);
    const { steps, list, ended, sent } = await turn([REAL_HOOKS], [["generate_hooks", { topic: "meal prep" }]]);
    expect(ended).toEqual([["hooks", false]]);
    expect(sent.slice(-2)).toEqual([
      ["write", "done", "Wrote hooks on its shape"],
      ["write", "failed", "Writing hooks on its shape"],
    ]);
    expect(steps).toEqual([
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "failed", "Writing hooks on its shape"],
    ]);
    expect(list[1]!.evidence!.source).toEqual(expect.objectContaining({ handle: "nia.makes", metric: "2.1M views" }));
  });

  it("it threw after every stage had ended: the loop goes on, and the last step gets the cross in its working words", async () => {
    writerReturns([hook(1), hook(2), hook(3)]);
    const throwsAfter: SkillTool = {
      ...REAL_HOOKS,
      run: async (args, ctx) => {
        await REAL_HOOKS.run(args, ctx);
        throw new Error("a card failed validation");
      },
    };
    const { steps, ended } = await turn([throwsAfter], [["generate_hooks", { topic: "meal prep" }]]);
    expect(ended).toEqual([["hooks", false]]);
    expect(steps.at(-1)).toEqual(["write", "failed", "Writing hooks on its shape"]);
    expect(steps.filter(([, status]) => status === "failed")).toHaveLength(1);
  });

  it("the cross never reaches the chat's own lookup or a previous dispatch's finished run", async () => {
    writerReturns([]);
    const web: WebRunner = async () => ({ ok: true as const, answer: "Mornings.", sources: [{ url: "https://www.later.com/blog/x", title: "Later" }] });
    const readOk: SkillTool = { ...REAL_READ, run: async () => ({ blocks: [], warnings: [] }) };
    const { steps, list, ended } = await turn(
      [REAL_HOOKS, readOk],
      [
        ["web_search", { question: "best time to post on TikTok" }],
        ["read_concept", { draft: "I spent $40 on meal prep." }],
        ["generate_hooks", { topic: "meal prep" }],
      ],
      web,
    );
    expect(ended).toEqual([
      ["read", true],
      ["hooks", false],
    ]);
    expect(steps).toEqual([
      ["tool:1:0", "done", "Searched the web"],
      ["tool:1:0:read", "done", "Read these pages"],
      ["run", "done", "Read it past your audience"],
      ["2:find", "done", "Looked through proven videos"],
      ["2:source", "done", "Picked the video to build on"],
      ["2:write", "failed", "Writing hooks on its shape"],
    ]);
    expect(list.find((s) => s.id === "2:source")!.evidence!.source).toEqual(expect.objectContaining({ handle: "nia.makes", metric: "2.1M views" }));
  });
});
