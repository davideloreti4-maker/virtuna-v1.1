import { callRound, db, lastRequest, post, readAll, requestAt, script, seedTurn, textRound } from "./turn-harness";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { Route } from "@/lib/tools/router/route-schema";
import type { SharedMatchRow } from "@/lib/grounding/corpus";
import { deriveRowId } from "@/lib/threads/turn-ids";

/**
 * route-library-prefetch.test.ts — CHAT_LIBRARY_PREFETCH (Task 15): under CHAT_ROUTER the route starts the library
 * search beside the router, and a turn the router sends to chat gets it as its first round's seed when it is back
 * within a second of the decision. Real: the route, the loop, the corpus tool, retrieval and its warrant, the message
 * helpers. Faked: the router's model call, the library's embedding and match RPC, and the harness's I/O. The search
 * and the loop are watched (pass-through spies), never replaced.
 */
vi.mock("@/lib/tools/router/router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tools/router/router")>()),
  routeTurn: vi.fn(),
}));
vi.mock("@/lib/grounding/embedder", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/grounding/embedder")>()),
  embedQueryText: vi.fn(),
}));
vi.mock("@/lib/grounding/corpus", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/grounding/corpus")>()),
  getCorpusClient: vi.fn(() => ({})),
  matchSharedTeardowns: vi.fn(),
}));
vi.mock("@/lib/grounding/corpus-tool", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/grounding/corpus-tool")>();
  return { ...real, executeCorpusSearch: vi.fn(real.executeCorpusSearch) };
});
vi.mock("@/lib/tools/chat-agent-loop", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/tools/chat-agent-loop")>();
  return { ...real, runChatAgentStream: vi.fn(real.runChatAgentStream) };
});
import { routeTurn } from "@/lib/tools/router/router";
import { embedQueryText } from "@/lib/grounding/embedder";
import { matchSharedTeardowns } from "@/lib/grounding/corpus";
import { executeCorpusSearch } from "@/lib/grounding/corpus-tool";
import { runChatAgentStream } from "@/lib/tools/chat-agent-loop";

const TURN = "3c9e7a10-1a2b-4c3d-8e4f-5a6b7c8d9e01";
const NICHE = "pottery";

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
const routerSays = (r: Route) => (routeTurn as Mock).mockResolvedValue({ route: r, ms: 7 });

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
  niche: NICHE,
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
const ROWS = [row("loopclay.studio", 0.66, 1), row("wheelthrown_ana", 0.63, 2), row("kiln.notes", 0.6, 3)];
const libraryHas = (rows: SharedMatchRow[]) => (matchSharedTeardowns as Mock).mockResolvedValue(rows);

type Frame = { event: string; data: Record<string, unknown> };
const frames = (sse: string): Frame[] =>
  sse
    .split("\n\n")
    .filter((c) => c.startsWith("event: "))
    .map((c) => {
      const [e, d] = c.split("\n");
      return { event: e!.slice(7), data: JSON.parse(d!.slice(6)) as Record<string, unknown> };
    });
type Msg = { role?: string; tool_call_id?: string; tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }> };
const seededCall = (i = 0) =>
  ((requestAt(i).messages as Msg[]) ?? []).find((m) => m.tool_calls?.some((c) => c.id === "prefetch_1"))?.tool_calls?.[0];
const toolNames = (i = 0) => ((requestAt(i).tools as Array<{ function: { name: string } }> | undefined) ?? []).map((t) => t.function.name);
const loopInput = () => (runChatAgentStream as Mock).mock.calls[0]![0] as Record<string, unknown>;
const storedRow = (part: string) => db().tables.messages!.find((r) => r.id === deriveRowId(TURN, part));
const blocksOfRow = (part: string) => (storedRow(part)?.body as { blocks: Array<{ type: string; props: Record<string, unknown> }> } | undefined)?.blocks;
/** The turn's one `chat prefetch` log line, parsed. */
async function withLogs<T>(fn: () => Promise<T>): Promise<{ out: T; lines: string[] }> {
  const logs = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    const out = await fn();
    return { out, lines: logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("chat prefetch")) };
  } finally {
    logs.mockRestore();
  }
}

const ASK = "what makes a pottery reel get rewatched?";
const ANSWER = "Two proven examples back this up. @wheelthrown_ana opened on the finished vase and rewound it.";

beforeEach(() => {
  (routeTurn as Mock).mockReset();
  (embedQueryText as Mock).mockReset().mockResolvedValue([0.1, 0.2]);
  (matchSharedTeardowns as Mock).mockReset();
  libraryHas(ROWS);
  routerSays(route({ route: "chat", confidence: 0.95 }));
  db().tables.creator_profiles = [{ user_id: "u1", niche_primary: NICHE }];
  vi.stubEnv("CHAT_ROUTER", "on");
  vi.stubEnv("CHAT_LIBRARY_PREFETCH", "on");
});

describe("CHAT_LIBRARY_PREFETCH=on", () => {
  it("a chat decision: one search on the ask and the niche, round 1 seeded with it, Sources stored after the words", async () => {
    script([textRound(ANSWER)]);
    const { out: sse, lines } = await withLogs(async () => readAll(await post({ ask: ASK, turnId: TURN })));

    const query = `${ASK} ${NICHE}`;
    expect(executeCorpusSearch).toHaveBeenCalledTimes(1);
    expect((executeCorpusSearch as Mock).mock.calls[0]![0]).toEqual({ query });
    expect((executeCorpusSearch as Mock).mock.calls[0]![4]).toEqual({ includeRowIds: false });
    expect(embedQueryText).toHaveBeenCalledWith(query);
    expect((loopInput().prefetched as { args: unknown }).args).toEqual({ query });
    expect(seededCall()).toMatchObject({ function: { name: "search_corpus", arguments: JSON.stringify({ query }) } });
    expect(toolNames()).not.toContain("search_corpus");
    expect(lastRequest()).toBe(requestAt(0));

    // No library step, live or stored (ruling, fix round 2); the Sources block after the last word, marked to sit under it.
    const fs = frames(sse);
    const lastToken = fs.map((f) => f.event).lastIndexOf("token");
    expect(fs.filter((f) => f.event === "step" || f.event === "run-step")).toEqual([]);
    const sources = fs.findIndex((f) => f.event === "block");
    expect(sources).toBeGreaterThan(lastToken);
    expect((fs[sources]!.data.block as { props: { under?: boolean } }).props.under).toBe(true);

    // Stored: the words, then the Sources row (only the named creator), written after them.
    expect(blocksOfRow("text")?.[0]?.props.text).toBe(ANSWER);
    const stored = blocksOfRow("sources");
    expect(stored?.map((b) => b.type)).toEqual(["corpus-references"]);
    expect((stored![0]!.props.sources as Array<{ handle: string }>).map((s) => s.handle)).toEqual(["wheelthrown_ana"]);
    expect(stored![0]!.props.under).toBe(true);
    // What the Sources say they matched: the creator's own ask, never the niche the search also used.
    expect(stored![0]!.props.query).toBe(ASK);
    // No step is stored either: the text row carries none, and the question's run holds none.
    expect((storedRow("text")!.body as { steps?: unknown }).steps).toBeUndefined();
    expect(String(storedRow("sources")!.created_at) > String(storedRow("text")!.created_at)).toBe(true);
    expect(storedRow("blocks")).toBeUndefined();

    expect(lines).toHaveLength(1);
    const log = JSON.parse(lines[0]!.slice(lines[0]!.indexOf("{"))) as Record<string, unknown>;
    expect(log).toMatchObject({ turnId: TURN, used: true, rows: 3, warrant: "topical" });
    expect(typeof log.searchMs).toBe("number");
    expect(typeof log.waitedMs).toBe("number");
    expect(lines[0]).not.toContain("rewatched");
    expect(lines[0]).not.toContain(NICHE);
  });

  it("a short follow-up searches with the previous ask, then the niche", async () => {
    seedTurn("6a1f2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b", { ask: "how long should a pottery reel be?", answer: "Around thirty seconds." });
    script([textRound("On Instagram the same holds: @wheelthrown_ana ran it at that length.")]);
    await readAll(await post({ ask: "and for instagram?", turnId: TURN }));
    expect((executeCorpusSearch as Mock).mock.calls[0]![0]).toEqual({
      query: `and for instagram? how long should a pottery reel be? ${NICHE}`,
    });
    // The Sources' query is this turn's ask alone, never the previous ask the search borrowed.
    expect(blocksOfRow("sources")?.[0]?.props.query).toBe("and for instagram?");
  });

  it("a short non-question searches without the previous ask", async () => {
    seedTurn("6a1f2b3c-4d5e-4f60-8a7b-9c0d1e2f3a4b", { ask: "how long should a pottery reel be?", answer: "Around thirty seconds." });
    script([textRound("Anytime.")]);
    await readAll(await post({ ask: "thanks", turnId: TURN }));
    expect((executeCorpusSearch as Mock).mock.calls[0]![0]).toEqual({ query: `thanks ${NICHE}` });
  });

  it("an answer that names no row: no library step, no Sources, no sources row", async () => {
    script([textRound("You're welcome. Good luck with the next firing.")]);
    const sse = await readAll(await post({ ask: "thanks", turnId: TURN }));
    const fs = frames(sse);
    expect(loopInput()).toHaveProperty("prefetched");
    expect(fs.filter((f) => f.event === "step" || f.event === "run-step" || f.event === "block")).toEqual([]);
    expect(storedRow("sources")).toBeUndefined();
    expect((storedRow("text")!.body as { steps?: unknown }).steps).toBeUndefined();
  });

  it("run, panel and field decisions get no seed", async () => {
    const cases: Array<[Route, string]> = [
      [route({ route: "hooks", topic: "pottery reels", count: 5, confidence: 0.95 }), "5 hooks about pottery reels"],
      [route({ route: "hooks", topic: "pottery reels", confidence: 0.6 }), "maybe something on pottery reels"],
      [route({ route: "remix", confidence: 0.96 }), "remix a pottery video for me"],
    ];
    for (const [r, ask] of cases) {
      (runChatAgentStream as Mock).mockClear();
      routerSays(r);
      script([textRound("Done.")]);
      const { lines } = await withLogs(async () => readAll(await post({ ask })));
      expect(loopInput()).not.toHaveProperty("prefetched");
      expect(lines).toEqual([]);
    }
  });

  it("a search slower than a second past the decision is not waited for: today's path", async () => {
    // The first embedding (the prefetch's) is back after 1.5 s; the loop's own search later is not held.
    (embedQueryText as Mock).mockImplementationOnce(() => new Promise((r) => setTimeout(() => r([0.1, 0.2]), 1500)));
    script([callRound("search_corpus", { query: "pottery rewatch" }), textRound("Here is what works.")]);
    const { lines } = await withLogs(async () => readAll(await post({ ask: ASK, turnId: TURN })));
    expect(loopInput()).not.toHaveProperty("prefetched");
    expect(seededCall()).toBeUndefined();
    expect(toolNames()).toContain("search_corpus");
    const log = JSON.parse(lines[0]!.slice(lines[0]!.indexOf("{"))) as Record<string, unknown>;
    expect(log).toMatchObject({ used: false, reason: "late", searchMs: null, rows: null });
    expect(log.waitedMs as number).toBeGreaterThanOrEqual(900);
  });

  it("a search with no rows is no seed", async () => {
    libraryHas([]);
    script([textRound("From craft alone: open on the finished piece.")]);
    const { lines } = await withLogs(async () => readAll(await post({ ask: ASK })));
    expect(loopInput()).not.toHaveProperty("prefetched");
    expect(JSON.parse(lines[0]!.slice(lines[0]!.indexOf("{")))).toMatchObject({ used: false, reason: "empty", rows: 0 });
  });

  it("a comparison (the compare hint fires) keeps today's search and card path", async () => {
    vi.stubEnv("COMPOSED_CARDS", "true");
    script([textRound("Side by side.")]);
    const { lines } = await withLogs(async () => readAll(await post({ ask: "carousels vs reels for my pottery?" })));
    expect(loopInput()).not.toHaveProperty("prefetched");
    expect(toolNames()).toEqual(expect.arrayContaining(["search_corpus", "emit_card"]));
    expect(JSON.parse(lines[0]!.slice(lines[0]!.indexOf("{")))).toMatchObject({ used: false, reason: "compare" });
  });
});

describe("CHAT_LIBRARY_PREFETCH unset, or CHAT_ROUTER unset", () => {
  it("flag unset: no search starts and the loop gets no prefetched key", async () => {
    vi.stubEnv("CHAT_LIBRARY_PREFETCH", "");
    script([textRound("Open on the finished piece.")]);
    const { lines } = await withLogs(async () => readAll(await post({ ask: ASK })));
    expect(executeCorpusSearch).not.toHaveBeenCalled();
    expect(embedQueryText).not.toHaveBeenCalled();
    expect(loopInput()).not.toHaveProperty("prefetched");
    expect(toolNames()).toContain("search_corpus");
    expect(lines).toEqual([]);
  });

  it("router unset: the prefetch flag alone does nothing", async () => {
    vi.stubEnv("CHAT_ROUTER", "");
    script([textRound("Open on the finished piece.")]);
    await readAll(await post({ ask: ASK }));
    expect(executeCorpusSearch).not.toHaveBeenCalled();
    expect(loopInput()).not.toHaveProperty("prefetched");
  });
});
