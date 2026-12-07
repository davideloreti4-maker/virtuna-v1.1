/**
 * The chat's own work as the turn's checkpoints, through the real route (spec 2026-12-07 §3.3): the
 * loop's blocks go through the turn's recorder, so a lookup's `web-sources` block names its pages
 * ("Read these pages") and a composed card vouches for its card step ("Put it in a card"); both go out as
 * `run-step` frames and ride the turn's text row. A dispatched run's end reaches the recorder too
 * (`onSkillEnd`): a run that made no card gets the cross where it stopped. The real route and loop, with
 * only the I/O faked (turn-harness.ts; the web lookup's Responses endpoint here).
 *
 * (`route-run-steps.test.ts` holds a dispatched run's steps; `route-steps.test.ts` the live `step` frames.)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { callRound, db, post, readAll, reportRun, runMakesNoCard, script, textRound } from "./turn-harness";
import { deriveRowId } from "@/lib/threads/turn-ids";
import { RESPONSES_URL } from "@/lib/tools/web-tool";

const TURN = "0f6b1a52-8f0e-4c4e-9a4b-2a0f6a1d9c11";
type Step = { id: string; status: string; words: string; evidence?: Record<string, unknown> };
const stepsOf = (sse: string) =>
  sse
    .split("\n\n")
    .filter((f) => f.startsWith("event: run-step\n"))
    .map((f) => JSON.parse(f.split("\n").find((l) => l.startsWith("data: "))!.slice(6)) as Step);
/** A stored row's steps, whole. */
const storedSteps = (id: string): Step[] => (db().tables.messages!.find((r) => r.id === id)?.body as { steps?: Step[] } | undefined)?.steps ?? [];
const rowSteps = (id: string) => storedSteps(id).map((s) => [s.id, s.status, s.words]);
const questionRun = () => (db().tables.messages!.find((r) => r.role === "user")!.body as { run: { skill: string; steps: Step[]; ended?: string } }).run;

describe("the chat's own work, through the route", () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it("a web lookup: 'Searched the web' with its question, then 'Read these pages' with its sites, live and on the text row", async () => {
    vi.stubEnv("DASHSCOPE_API_KEY", "k");
    const url = "https://www.later.com/blog/best-time-to-post-on-tiktok";
    const reply = {
      output: [
        { type: "web_search_call", action: { sources: [{ type: "url", url }] } },
        { type: "message", content: [{ type: "output_text", text: `Mornings, mostly.\n\nSources:\n- Later, ${url}` }] },
      ],
    };
    // The Responses endpoint is the web lookup's I/O boundary; anything else goes to the real fetch.
    global.fetch = vi.fn(async (u: unknown, init?: RequestInit) =>
      String(u) === RESPONSES_URL ? new Response(JSON.stringify(reply), { status: 200 }) : realFetch(u as RequestInfo, init),
    ) as unknown as typeof fetch;
    script([callRound("web_search", { question: "best time to post on TikTok" }), textRound("Post in the morning.")]);

    const sse = await readAll(await post({ ask: "when should I post?", turnId: TURN }));

    expect(sse).toContain('"type":"web-sources"');
    const live = stepsOf(sse);
    expect(live.map((s) => [s.id, s.status, s.words])).toEqual([
      ["tool:1:0", "active", "Searching the web"],
      ["tool:1:0", "done", "Searched the web"],
      ["tool:1:0:read", "done", "Read these pages"],
    ]);
    expect(live[1]!.evidence).toEqual({ query: "best time to post on TikTok" });
    expect(live[2]!.evidence).toEqual({ pages: ["later.com"] });
    expect(rowSteps(deriveRowId(TURN, "text"))).toEqual([
      ["tool:1:0", "done", "Searched the web"],
      ["tool:1:0:read", "done", "Read these pages"],
    ]);
    expect(questionRun().skill).toBe("chat");
    expect(questionRun().steps.map((s) => s.id)).toEqual(["tool:1:0", "tool:1:0:read"]);
  });

  it("a composed card: its step is a checkpoint only because the card went out (the block through the recorder)", async () => {
    vi.stubEnv("COMPOSED_CARDS", "true");
    const card = { recipe: "brief", deliverable: { kind: "claim", text: "Ship it ugly." }, body: [{ kind: "bullets", items: ["Post before it is ready."] }] };
    script([callRound("emit_card", { cards: [card] }), textRound("That is the one to post.")]);

    const sse = await readAll(await post({ ask: "what should I post next?", turnId: TURN }));

    expect(sse).toContain('"type":"composed-card"');
    expect(stepsOf(sse).map((s) => [s.id, s.status, s.words])).toEqual([["tool:1:0", "done", "Put it in a card"]]);
    expect(rowSteps(deriveRowId(TURN, "text"))).toEqual([["tool:1:0", "done", "Put it in a card"]]);
  });

  it("an emit_card that made no card: no checkpoint, live or kept", async () => {
    vi.stubEnv("COMPOSED_CARDS", "true");
    script([callRound("emit_card", { cards: [] }), textRound("Here it is in words.")]);

    const sse = await readAll(await post({ ask: "compare my two hooks", turnId: TURN }));

    expect(sse).toContain('"kind":"card"');
    expect(stepsOf(sse)).toEqual([]);
    expect(rowSteps(deriveRowId(TURN, "text"))).toEqual([]);
  });
});

describe("a dispatched run's end, through the route", () => {
  const PROOF = {
    handle: "nia.makes",
    videoUrl: "https://www.tiktok.com/@nia.makes/video/1",
    coverUrl: "https://cdn.example/c.jpg",
    hookTemplate: null,
    archetype: null,
    multiplier: 14,
    views: 2_100_000,
    baselineLabel: "vs followers",
    fitLabel: null,
    teardownId: "td-1",
    spokenHook: null,
  };

  it("a hooks run that made no card: its last step is crossed in its working words, live and on the text row, and the turn goes on", async () => {
    // The real runner's order (measured in the hooks route's route-steps test), then no card.
    reportRun((ctx) => {
      ctx.onStage?.("Finding proven outliers", "active");
      ctx.onStage?.("Finding proven outliers", "done");
      ctx.onSource?.(PROOF);
      ctx.onStage?.("Generating", "active");
      ctx.onStage?.("Generating", "done");
    });
    runMakesNoCard();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Those did not come out; try a sharper angle.")]);

    const sse = await readAll(await post({ ask: "hooks for meal prep", turnId: TURN }));

    expect(sse).not.toContain("event: error");
    expect(stepsOf(sse).slice(-2).map((s) => [s.id, s.status, s.words])).toEqual([
      ["write", "done", "Wrote hooks on its shape"],
      ["write", "failed", "Writing hooks on its shape"],
    ]);
    expect(rowSteps(deriveRowId(TURN, "text"))).toEqual([
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "failed", "Writing hooks on its shape"],
    ]);
    // The picked video's handle and views reach the live frame, the text row and the question row a reload reads.
    const chip = expect.objectContaining({ handle: "nia.makes", metric: "2.1M views" });
    expect(stepsOf(sse).find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
    expect(storedSteps(deriveRowId(TURN, "text")).find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
    expect(questionRun().steps.find((s) => s.id === "source")!.evidence!.source).toEqual(chip);
    // The turn answered (in words): its run is not ended failed, only the dispatched run is crossed.
    expect(questionRun().ended).toBeUndefined();
  });
});
