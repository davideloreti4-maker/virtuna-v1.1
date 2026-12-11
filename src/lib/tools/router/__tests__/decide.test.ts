import { describe, expect, it } from "vitest";
import { decideRoute, type DecideInput } from "@/lib/tools/router/decide";
import type { Route } from "@/lib/tools/router/route-schema";
import { MAX_CARDS } from "@/lib/tools/blocks";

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
      { kind: "chat", ask: "5 hooks about meal prep" },
    ]);
    expect(d.panel.options.at(-1)!.label).toBe("Just answer");
    expect(d.panel.other).toEqual({ kind: "topic", skill: "hooks" });
  });
  it("the pick panel offers each line once, at most 3 cards, then Just answer", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ id: `c${i + 1}`, line: `Idea ${i + 1}`, kind: "idea" as const }));
    const capped = decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), cards: many }));
    expect(capped.kind === "ask" && capped.panel.options.map((o) => o.label)).toEqual(["Idea 1", "Idea 2", "Idea 3", "Just answer"]);
    const dupes = [...cards, { id: "c3", line: "Cook once, eat all week", kind: "idea" as const }];
    const deduped = decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), cards: dupes }));
    expect(deduped.kind === "ask" && deduped.panel.options.map((o) => o.label)).toEqual([
      "Cook once, eat all week", "The 3 dollar lunch", "Just answer",
    ]);
  });
  it("a rewrite of the pack with no topic names the pack, never an empty topic", () => {
    const d = decideRoute(base({ route: route({ topic: null, rewrite: true, confidence: 0.6 }), cards }));
    expect(d.kind).toBe("ask");
    if (d.kind !== "ask") return;
    expect(d.panel.question).toBe("Rewrite these 2 hooks, or just answer?");
    expect(d.panel.options[0]).toEqual({
      label: "Rewrite them",
      description: "Rewrites the 2 on screen.",
      intent: { kind: "run", skill: "hooks", topic: "Cook once, eat all week", cards: ["Cook once, eat all week", "The 3 dollar lunch"] },
    });
    expect(d.panel.options[1]!.intent).toEqual({ kind: "chat", ask: "5 hooks about meal prep" });
    expect(JSON.stringify(d.panel)).not.toContain("“”");
    const script = decideRoute(base({ route: route({ route: "script", topic: null, rewrite: true, confidence: 0.6 }), cards }));
    expect(script.kind === "ask" && script.panel.question).toBe("Rewrite these 2 scripts, or just answer?");
    const ideas = decideRoute(base({ route: route({ route: "ideas", topic: null, rewrite: true, confidence: 0.6 }), cards }));
    expect(ideas.kind === "ask" && ideas.panel.question).toBe("Rewrite these 2 ideas, or just answer?");
  });
  it("a rewrite of a one-card pack speaks of that one card, never of 1 in the plural", () => {
    const one = [cards[0]!];
    const panelFor = (skill: "hooks" | "script" | "ideas") => {
      const d = decideRoute(base({ route: route({ route: skill, topic: null, rewrite: true, confidence: 0.6 }), cards: one }));
      if (d.kind !== "ask") throw new Error(`expected a panel, got ${d.kind}`);
      return d.panel;
    };
    const hooks = panelFor("hooks");
    expect(hooks.question).toBe("Rewrite this hook, or just answer?");
    expect(hooks.options[0]).toMatchObject({ label: "Rewrite it", description: "Rewrites the hook on screen." });
    expect(hooks.options[0]!.intent).toEqual({ kind: "run", skill: "hooks", topic: "Cook once, eat all week", cards: ["Cook once, eat all week"] });
    expect(panelFor("script").question).toBe("Rewrite this script, or just answer?");
    expect(panelFor("script").options[0]!.description).toBe("Rewrites the script on screen.");
    expect(panelFor("ideas").question).toBe("Rewrite this idea, or just answer?");
    for (const skill of ["hooks", "script", "ideas"] as const) {
      const text = JSON.stringify(panelFor(skill));
      expect(text).not.toMatch(/\b1\b/);
      expect(text).not.toMatch(/[–—!]/);
    }
  });
  it("a rewrite takes at most MAX_CARDS of the pack, so the panel's count and the run agree", () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ id: `c${i + 1}`, line: `Hook line ${i + 1}`, kind: "hook" as const }));
    const six = ten.slice(0, MAX_CARDS).map((c) => c.line);
    const asked = decideRoute(base({ route: route({ topic: null, rewrite: true, confidence: 0.6 }), cards: ten }));
    if (asked.kind !== "ask") throw new Error(`expected a panel, got ${asked.kind}`);
    expect(asked.panel.question).toBe(`Rewrite these ${MAX_CARDS} hooks, or just answer?`);
    expect(asked.panel.options[0]!.description).toBe(`Rewrites the ${MAX_CARDS} on screen.`);
    expect(asked.panel.options[0]!.intent).toMatchObject({ kind: "run", cards: six });
    expect(decideRoute(base({ route: route({ rewrite: true }), cards: ten }))).toMatchObject({ kind: "run", args: { cards: six } });
    const armed = decideRoute(base({ armed: "hooks", armedCards: ten.map((c) => c.line), route: null }));
    expect(armed).toMatchObject({ kind: "run", args: { cards: six } });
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
  it("a confident rewrite with no topic runs on the pack's first line, so every run carries a topic", () => {
    const d = decideRoute(base({ route: route({ topic: null, rewrite: true, confidence: 0.9 }), cards }));
    expect(d).toEqual({
      kind: "run", skill: "hooks",
      args: { topic: "Cook once, eat all week", cards: ["Cook once, eat all week", "The 3 dollar lunch"] }, alsoAnswer: false,
    });
  });
  it("count rides only on hooks", () => {
    expect(decideRoute(base({ route: route({ route: "script", count: 3 }) }))).toMatchObject({ args: { topic: "meal prep" } });
    const d = decideRoute(base({ route: route({ route: "script", count: 3 }) }));
    expect(d.kind === "run" && "count" in d.args).toBe(false);
  });
  it("an armed skill always wins; the router only fills its topic, count, and an anchor or pack the choice did not carry", () => {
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
    expect(decideRoute(base({ route: null, rawAsk: "rewrite my hooks about meal prep", fallbackGuess: "hooks" })).kind).toBe("ask");
    expect(decideRoute(base({ route: null, rawAsk: "rewrite my hooks about meal prep" }))).toEqual({ kind: "chat" });
  });

  // ── A failed router (Task 14) ──

  it("a failed router on an unmistakable ask runs it, with its topic and count, marked as the certain fallback", () => {
    expect(decideRoute(base({ route: null, rawAsk: "5 hooks about meal prep for students", fallbackGuess: "hooks" }))).toEqual({
      kind: "run", skill: "hooks", args: { topic: "meal prep for students", count: 5 }, alsoAnswer: false, fallback: "certain",
    });
    expect(decideRoute(base({ route: null, rawAsk: "write me an idea for my bakery", fallbackGuess: "ideas" }))).toEqual({
      kind: "run", skill: "ideas", args: { topic: "my bakery" }, alsoAnswer: false, fallback: "certain",
    });
  });
  it("a failed router's certain run carries a count only on hooks, as a router run does", () => {
    const d = decideRoute(base({ route: null, rawAsk: "write me 3 scripts about desk stretches", fallbackGuess: "script" }));
    expect(d).toEqual({ kind: "run", skill: "script", args: { topic: "desk stretches" }, alsoAnswer: false, fallback: "certain" });
  });
  it("a failed router never runs a question, even when the old guess fires on it", () => {
    for (const rawAsk of ["5 hooks about meal prep?", "ideas for my bakery, and how often should I post", "rewrite my hooks"]) {
      expect(decideRoute(base({ route: null, rawAsk, fallbackGuess: "hooks" })).kind).toBe("ask");
    }
  });
  it("a failed router's confirm panel runs on a topic held to the router's own topic cap, and Just answer keeps the whole ask", () => {
    const rawAsk = `rewrite my hooks about ${"night shift meal prep ".repeat(20)}`.trim();
    expect(rawAsk.length).toBeGreaterThan(200);
    const d = decideRoute(base({ route: null, rawAsk, fallbackGuess: "hooks" }));
    if (d.kind !== "ask") throw new Error(`expected a panel, got ${d.kind}`);
    const run = d.panel.options[0]!.intent;
    expect(run).toMatchObject({ kind: "run", skill: "hooks" });
    const topic = (run as { topic: string }).topic;
    expect(topic.length).toBeLessThanOrEqual(200);
    expect(rawAsk.startsWith(topic)).toBe(true);
    expect(d.panel.options[1]!.intent).toEqual({ kind: "chat", ask: rawAsk });
  });
  it("a failed router with cards on screen never takes the certain path: the subject may be one of them", () => {
    for (const rawAsk of ["5 hooks about meal prep for students", "script for the first", "hooks for option 2"]) {
      const d = decideRoute(base({ route: null, rawAsk, cards, fallbackGuess: "hooks" }));
      expect(d.kind).toBe("ask");
    }
    expect(decideRoute(base({ route: null, rawAsk: "5 hooks about meal prep for students", cards }))).toEqual({ kind: "chat" });
  });
  it("a failed router with no guess and no certain ask goes to chat", () => {
    expect(decideRoute(base({ route: null, rawAsk: "what should I post today" }))).toEqual({ kind: "chat" });
  });
  it("an armed skill with a failed router is unchanged by a certain ask in the text", () => {
    const d = decideRoute(base({ armed: "script", route: null, rawAsk: "5 hooks about meal prep", lastUserText: "budget travel" }));
    expect(d).toEqual({ kind: "run", skill: "script", args: { topic: "budget travel" }, alsoAnswer: false });
  });
  it("a route the router did return is unchanged by a certain ask in the text", () => {
    expect(decideRoute(base({ route: route({ route: "chat", confidence: 0.95 }), rawAsk: "5 hooks about meal prep" }))).toEqual({ kind: "chat" });
    expect(decideRoute(base({ route: route({ route: "ideas", topic: "lunch" }), rawAsk: "5 hooks about meal prep" }))).toEqual({
      kind: "run", skill: "ideas", args: { topic: "lunch" }, alsoAnswer: false,
    });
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
      decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), cards: Array.from({ length: 6 }, (_, i) => ({ id: `c${i + 1}`, line: `Card ${i + 1} ${"y".repeat(60)}`, kind: "hook" as const })) })),
      decideRoute(base({ route: route({ topic: null, missing: ["topic"] }), niche: "x".repeat(80) })),
      decideRoute(base({ route: route({ topic: null, rewrite: true, confidence: 0.6 }), cards })),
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
