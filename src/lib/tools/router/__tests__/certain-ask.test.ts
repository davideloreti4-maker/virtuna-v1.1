import { describe, expect, it } from "vitest";
import { certainAsk, type CertainAsk } from "@/lib/tools/router/certain-ask";

/**
 * The table is the spec (Task 14): what a router timeout may still run. A match runs a paid skill with no router and no
 * panel, so every doubt is null; null only means the old confirm panel or chat, as before.
 */
const RUNS: Array<[string, CertainAsk]> = [
  // The leading form: optional "/", optional count, the noun, a preposition, a topic.
  ["5 hooks about meal prep for students", { skill: "hooks", topic: "meal prep for students", count: 5 }],
  ["ideas for my bakery", { skill: "ideas", topic: "my bakery" }],
  ["/hooks for my startup launch", { skill: "hooks", topic: "my startup launch" }],
  ["three scripts on desk stretches", { skill: "script", topic: "desk stretches", count: 3 }],
  ["Hook about cold showers", { skill: "hooks", topic: "cold showers" }],
  ["10 ideas around winter skincare.", { skill: "ideas", topic: "winter skincare", count: 10 }],
  // The imperative form: a generation verb, politeness allowed, optional me, a count or a/an/some, the noun.
  ["write me 3 scripts about desk stretches", { skill: "script", topic: "desk stretches", count: 3 }],
  ["write me 3 ideas for my bakery", { skill: "ideas", topic: "my bakery", count: 3 }],
  ["can you give me hooks about desk stretches", { skill: "hooks", topic: "desk stretches" }],
  ["Give me a script about saving on groceries.", { skill: "script", topic: "saving on groceries" }],
  ["please make some hooks on budget travel", { skill: "hooks", topic: "budget travel" }],
  ["give me hooks about meal prep, please.", { skill: "hooks", topic: "meal prep" }],
  ["generate five ideas around home workouts", { skill: "ideas", topic: "home workouts", count: 5 }],
  ["draft a script for a bakery opening", { skill: "script", topic: "a bakery opening" }],
  ["create an idea about thrift flipping", { skill: "ideas", topic: "thrift flipping" }],
  ["write a script for me about desk stretches", { skill: "script", topic: "desk stretches" }],
  // A count past the router's own cap is dropped, as the router's parse drops it; the ask still runs.
  ["50 hooks about meal prep", { skill: "hooks", topic: "meal prep" }],
  // One word that says what kind of artefact, before the noun.
  ["content ideas for a vintage furniture shop", { skill: "ideas", topic: "a vintage furniture shop" }],
  ["Give me 3 video ideas for my bakery", { skill: "ideas", topic: "my bakery", count: 3 }],
  ["draft me a full script on renting your first flat", { skill: "script", topic: "renting your first flat" }],
];

const NULLS: string[] = [
  // Any question mark.
  "hooks?",
  "5 hooks about meal prep?",
  "ideas for my bakery, and how often should I post?",
  // A question opener.
  "what are 5 hooks about meal prep",
  "how do I write hooks about meal prep",
  "should my script end with a call to action",
  "is this a good hook about coffee",
  // A second request that is a question, joined after the topic.
  "ideas for my bakery, and how often should I post",
  "hooks about meal prep and what time should I post",
  "5 hooks about meal prep. also tell me which one to film first",
  // Existing work, not new work.
  "rewrite my hooks",
  "punch these up",
  "simulate these hooks",
  "write my hooks about meal prep",
  "give me the hooks about meal prep",
  "turn the best idea into a script",
  // No subject, or a subject that points at something on screen.
  "give me ideas",
  "5 hooks about",
  "hooks about this",
  "write hooks for it",
  "ideas for these",
  "hooks for me",
  "write a script about the second one",
  "hooks for the monstera one",
  "write hooks for my script about mornings",
  "hooks about https://www.tiktok.com/@someone/video/7234567890123456789",
  // A long or pasted message is not a short unmistakable ask.
  "5 hooks about meal prep\nhere is my last script so you get the tone",
  `5 hooks about ${"meal prep for night shift nurses ".repeat(8)}`,
  // No English noun, no verb from the list.
  "schreib mir 3 Ideen über Meal Prep",
  "gib mir hooks über Krafttraining",
  "I need 10 ideas for my salon",
  "no cards please, just type a few hook lines for desk stretches in here",
  "",
];

describe("certainAsk", () => {
  it.each(RUNS)("runs %j", (text, want) => {
    expect(certainAsk(text)).toEqual(want);
  });
  it.each(NULLS)("leaves %j to the panel or chat", (text) => {
    expect(certainAsk(text)).toBeNull();
  });
});
