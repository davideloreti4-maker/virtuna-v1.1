import { HOOK_CARD, callRound, db, hold, hookRuns, kept, ledger, lastRequest, post, readAll, requestAt, script, seedTurn, signInAnonymously, textRound } from "./turn-harness";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Route } from "@/lib/tools/router/route-schema";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { setStopFlag } from "@/lib/threads/stop-flags";

/**
 * route-router.test.ts — the chat route under CHAT_ROUTER (Part 2, Task 6). Each typed signed-in turn gets one router
 * call, `decideRoute` turns it into a run, a field, an ask-back panel or plain chat, and the loop executes it in router
 * mode. An answer to a panel is resolved from the STORED block. Real: the route, the loop, decide.ts, ask-user.ts, the
 * message helpers. Faked: the router's model call (`routeTurn`, scripted per test) and the harness's I/O.
 */
vi.mock("@/lib/tools/router/router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tools/router/router")>()),
  routeTurn: vi.fn(),
}));
import { routeTurn } from "@/lib/tools/router/router";

const TURN = "3c9e7a10-1a2b-4c3d-8e4f-5a6b7c8d9e01";
const NEXT = "4d0f8b21-2b3c-4d4e-9f50-6b7c8d9e0f12";

const route = (r: Partial<Route> & Pick<Route, "route" | "confidence">): Route => ({
  topic: null,
  count: null,
  source: null,
  anchor: null,
  rewrite: false,
  also_answer: false,
  missing: [],
  ...r,
});
const routerSays = (r: Route | null) =>
  (routeTurn as Mock).mockResolvedValue(r ? { route: r, ms: 7 } : { route: null, ms: 2500, error: "router timeout after 2500 ms" });

type Frame = { event: string; data: Record<string, unknown> };
const frames = (sse: string): Frame[] =>
  sse
    .split("\n\n")
    .filter((c) => c.startsWith("event: "))
    .map((c) => {
      const [e, d] = c.split("\n");
      return { event: e!.slice(7), data: JSON.parse(d!.slice(6)) as Record<string, unknown> };
    });
const ofEvent = (sse: string, event: string) => frames(sse).filter((f) => f.event === event);
const blocksOf = (sse: string) => ofEvent(sse, "block").map((f) => f.data.block as { type: string; props: Record<string, unknown> });
const toolNames = (i = 0) => ((requestAt(i).tools as Array<{ function: { name: string } }> | undefined) ?? []).map((t) => t.function.name);
const userProps = () =>
  db()
    .userRows("thread-1")
    .map((r) => (r.body as { blocks: Array<{ props: Record<string, unknown> }> }).blocks[0]!.props);
/** The props of the turn's stored text row (the closing round's markdown). */
const storedText = (turnId: string) => {
  const row = db().tables.messages!.find((r) => r.id === deriveRowId(turnId, "text"));
  return (row?.body as { blocks: Array<{ type: string; props: Record<string, unknown> }> } | undefined)?.blocks[0]?.props;
};
const storedPanel = () => {
  const row = db().tables.messages!.find((r) => r.id === deriveRowId(TURN, "blocks"));
  return (row?.body as { blocks: Array<{ type: string; props: { askId: string; origin: string } }> } | undefined)?.blocks[0];
};

beforeEach(() => {
  (routeTurn as Mock).mockReset();
  routerSays(route({ route: "chat", confidence: 0.95 }));
});

describe("CHAT_ROUTER unset (today)", () => {
  it("no router call; the model is offered the generators", async () => {
    vi.stubEnv("CHAT_ROUTER", "");
    script([textRound("Here you go.")]);
    await readAll(await post({ ask: "5 hooks about meal prep for students" }));
    expect(routeTurn).not.toHaveBeenCalled();
    expect(toolNames()).toContain("generate_hooks");
    expect(toolNames()).not.toContain("ask_user");
  });

  it("a run the model makes itself: the closing text is stored as today, with no sideAnswer marker", async () => {
    vi.stubEnv("CHAT_ROUTER", "");
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "hooks about meal prep, and how often should I post?", turnId: TURN }));
    expect(hookRuns).toHaveLength(1);
    expect(storedText(TURN)).toEqual({ text: "Five hooks are up.", origin: "chat-agent" });
    expect(sse).not.toContain("sideAnswer");
  });
});

describe("CHAT_ROUTER=on", () => {
  beforeEach(() => {
    vi.stubEnv("CHAT_ROUTER", "on");
  });

  it("router says hooks 0.95 with a topic: certain predispatch, the hooks run gets the topic, the model has no generate_hooks", async () => {
    routerSays(route({ route: "hooks", topic: "meal prep for students", count: 5, confidence: 0.95 }));
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    script([textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "5 hooks about meal prep for students", turnId: TURN }));
    const lines = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat route"));
    logs.mockRestore();
    expect(routeTurn).toHaveBeenCalledTimes(1);
    expect(routeTurn).toHaveBeenCalledWith(expect.objectContaining({ message: "5 hooks about meal prep for students", armed: null }));
    expect(ofEvent(sse, "predispatch").map((f) => f.data)).toEqual([{ skill: "hooks", certain: true }]);
    expect(hookRuns).toEqual([{ topic: "meal prep for students", count: 5 }]);
    expect(ledger).toEqual([{ action: "hooks" }]);
    expect(toolNames()).not.toContain("generate_hooks");
    expect(toolNames()).toContain("ask_user");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"decision":"run"');
    expect(lines[0]).toContain('"skill":"hooks"');
    expect(lines[0]).toContain('"route":"hooks"');
  });

  // ── The side question's answer (Task 13) ──

  it("a routed run whose message also asks a question: the predispatch says so, and the stored answer is marked", async () => {
    routerSays(route({ route: "hooks", topic: "meal prep", count: 5, also_answer: true, confidence: 0.95 }));
    script([textRound("Post four or five times a week.")]);
    const sse = await readAll(await post({ ask: "hooks about meal prep, and how often should I post?", turnId: TURN }));
    expect(ofEvent(sse, "predispatch").map((f) => f.data)).toEqual([{ skill: "hooks", certain: true, sideAnswer: true }]);
    expect(hookRuns).toEqual([{ topic: "meal prep", count: 5 }]);
    expect(storedText(TURN)).toEqual({ text: "Post four or five times a week.", origin: "chat-agent", sideAnswer: true });
  });

  it("a plain routed run: no marker on the frame or on the stored closing line", async () => {
    routerSays(route({ route: "hooks", topic: "meal prep", count: 5, confidence: 0.95 }));
    script([textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "5 hooks about meal prep", turnId: TURN }));
    expect(ofEvent(sse, "predispatch").map((f) => f.data)).toEqual([{ skill: "hooks", certain: true }]);
    expect(storedText(TURN)).toEqual({ text: "Five hooks are up.", origin: "chat-agent" });
  });

  it("Stop while the side answer streams: the words that streamed are kept, still marked", async () => {
    routerSays(route({ route: "hooks", topic: "meal prep", count: 5, also_answer: true, confidence: 0.95 }));
    const release = hold(1, [{ text: "Post four or five times a week " }], [{ text: "and keep the days steady." }]);
    const stop = new AbortController();
    const res = await post({ ask: "hooks about meal prep, and how often should I post?", turnId: TURN }, { signal: stop.signal });
    const reading = readAll(res).catch(() => "");
    await setStopFlag("u1", TURN);
    stop.abort();
    release();
    await reading;
    await Promise.all(kept);
    expect(storedText(TURN)).toEqual({ text: "Post four or five times a week", origin: "chat-agent", sideAnswer: true });
  });

  it("a Stop pressed while the router call is out ends the turn there: no run, no model call, saved as stopped", async () => {
    let answerRouter!: (r: { route: Route; ms: number }) => void;
    (routeTurn as Mock).mockReturnValue(new Promise((resolve) => (answerRouter = resolve)));
    script([textRound("Five hooks are up.")]);
    const res = await post({ ask: "5 hooks about meal prep for students", turnId: TURN });
    const reading = readAll(res);
    await setStopFlag("u1", TURN);
    answerRouter({ route: route({ route: "hooks", topic: "meal prep for students", count: 5, confidence: 0.95 }), ms: 2000 });
    const sse = await reading;
    await Promise.all(kept);
    expect(routeTurn).toHaveBeenCalledTimes(1);
    expect(hookRuns).toEqual([]);
    expect(ledger).toEqual([]);
    expect(lastRequest()).toBeUndefined();
    expect(ofEvent(sse, "predispatch")).toEqual([]);
    expect(sse).not.toContain("event: done");
    const status = db().tables.messages!.find((r) => r.id === deriveRowId(TURN, "status"));
    expect((status?.body as { blocks: Array<{ props: { status: string } }> } | undefined)?.blocks[0]!.props.status).toBe("stopped");
  });

  it("router says chat: no predispatch, no run, the model answers", async () => {
    routerSays(route({ route: "chat", confidence: 0.93 }));
    script([textRound("Post the night-shift one first.")]);
    const sse = await readAll(await post({ ask: "which of these should I post first?" }));
    expect(routeTurn).toHaveBeenCalledTimes(1);
    expect(ofEvent(sse, "predispatch")).toEqual([]);
    expect(hookRuns).toEqual([]);
    expect(ledger).toEqual([]);
    expect(sse).toContain("night-shift one first");
    expect(toolNames()).not.toContain("generate_hooks");
  });

  it("router says hooks 0.6: one router panel block, no model call, the blocks row is written", async () => {
    routerSays(route({ route: "hooks", topic: "meal prep", confidence: 0.6 }));
    const sse = await readAll(await post({ ask: "maybe something on meal prep", turnId: TURN }));
    const blocks = blocksOf(sse);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.type).toBe("ask-user");
    expect(blocks[0]!.props.origin).toBe("router");
    expect(lastRequest()).toBeUndefined();
    expect(ofEvent(sse, "predispatch")).toEqual([]);
    expect(hookRuns).toEqual([]);
    expect(storedPanel()?.type).toBe("ask-user");
    expect(storedPanel()?.props.origin).toBe("router");
    expect(sse).toContain("event: done");
  });

  it("an answer picking the panel's run option: no router call, the hooks run gets the stored topic, the user row keeps the answer", async () => {
    routerSays(route({ route: "hooks", topic: "meal prep", confidence: 0.6 }));
    await readAll(await post({ ask: "maybe something on meal prep", turnId: TURN }));
    const askId = storedPanel()!.props.askId;
    (routeTurn as Mock).mockClear();

    script([textRound("Hooks are up.")]);
    const answer = { askId, picks: [{ q: 0, options: [0] }] };
    const sse = await readAll(await post({ ask: "Make hooks", turnId: NEXT, answer }));
    expect(routeTurn).not.toHaveBeenCalled();
    expect(ofEvent(sse, "predispatch").map((f) => f.data)).toEqual([{ skill: "hooks", certain: true }]);
    expect(hookRuns).toEqual([{ topic: "meal prep" }]);
    expect(ledger).toEqual([{ action: "hooks" }]);
    expect(userProps().at(-1)).toEqual({ text: "Make hooks", answer });
  });

  it('an answer picking "Just answer": no run, the model\'s bundle carries the stored original ask', async () => {
    routerSays(route({ route: "hooks", topic: "meal prep", confidence: 0.6 }));
    await readAll(await post({ ask: "is meal prep content worth making hooks for", turnId: TURN }));
    const askId = storedPanel()!.props.askId;
    (routeTurn as Mock).mockClear();

    script([textRound("It is crowded, but the night-shift angle is open.")]);
    const sse = await readAll(await post({ ask: "Just answer", turnId: NEXT, answer: { askId, picks: [{ q: 0, options: [1] }] } }));
    expect(routeTurn).not.toHaveBeenCalled();
    expect(ofEvent(sse, "predispatch")).toEqual([]);
    expect(hookRuns).toEqual([]);
    expect(ledger).toEqual([]);
    const live = (requestAt(0).messages as Array<{ role: string; content: string }>).at(-1)!;
    expect(live.role).toBe("user");
    expect(live.content).toContain("is meal prep content worth making hooks for");
    expect(live.content).not.toContain("Just answer");
    expect(userProps().at(-1)).toMatchObject({ text: "Just answer", answer: { askId } });
  });

  it("an answer naming an unknown askId is a typed message: the router is called, nothing stored as an answer", async () => {
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    script([textRound("Sure, tell me more.")]);
    await readAll(
      await post({ ask: "Make hooks", answer: { askId: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d", picks: [{ q: 0, options: [0] }] } }),
    );
    const ignored = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat ask answer ignored"));
    logs.mockRestore();
    expect(routeTurn).toHaveBeenCalledTimes(1);
    expect(routeTurn).toHaveBeenCalledWith(expect.objectContaining({ message: "Make hooks" }));
    expect(userProps().at(-1)).toEqual({ text: "Make hooks" });
    expect(ignored).toHaveLength(1);
  });

  it("a sealed visitor: no router call (today's guarded path)", async () => {
    signInAnonymously();
    script([textRound("Hi there.")]);
    const sse = await readAll(await post({ ask: "5 hooks about meal prep" }));
    expect(routeTurn).not.toHaveBeenCalled();
    expect(ofEvent(sse, "predispatch")).toEqual([]);
    expect(toolNames()).not.toContain("ask_user");
  });

  it("a script chip with an anchor: the router is called armed, no panel, a certain script predispatch", async () => {
    routerSays(route({ route: "script", topic: "night shift meals", confidence: 0.95 }));
    script([textRound("Done.")]);
    const anchor = "The cafeteria locks at 2am. My shift ends at 7.";
    const sse = await readAll(await post({ ask: "Draft a short-form script for this.", skill: "script", anchor }));
    expect(routeTurn).toHaveBeenCalledWith(expect.objectContaining({ armed: "script" }));
    expect(blocksOf(sse).filter((b) => b.type === "ask-user")).toEqual([]);
    expect(ofEvent(sse, "predispatch").map((f) => f.data)).toEqual([{ skill: "script", certain: true }]);
  });

  it("a hooks chip with an anchor, router at 0.6: no panel, a run with the anchor", async () => {
    // The harness binds hooks and ideas only (a script run would reach the real engine), so the run is checked here.
    routerSays(route({ route: "hooks", topic: "night shift meals", confidence: 0.6 }));
    script([textRound("Hooks are up.")]);
    const anchor = "The cafeteria locks at 2am. My shift ends at 7.";
    const sse = await readAll(await post({ ask: "Write some scroll-stopping hooks for this.", skill: "hooks", anchor }));
    expect(routeTurn).toHaveBeenCalledWith(expect.objectContaining({ armed: "hooks" }));
    expect(blocksOf(sse).filter((b) => b.type === "ask-user")).toEqual([]);
    expect(hookRuns).toEqual([{ topic: "night shift meals", anchor }]);
    expect(ledger).toEqual([{ action: "hooks" }]);
  });

  it("the router call throws and the old guess hits: a confirm panel, nothing runs", async () => {
    (routeTurn as Mock).mockRejectedValue(new Error("boom"));
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    const sse = await readAll(await post({ ask: "rewrite my hooks about meal prep", turnId: TURN }));
    const lines = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat route"));
    logs.mockRestore();
    const blocks = blocksOf(sse);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.type).toBe("ask-user");
    expect(lastRequest()).toBeUndefined();
    expect(hookRuns).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("fallback");
  });

  it("a router timeout on an unmistakable ask still runs it: certain predispatch, a dispatch, the log says fallback certain", async () => {
    routerSays(null);
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    script([textRound("Five hooks are up.")]);
    const sse = await readAll(await post({ ask: "5 hooks about meal prep for students", turnId: TURN }));
    const lines = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat route"));
    logs.mockRestore();
    expect(blocksOf(sse).filter((b) => b.type === "ask-user")).toEqual([]);
    expect(ofEvent(sse, "predispatch").map((f) => f.data)).toEqual([{ skill: "hooks", certain: true }]);
    expect(ofEvent(sse, "dispatch").map((f) => f.data)).toEqual([{ skill: "hooks" }]);
    expect(hookRuns).toEqual([{ topic: "meal prep for students", count: 5 }]);
    expect(ledger).toEqual([{ action: "hooks" }]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"decision":"run"');
    expect(lines[0]).toContain('"fallback":"certain"');
    expect(lines[0]).toContain("router timeout");
  });

  it("a router timeout on a question that names a skill: no run, no fallback mark", async () => {
    routerSays(null);
    const logs = vi.spyOn(console, "log").mockImplementation(() => {});
    script([textRound("Lead with the claim.")]);
    const sse = await readAll(await post({ ask: "5 hooks about meal prep, and how often should I post?", turnId: TURN }));
    const lines = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat route"));
    logs.mockRestore();
    expect(ofEvent(sse, "predispatch")).toEqual([]);
    expect(ofEvent(sse, "dispatch")).toEqual([]);
    expect(hookRuns).toEqual([]);
    expect(ledger).toEqual([]);
    expect(lines[0]).not.toContain("fallback");
  });

  it("the router returns no route and the old guess misses: plain chat", async () => {
    routerSays(null);
    script([textRound("Post the one you would watch yourself.")]);
    const sse = await readAll(await post({ ask: "what should I post today?" }));
    expect(blocksOf(sse)).toEqual([]);
    expect(sse).toContain("you would watch yourself");
    expect(hookRuns).toEqual([]);
  });

  // ── Beyond the brief ──

  it("a panel that fails its own schema (a blank niche) answers in words instead of breaking the turn", async () => {
    db().tables.creator_profiles = [{ user_id: "u1", niche_primary: "   " }];
    routerSays(route({ route: "hooks", missing: ["topic"], confidence: 0.9 }));
    const logs = vi.spyOn(console, "error").mockImplementation(() => {});
    script([textRound("What should the hooks be about?")]);
    const sse = await readAll(await post({ ask: "hooks?" }));
    const failed = logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat route panel failed"));
    logs.mockRestore();
    expect(failed).toHaveLength(1);
    expect(blocksOf(sse)).toEqual([]);
    expect(sse).toContain("What should the hooks be about?");
    expect(sse).toContain("event: done");
    expect(hookRuns).toEqual([]);
  });

  it("a rewrite of a long pack on screen runs on at most the loop's cap of cards", async () => {
    const pack = Array.from({ length: 8 }, (_, i) => ({ ...HOOK_CARD, props: { ...HOOK_CARD.props, hookLine: `Line ${i + 1} of the pack.` } }));
    db().tables.messages!.push({
      id: "pack-row",
      thread_id: "thread-1",
      role: "assistant",
      created_at: new Date(Date.UTC(2025, 11, 29)).toISOString(),
      body: { kcGenVersion: "gen.1.0.0", blocks: pack },
    });
    routerSays(route({ route: "hooks", rewrite: true, confidence: 0.92 }));
    script([textRound("Tighter now.")]);
    await readAll(await post({ ask: "punch these up" }));
    expect(hookRuns).toHaveLength(1);
    const run = hookRuns[0] as { topic?: string; cards?: string[] };
    expect(run.cards).toEqual(pack.slice(0, 6).map((c) => c.props.hookLine));
    expect(run.topic).toBe("Line 1 of the pack.");
  });

  it("router says remix with a link: the link field opens prefilled, nothing runs", async () => {
    routerSays(route({ route: "remix", confidence: 0.96 }));
    script([textRound("Paste it in the field and I will rebuild it.")]);
    // A link inside a sentence, a full stop after it: parseVideoLink alone refuses any text with a space.
    const sse = await readAll(await post({ ask: "can you remix this https://www.tiktok.com/@someone/video/7234567890123456789." }));
    expect(routeTurn).toHaveBeenCalledWith(expect.objectContaining({ link: { platform: "tiktok" } }));
    const fields = blocksOf(sse).filter((b) => b.type === "input-request");
    expect(fields).toHaveLength(1);
    expect(JSON.stringify(fields[0])).toContain("https://www.tiktok.com/@someone/video/7234567890123456789");
    expect(ofEvent(sse, "predispatch")).toEqual([]);
    expect(hookRuns).toEqual([]);
  });

  it("an answer to the model's own panel: no router call, the loop replays the panel with the creator's answer", async () => {
    const askId = "5e6f7a8b-3c4d-4e5f-8a6b-7c8d9e0f1a2b";
    const questions = [
      {
        question: "Which platform is this for?",
        header: "Platform",
        options: [
          { label: "TikTok", description: "Vertical, fast." },
          { label: "Instagram", description: "Reels." },
        ],
        multi: false,
      },
    ];
    seedTurn("6f7a8b9c-4d5e-4f60-9b7c-8d9e0f1a2b3c", {
      ask: "help me plan a video",
      blocks: [{ type: "ask-user", props: { askId, origin: "model", questions, toolCallId: "call_ask_1" } }],
    });
    script([textRound("Reels it is.")]);
    const answer = { askId, picks: [{ q: 0, options: [1] }] };
    await readAll(await post({ ask: "Instagram", answer }));
    expect(routeTurn).not.toHaveBeenCalled();
    const messages = requestAt(0).messages as Array<{ role: string; tool_call_id?: string; content: string }>;
    const result = messages.find((m) => m.role === "tool" && m.tool_call_id === "call_ask_1");
    expect(JSON.parse(result!.content)).toEqual({
      answered: true,
      answers: [{ question: "Which platform is this for?", picked: ["Instagram"] }],
    });
    expect(JSON.stringify(messages)).not.toContain("did not answer");
    expect(userProps().at(-1)).toEqual({ text: "Instagram", answer });
  });
});
