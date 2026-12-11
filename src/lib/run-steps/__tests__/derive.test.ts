// src/lib/run-steps/__tests__/derive.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { StepKind } from "@/lib/tools/chat-steps";
import {
  GROUNDING_STAGE,
  REACT_PHASES,
  STEP_WORDS,
  deriveSteps,
  domainsOf,
  initialSteps,
  replaceStep,
  type StepEvent,
  type StepsState,
} from "../derive";

/** Run events through the deriver; the list at the end and every frame it would have sent. */
function run(skill: string, events: StepEvent[]): { state: StepsState; sent: Array<[string, string, string]> } {
  let state = initialSteps(skill);
  const sent: Array<[string, string, string]> = [];
  for (const event of events) {
    const out = deriveSteps(state, event);
    state = out.state;
    for (const s of out.changed) sent.push([s.id, s.status, s.words]);
  }
  return { state, sent };
}
const stage = (name: string, status: "active" | "done"): StepEvent => ({ type: "stage", name, status });
const source = (over: Partial<Extract<StepEvent, { type: "source" }>> = {}): StepEvent => ({
  type: "source",
  handle: "@nia.makes",
  image: "https://cdn.example/c.jpg",
  href: "https://www.tiktok.com/@nia.makes/video/1",
  views: 2_100_000,
  ...over,
});
const evidence = (step?: string): StepEvent => ({
  type: "evidence",
  evidence: { headline: "x", items: [{ kind: "video", image: "https://cdn.example/v.jpg", label: "creator_one", metric: "154K views" }], ...(step ? { step } : {}) },
});
/** The grounding seam's find report (`onFind`): the videos the one-source pick compared, or a carried run. */
const found = (carried: boolean, items: Extract<StepEvent, { type: "find" }>["items"]): StepEvent => ({ type: "find", carried, items });

describe("grounded skills (hooks, ideas, script), in the runners' real order", () => {
  it("grounding ends before the source is announced: the find step waits for the source, then the writing on its shape; Ranking says nothing", () => {
    const { state, sent } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      evidence(),
      stage(GROUNDING_STAGE, "done"),
      source(),
      stage("Generating", "active"),
      stage("Generating", "done"),
      stage("Ranking", "active"),
      stage("Ranking", "done"),
    ]);
    expect(sent).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "Looked through proven videos"],
      ["source", "done", "Picked the video to build on"],
      ["write", "active", "Writing hooks on its shape"],
      ["write", "done", "Wrote hooks on its shape"],
    ]);
    expect(state.steps.map((s) => s.id)).toEqual(["find", "source", "write"]);
    // The handle and the picked video's own views live in the chip, never in the words (decision 3).
    expect(state.steps[1]!.evidence).toEqual({
      source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", href: "https://www.tiktok.com/@nia.makes/video/1", metric: "2.1M views" },
    });
    // The evidence frame drew nothing: the source step's chip is the picked video.
    expect(state.steps[0]!.evidence).toBeUndefined();
  });

  it("the compared videos (decision 24): their covers on the find step, pictures only; the pick after them", () => {
    const { state, sent } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      found(false, [
        { kind: "video", image: "https://cdn.example/a.jpg", label: "creator_a", metric: "1.2M views", href: "https://www.tiktok.com/@creator_a/video/1" },
        { kind: "video", image: "https://cdn.example/b.jpg", label: "creator_b" },
      ]),
      stage(GROUNDING_STAGE, "done"),
      source(),
      stage("Generating", "active"),
    ]);
    expect(sent.slice(0, 2)).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
    ]);
    // Label, stat and link stripped: a row of covers says "these were looked through", nothing more.
    expect(state.steps[0]).toEqual({
      id: "find",
      words: "Looked through proven videos",
      status: "done",
      evidence: { items: [{ kind: "video", image: "https://cdn.example/a.jpg" }, { kind: "video", image: "https://cdn.example/b.jpg" }] },
    });
  });

  it("the compared covers: safe video covers only, trimmed, at most six (owner 2026-12-08), in the order they came", () => {
    const covers = ["a", "b", "c", "d", "e", "f", "g"].map((n) => ({ kind: "video" as const, image: ` https://cdn.example/${n}.jpg ` }));
    const { state } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      found(false, [
        { kind: "video", image: "javascript:alert(1)" },
        { kind: "video", image: null },
        { kind: "profile", image: "https://cdn.example/avatar.jpg" },
        ...covers,
      ]),
    ]);
    expect(state.steps[0]!.evidence!.items).toEqual(["a", "b", "c", "d", "e", "f"].map((n) => ({ kind: "video", image: `https://cdn.example/${n}.jpg` })));
  });

  it("a find report with no usable cover is the find step with no pictures", () => {
    const { state, sent } = run("hooks", [stage(GROUNDING_STAGE, "active"), found(false, [{ kind: "video", image: "javascript:x" }])]);
    expect(sent).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
    ]);
    expect(state.steps[0]).toEqual({ id: "find", words: "Looking through proven videos", status: "active" });
  });

  it("a carried source (script from a hook): the find step says so, no covers, and the source builds on the same video", () => {
    const { state, sent } = run("script", [
      stage(GROUNDING_STAGE, "active"),
      found(true, [{ kind: "video", image: "https://cdn.example/a.jpg" }]),
      stage(GROUNDING_STAGE, "done"),
      source(),
      stage("Generating", "active"),
    ]);
    expect(sent).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Finding the video it was built on"],
      ["find", "done", "Found the video it was built on"],
      ["source", "done", "Building on the same video"],
      ["write", "active", "Writing your script on its beats"],
    ]);
    // A carried run looked nothing through: no row of covers beside it.
    expect(state.steps[0]!.evidence).toBeUndefined();
    expect(state.steps[1]!.evidence!.source).toMatchObject({ handle: "nia.makes", metric: "2.1M views" });
  });

  it("a carried pin that fails falls back to a pick: the later report wins, and the words say what happened", () => {
    const { state } = run("script", [
      stage(GROUNDING_STAGE, "active"),
      found(true, []),
      found(false, [{ kind: "video", image: "https://cdn.example/a.jpg" }]),
      source(),
    ]);
    expect(state.steps.map((s) => s.words)).toEqual(["Looked through proven videos", "Picked the video to build on"]);
    expect(state.steps[0]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/a.jpg" }] });
  });

  it("a later report replaces an earlier one whole: the fallback's covers, not both", () => {
    const { state } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      found(false, [{ kind: "video", image: "https://cdn.example/first.jpg" }]),
      found(false, [{ kind: "video", image: "https://cdn.example/wide.jpg" }]),
    ]);
    expect(state.steps[0]!.evidence).toEqual({ items: [{ kind: "video", image: "https://cdn.example/wide.jpg" }] });
  });

  it("a find report with no find step working (grounding never lit, or the find step already closed) makes no step", () => {
    expect(run("hooks", [found(false, [{ kind: "video", image: "https://cdn.example/a.jpg" }])]).state.steps).toEqual([]);
    const closed = run("hooks", [stage(GROUNDING_STAGE, "active"), source(), found(true, [])]);
    expect(closed.sent.slice(-1)).toEqual([["source", "done", "Picked the video to build on"]]);
    expect(closed.state.steps.map((s) => s.words)).toEqual(["Looked through proven videos", "Picked the video to build on"]);
  });

  it("no source by the time the writing starts (an empty corpus, a shed video): a neutral close, never a failure, its covers dropped, and plain writing words", () => {
    const { state, sent } = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      found(false, [{ kind: "video", image: "https://cdn.example/a.jpg" }]),
      stage(GROUNDING_STAGE, "done"),
      stage("Generating", "active"),
    ]);
    expect(sent).toEqual([
      ["find", "active", "Looking through proven videos"],
      ["find", "active", "Looking through proven videos"],
      ["find", "done", "No proven video to build on"],
      ["write", "active", "Writing hooks"],
    ]);
    // No picture beside a "no video" claim.
    expect(state.steps[0]).toEqual({ id: "find", words: "No proven video to build on", status: "done" });
  });

  it("grounding off (no grounding stage): the writing alone", () => {
    expect(run("hooks", [stage("Generating", "active")]).sent).toEqual([["write", "active", "Writing hooks"]]);
  });

  it.each([
    ["ideas", "Finding ideas in its format", "Found ideas in its format"],
    ["script", "Writing your script on its beats", "Wrote your script on its beats"],
  ])("%s says its own writing words", (skill, active, done) => {
    const { sent } = run(skill, [stage(GROUNDING_STAGE, "active"), stage(GROUNDING_STAGE, "done"), source(), stage("Generating", "active"), stage("Generating", "done")]);
    expect(sent.slice(-2)).toEqual([
      ["write", "active", active],
      ["write", "done", done],
    ]);
  });

  it("a source with no views has no stat in its chip, and an unsafe cover is not kept", () => {
    const { state } = run("hooks", [source({ views: null, image: "javascript:x", href: null })]);
    expect(state.steps[0]).toEqual({ id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes" } } });
    // Zero, negative or non-finite views are no measured stat either.
    for (const views of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(run("hooks", [source({ views })]).state.steps[0]!.evidence!.source).not.toHaveProperty("metric");
    }
  });

  it("a dispatch starts a new run: a carried run before it never makes the next one 'the same video'", () => {
    const { state } = run("chat", [
      { type: "dispatch", skill: "script" },
      stage(GROUNDING_STAGE, "active"),
      found(true, []),
      source(),
      { type: "dispatch", skill: "hooks" },
      stage(GROUNDING_STAGE, "active"),
      source(),
    ]);
    expect(state.carried).toBe(false);
    expect(state.steps.map((s) => [s.id, s.words])).toEqual([
      ["find", "Found the video it was built on"],
      ["source", "Building on the same video"],
      ["2:find", "Looked through proven videos"],
      ["2:source", "Picked the video to build on"],
    ]);
  });

  it("a source with no handle is no step, and no find step is ever invented", () => {
    expect(run("hooks", [source({ handle: "  " })]).state.steps).toEqual([]);
    expect(run("hooks", [source()]).state.steps.map((s) => s.id)).toEqual(["source"]);
  });
});

describe("runs whose stages already speak", () => {
  it("remix: its post is the get step's source (derive-remix-source.test.ts has the rest)", () => {
    const { state, sent } = run("remix", [stage("Resolving", "active"), stage("Resolving", "done"), evidence(), stage("Decoding", "active")]);
    expect(sent.map(([, status, words]) => [status, words])).toEqual([
      ["active", "Getting the video"],
      ["done", "Got the video"],
      ["done", "Got the video"],
      ["active", "Working out why it worked"],
    ]);
    expect(state.steps[0]!.evidence).toEqual({
      source: { handle: "creator_one", image: "https://cdn.example/v.jpg", metric: "154K views" },
    });
  });

  it("the account read: each phase's evidence lands on its own step, by name", () => {
    const { state } = run("account", [
      stage("Finding your profile", "active"),
      stage("Reading your recent posts", "active"),
      stage("Reading your recent posts", "done"),
      evidence("Reading your recent posts"),
      stage("Finding your profile", "done"),
    ]);
    expect(state.steps.map((s) => [s.words, !!s.evidence])).toEqual([
      ["Found your profile", false],
      ["Read your recent posts", true],
    ]);
  });

  it("explore, the text simulation, and a refine (one card, not a pack)", () => {
    expect(run("explore", [stage("Pulling outliers", "active"), stage("Scoring for your audience", "active")]).state.steps.map((s) => s.words)).toEqual([
      "Finding videos",
      "Checking them against your audience",
    ]);
    expect(
      run("react", [stage(REACT_PHASES.build, "done"), stage(REACT_PHASES.watch, "done"), stage(REACT_PHASES.count, "active")]).state.steps.map((s) => s.words),
    ).toEqual(["Built your audience", "Your viewers watched it", "Counting who stops"]);
    expect(run("refine:hooks", [stage("Generating", "active")]).sent).toEqual([["write", "active", "Rewriting the hook"]]);
    expect(run("refine:ideas", [stage("Generating", "done")]).sent).toEqual([["write", "done", "Rewrote the idea"]]);
  });

  it("a stage no table names says nothing, and evidence for a step that does not exist is dropped", () => {
    expect(run("remix", [stage("Simulating your audience", "active"), evidence("Nope")]).state.steps).toEqual([]);
    expect(run("chat", [stage("Generating", "active")]).state.steps).toEqual([]);
    // A named step outside the table never falls back to the newest step: its pictures are not that step's.
    const named = run("remix", [stage("Resolving", "active"), evidence("Nope")]);
    expect(named.state.steps).toEqual([{ id: "get", words: "Getting the video", status: "active" }]);
    expect(named.sent).toEqual([["get", "active", "Getting the video"]]);
  });
});

describe("the chat's own work (its step frames and web sources, chat step progress)", () => {
  const chatStep = (id: string, kind: StepKind, status: "active" | "done", detail?: string): StepEvent => ({
    type: "chat-step",
    frame: { id, kind, status, ...(detail ? { detail } : {}) },
  });

  it("a web lookup: a step only once it runs (its question), then 'Read these pages' with the domains its sources name", () => {
    const { state, sent } = run("chat", [
      // The name streamed in: the call may still be refused, so nothing is a step yet.
      chatStep("1:0", "web", "active"),
      // Its arguments are complete and it runs (the loop sends the detail exactly then).
      chatStep("1:0", "web", "active", "best time to post on TikTok"),
      chatStep("1:0", "web", "done"),
      { type: "web-sources", urls: ["https://www.later.com/blog/x", "https://sproutsocial.com/a", "https://later.com/b"] },
    ]);
    expect(sent).toEqual([
      ["tool:1:0", "active", "Searching the web"],
      ["tool:1:0", "done", "Searched the web"],
      ["tool:1:0:read", "done", "Read these pages"],
    ]);
    expect(state.steps[0]!.evidence).toEqual({ query: "best time to post on TikTok" });
    expect(state.steps[1]!.evidence).toEqual({ pages: ["later.com", "sproutsocial.com"] });
  });

  it("a page read names its site as a page chip; a library search its query", () => {
    const { state } = run("chat", [
      chatStep("1:0", "page", "active", "nytimes.com"),
      chatStep("1:0", "page", "done"),
      chatStep("2:0", "library", "active", "meal prep"),
      chatStep("2:0", "library", "done"),
    ]);
    expect(state.steps).toEqual([
      { id: "tool:1:0", words: "Read a page", status: "done", evidence: { pages: ["nytimes.com"] } },
      { id: "tool:2:0", words: "Looked through proven videos", status: "done", evidence: { query: "meal prep" } },
    ]);
  });

  it("the live tools (Part 2 §5): a step once they run, their own words, their argument as the query", () => {
    const { state, sent } = run("chat", [
      chatStep("1:0", "video", "active"),
      chatStep("1:0", "video", "active", "tiktok.com"),
      chatStep("1:0", "video", "done"),
      chatStep("2:0", "find", "active", "air fryer dinners"),
      chatStep("2:0", "find", "done"),
      chatStep("3:0", "creator", "active", "@example_creator"),
      chatStep("3:0", "creator", "done"),
    ]);
    expect(sent).toEqual([
      ["tool:1:0", "active", "Reading the video"],
      ["tool:1:0", "done", "Read the video"],
      ["tool:2:0", "active", "Searching live for proven videos"],
      ["tool:2:0", "done", "Searched live for proven videos"],
      ["tool:3:0", "active", "Reading their recent posts"],
      ["tool:3:0", "done", "Read their recent posts"],
    ]);
    expect(state.steps.map((s) => s.evidence)).toEqual([{ query: "tiktok.com" }, { query: "air fryer dinners" }, { query: "@example_creator" }]);
  });

  it("a live tool that came back not ok (a paused day) is crossed in its working words; one refused never ran", () => {
    const failed = run("chat", [
      chatStep("1:0", "find", "active", "air fryer dinners"),
      { type: "chat-step", frame: { id: "1:0", kind: "find", status: "done", failed: true } },
    ]);
    expect(failed.state.steps).toEqual([
      { id: "tool:1:0", words: "Searching live for proven videos", status: "failed", evidence: { query: "air fryer dinners" } },
    ]);
    expect(run("chat", [chatStep("1:1", "video", "active"), chatStep("1:1", "video", "done")]).state.steps).toEqual([]);
  });

  it("a library search the governor refuses never ran: no step, no frame", () => {
    // chat-agent-loop.ts: a refused search is ended with `done` and no detail (no embed, no RPC, no rows).
    const { state, sent } = run("chat", [chatStep("1:0", "library", "active"), chatStep("1:0", "library", "done")]);
    expect(sent).toEqual([]);
    expect(state.steps).toEqual([]);
  });

  it("a web lookup over the turn's cap never ran: no step, and its id is not the lookup later sources belong to", () => {
    const { state } = run("chat", [
      chatStep("1:0", "web", "active"),
      chatStep("1:0", "web", "active", "first question"),
      chatStep("1:0", "web", "done"),
      chatStep("1:1", "web", "active"),
      chatStep("1:1", "web", "active", "second question"),
      chatStep("1:1", "web", "done"),
      // The third: MAX_WEB_CALLS reached, ended with `done` and no detail.
      chatStep("1:2", "web", "active"),
      chatStep("1:2", "web", "done"),
      // A call that never ran (malformed, a stopped round) ended by closeAll: the same shape.
      chatStep("1:3", "page", "active"),
      chatStep("1:3", "page", "done"),
    ]);
    expect(state.steps.map((s) => [s.id, s.words])).toEqual([
      ["tool:1:0", "Searched the web"],
      ["tool:1:1", "Searched the web"],
    ]);
    expect(state.lastLookup).toEqual({ id: "tool:1:1", kind: "web" });
  });

  it("a card step is kept only when a card went out: 'Put it in a card', done", () => {
    const { state, sent } = run("chat", [chatStep("3:0", "card", "active"), { type: "card-shown" }, chatStep("3:0", "card", "done")]);
    expect(sent).toEqual([["tool:3:0", "done", "Put it in a card"]]);
    expect(state.steps).toEqual([{ id: "tool:3:0", words: "Put it in a card", status: "done" }]);
  });

  it("an emit_card call that made no card (refused shape, or never ran) leaves no step, and one card's block never vouches for another call", () => {
    expect(run("chat", [chatStep("3:0", "card", "active"), chatStep("3:0", "card", "done")]).state.steps).toEqual([]);
    // Two card calls in one round: both names stream first, then each runs in turn, its blocks just before its end.
    const { state } = run("chat", [
      chatStep("2:0", "card", "active"),
      chatStep("2:1", "card", "active"),
      { type: "card-shown" },
      chatStep("2:0", "card", "done"),
      chatStep("2:1", "card", "done"),
    ]);
    expect(state.steps.map((s) => s.id)).toEqual(["tool:2:0"]);
    // A stray card block before a card call starts does not count for it.
    const stray = run("chat", [{ type: "card-shown" }, chatStep("4:0", "card", "active"), chatStep("4:0", "card", "done")]);
    expect(stray.state.steps).toEqual([]);
  });

  it("a page read's sources join its own chips, never a second step", () => {
    const { state } = run("chat", [
      chatStep("1:0", "page", "active", "nytimes.com"),
      chatStep("1:0", "page", "done"),
      { type: "web-sources", urls: ["https://www.nytimes.com/a", "https://apnews.com/b"] },
    ]);
    expect(state.steps).toEqual([{ id: "tool:1:0", words: "Read a page", status: "done", evidence: { pages: ["nytimes.com", "apnews.com"] } }]);
  });

  it("web sources with no lookup before them, or with no http link, make no step", () => {
    expect(run("chat", [{ type: "web-sources", urls: ["https://later.com/x"] }]).state.steps).toEqual([]);
    expect(
      run("chat", [chatStep("1:0", "web", "active", "q"), chatStep("1:0", "web", "done"), { type: "web-sources", urls: ["ftp://x"] }]).state.steps,
    ).toHaveLength(1);
  });
});

describe("a chat that dispatches", () => {
  it("tools first, then the skill's own steps; a second dispatch never overwrites the first's", () => {
    const { state } = run("chat", [
      { type: "chat-step", frame: { id: "1:0", kind: "web", status: "active", detail: "q" } },
      { type: "dispatch", skill: "hooks" },
      stage(GROUNDING_STAGE, "active"),
      { type: "dispatch", skill: "script" },
      stage("Generating", "active"),
    ]);
    expect(state.skill).toBe("script");
    expect(state.steps.map((s) => s.id)).toEqual(["tool:1:0", "find", "2:write"]);
  });

  it("read_concept (skill read): one step from its dispatch to the run's end (owner §3.3a.3)", () => {
    const ok = run("chat", [
      { type: "dispatch", skill: "read" },
      { type: "skill-end", skill: "read", ok: true },
    ]);
    expect(ok.sent).toEqual([
      ["run", "active", "Reading it past your audience"],
      ["run", "done", "Read it past your audience"],
    ]);
    const failed = run("chat", [
      { type: "dispatch", skill: "read" },
      { type: "skill-end", skill: "read", ok: false },
    ]);
    expect(failed.state.steps).toEqual([{ id: "run", words: "Reading it past your audience", status: "failed" }]);
  });

  it("a skill's end means nothing for a skill whose stages speak for it", () => {
    expect(run("chat", [{ type: "dispatch", skill: "hooks" }, { type: "skill-end", skill: "hooks", ok: true }]).state.steps).toEqual([]);
  });

  it("a dispatched run that throws (the turn goes on, no `fail`): its working steps get the cross where it stopped, the chat's own and finished ones keep theirs", () => {
    const { state, sent } = run("chat", [
      { type: "chat-step", frame: { id: "1:0", kind: "library", status: "active", detail: "q" } },
      { type: "dispatch", skill: "hooks" },
      stage(GROUNDING_STAGE, "active"),
      stage(GROUNDING_STAGE, "done"),
      source(),
      stage("Generating", "active"),
      // generateHooksStructured threw between Generating active and done; the loop caught it.
      { type: "skill-end", skill: "hooks", ok: false },
    ]);
    expect(sent.slice(-1)).toEqual([["write", "failed", "Writing hooks on its shape"]]);
    expect(state.steps.map((s) => [s.id, s.status])).toEqual([
      ["tool:1:0", "active"],
      ["find", "done"],
      ["source", "done"],
      ["write", "failed"],
    ]);
  });

  it("a second dispatch's failure crosses only its own steps", () => {
    // The first run's step is left working here only to show the scope: the cross never reaches it.
    const { state } = run("chat", [
      { type: "dispatch", skill: "hooks" },
      stage("Generating", "active"),
      { type: "dispatch", skill: "script" },
      stage(GROUNDING_STAGE, "active"),
      { type: "skill-end", skill: "script", ok: false },
    ]);
    expect(state.steps.map((s) => [s.id, s.status])).toEqual([
      ["write", "active"],
      ["2:find", "failed"],
    ]);
  });
});

describe("a run that fails", () => {
  it("every step still working gets the cross; finished ones keep their check", () => {
    let state = run("hooks", [stage(GROUNDING_STAGE, "active"), stage(GROUNDING_STAGE, "done"), source(), stage("Generating", "active")]).state;
    const out = deriveSteps(state, { type: "fail" });
    state = out.state;
    expect(out.changed.map((s) => [s.id, s.status, s.words])).toEqual([["write", "failed", "Writing hooks on its shape"]]);
    expect(state.steps.map((s) => s.status)).toEqual(["done", "done", "failed"]);
  });

  it("every step had finished, then the run made nothing: its last step gets the cross, in the words it showed while it worked — never a claim of a result that does not exist", () => {
    const done = run("hooks", [
      stage(GROUNDING_STAGE, "active"),
      stage(GROUNDING_STAGE, "done"),
      source(),
      stage("Generating", "active"),
      stage("Generating", "done"),
    ]).state;
    const out = deriveSteps(done, { type: "fail" });
    expect(out.changed.map((s) => [s.id, s.status, s.words])).toEqual([["write", "failed", "Writing hooks on its shape"]]);
    expect(out.state.steps.map((s) => [s.id, s.status])).toEqual([
      ["find", "done"],
      ["source", "done"],
      ["write", "failed"],
    ]);
    // Said once: a second failure (an error frame, then the turn's close) sends nothing more.
    expect(deriveSteps(out.state, { type: "fail" }).changed).toEqual([]);
  });

  it.each([
    ["hooks", true, "Writing hooks on its shape"],
    ["hooks", false, "Writing hooks"],
    ["ideas", true, "Finding ideas in its format"],
    ["ideas", false, "Finding ideas"],
    ["script", true, "Writing your script on its beats"],
    ["script", false, "Writing your script"],
  ] as const)("%s (on a source: %s): a finished write step crossed reads %s", (skill, sourced, words) => {
    const { state } = run(skill, [
      stage(GROUNDING_STAGE, "active"),
      stage(GROUNDING_STAGE, "done"),
      ...(sourced ? [source()] : []),
      stage("Generating", "active"),
      stage("Generating", "done"),
    ]);
    expect(deriveSteps(state, { type: "fail" }).changed.map((s) => [s.id, s.status, s.words])).toEqual([["write", "failed", words]]);
  });

  it("a run whose stages speak: its finished last step crossed reads as it did while it worked", () => {
    const { state } = run("remix", [stage("Resolving", "active"), stage("Resolving", "done"), stage("Adapting", "active"), stage("Adapting", "done")]);
    expect(deriveSteps(state, { type: "fail" }).changed.map((s) => [s.id, s.status, s.words])).toEqual([["adapt", "failed", "Reworking it for your audience"]]);
  });

  it("the picked video as the last step: crossed, its words and its picture kept (the pick happened; it has no working form)", () => {
    const { state } = run("hooks", [stage(GROUNDING_STAGE, "active"), stage(GROUNDING_STAGE, "done"), source()]);
    const [crossed] = deriveSteps(state, { type: "fail" }).changed;
    expect(crossed).toMatchObject({
      id: "source",
      status: "failed",
      words: "Picked the video to build on",
      evidence: { source: { handle: "nia.makes", metric: "2.1M views" } },
    });
    const carried = run("script", [stage(GROUNDING_STAGE, "active"), found(true, []), source()]).state;
    expect(deriveSteps(carried, { type: "fail" }).changed).toEqual([
      expect.objectContaining({ id: "source", status: "failed", words: "Building on the same video" }),
    ]);
  });

  it("a find step crossed after it finished reads as it did while it worked, carried or not (the table, on a hand-built list)", () => {
    // Not reachable through the runners today (a finished find step is always followed by its source or
    // the writing); the table still holds both pairs, so a crossed find never claims a video was found.
    const crossedFind = (words: string) =>
      deriveSteps({ ...initialSteps("script"), steps: [{ id: "find", words, status: "done" }] }, { type: "fail" }).changed.map((s) => s.words);
    expect(crossedFind("Found the video it was built on")).toEqual(["Finding the video it was built on"]);
    expect(crossedFind("Looked through proven videos")).toEqual(["Looking through proven videos"]);
  });

  it("a carried find step still working when the run fails: crossed where it stopped, in its own words", () => {
    const { state } = run("script", [stage(GROUNDING_STAGE, "active"), found(true, [])]);
    expect(deriveSteps(state, { type: "fail" }).changed).toEqual([{ id: "find", words: "Finding the video it was built on", status: "failed" }]);
  });

  it("a run with no steps: a failure changes nothing", () => {
    expect(deriveSteps(initialSteps("hooks"), { type: "fail" }).changed).toEqual([]);
  });

  it("the chat's own steps are never the one crossed, and a previous dispatch's steps are never touched", () => {
    const { state } = run("chat", [
      { type: "chat-step", frame: { id: "1:0", kind: "library", status: "active", detail: "q" } },
      { type: "chat-step", frame: { id: "1:0", kind: "library", status: "done" } },
      { type: "dispatch", skill: "hooks" },
      stage("Generating", "active"),
      stage("Generating", "done"),
      { type: "dispatch", skill: "ideas" },
      stage("Generating", "active"),
      stage("Generating", "done"),
      { type: "chat-step", frame: { id: "2:0", kind: "web", status: "active", detail: "q" } },
      { type: "chat-step", frame: { id: "2:0", kind: "web", status: "done" } },
    ]);
    const out = deriveSteps(state, { type: "fail" });
    expect(out.changed.map((s) => [s.id, s.status, s.words])).toEqual([["2:write", "failed", "Finding ideas"]]);
    expect(out.state.steps.map((s) => [s.id, s.status])).toEqual([
      ["tool:1:0", "done"],
      ["write", "done"],
      ["2:write", "failed"],
      ["tool:2:0", "done"],
    ]);
  });

  it("a chat turn of its own work only: nothing to cross", () => {
    const { state } = run("chat", [
      { type: "chat-step", frame: { id: "1:0", kind: "web", status: "active", detail: "q" } },
      { type: "chat-step", frame: { id: "1:0", kind: "web", status: "done" } },
    ]);
    expect(deriveSteps(state, { type: "fail" }).changed).toEqual([]);
  });

  it("a dispatched run that already returned: its finished list is its delivered result, and a later failure of the turn leaves it", () => {
    const { state } = run("chat", [
      { type: "dispatch", skill: "hooks" },
      stage("Generating", "active"),
      stage("Generating", "done"),
      { type: "skill-end", skill: "hooks", ok: true },
    ]);
    expect(deriveSteps(state, { type: "fail" }).changed).toEqual([]);
  });
});

describe("honesty", () => {
  it("no word in the tables counts, ranks or claims a simulation of a generation", () => {
    expect(STEP_WORDS.length).toBeGreaterThan(20);
    for (const words of STEP_WORDS) {
      expect(words).not.toMatch(/\d/);
      expect(words).not.toMatch(/Ranking|Simulating/);
    }
  });

  it("the live tools' words are in the table the honesty rules hold (no count, no handle, no views)", () => {
    expect(STEP_WORDS).toEqual(
      expect.arrayContaining([
        "Reading the video",
        "Read the video",
        "Searching live for proven videos",
        "Searched live for proven videos",
        "Reading their recent posts",
        "Read their recent posts",
      ]),
    );
  });

  it("the find and source words are in the table the rules hold (decision 25), and none claims a proven pick or names a handle", () => {
    expect(STEP_WORDS).toEqual(
      expect.arrayContaining([
        "Looking through proven videos",
        "Looked through proven videos",
        "Finding the video it was built on",
        "Found the video it was built on",
        "No proven video to build on",
        "Picked the video to build on",
        "Building on the same video",
      ]),
    );
    for (const words of STEP_WORDS) expect(words).not.toMatch(/@|views|on this/);
    // The pick can fall back under the 3× bar: its step never says "proven".
    expect(STEP_WORDS.filter((w) => /Picked|Building on/.test(w)).some((w) => /proven/.test(w))).toBe(false);
  });

  it("the grounding stage's name is the one gather-for-run reports", () => {
    const gather = readFileSync(join(__dirname, "../../grounding/gather-for-run.ts"), "utf8");
    expect(gather).toContain(`GROUNDING_STAGE_NAME = "${GROUNDING_STAGE}"`);
  });
});

describe("replaceStep", () => {
  it("swaps a known step whole (its evidence dropped); an id not in the list changes nothing and reports nothing", () => {
    const state = { ...initialSteps("hooks"), steps: [{ id: "find", words: "Looking through proven videos", status: "active" as const, evidence: { items: [{ kind: "video" as const, image: "https://cdn.example/a.jpg" }] } }] };
    expect(replaceStep(state, { id: "find", words: "No proven video to build on", status: "done" }).state.steps).toEqual([{ id: "find", words: "No proven video to build on", status: "done" }]);
    expect(replaceStep(state, { id: "nope", words: "x", status: "done" })).toEqual({ state, changed: [] });
  });
});

describe("domainsOf", () => {
  it("every http(s) link's host, without www., once each, at most five", () => {
    const urls = ["https://a.com/1", "http://www.b.org/x", "https://a.com/2", "ftp://c.net", "https://d.io", "https://e.io", "https://f.io", "https://g.io", "not a url"];
    expect(domainsOf(urls)).toEqual(["a.com", "b.org", "d.io", "e.io", "f.io"]);
    expect(domainsOf([])).toEqual([]);
  });
});
