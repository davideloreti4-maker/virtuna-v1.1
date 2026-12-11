/**
 * route-product-seal.test.ts — the chat's skill gating under the funnel's wall with the plan (spec 2026-12-10
 * part 2, "Unsealing paid buyers"). A $1 buyer stays anonymous until they confirm an email; the turn must treat
 * them as the paying creator they are: the paid skills bound, the creative model, a call that runs. An anonymous
 * visitor who bought nothing still gets words only. The seal reads the plan once (none for a member); since #741 the
 * usage gate (`chatGate`) reads it once more for every customer's turn, a sealed visitor's turn excepted (the buyer's
 * second read is the 12-10 final review's parked minor). The real route and loop, with only the I/O faked
 * (turn-harness.ts).
 */
import { describe, expect, it } from "vitest";

import { roleModel } from "@/lib/engine/qwen/roles";

import { callRound, db, hookRuns, lastRequest, order, post, readAll, script, signInAnonymously, textRound } from "./turn-harness";

const ANON = "anon-1";
const boundTools = () => ((lastRequest().tools ?? []) as Array<{ function: { name: string } }>).map((t) => t.function.name);
const planReads = () => order.filter((step) => step === "db:user_subscriptions").length;

function trialRunning(): void {
  db().tables.user_subscriptions = [
    {
      user_id: ANON,
      virtuna_tier: "free",
      trial_started_at: new Date(Date.now() - 60_000).toISOString(),
      trial_ends_at: new Date(Date.now() + 86_400_000).toISOString(),
    },
  ];
}

describe("the chat's skill gating, with the plan", () => {
  it("an anonymous visitor who bought nothing: no paid skill bound, the refusing model, a call to one never runs", async () => {
    signInAnonymously(ANON);
    db().tables.user_subscriptions = [];
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("In words, then.")]);
    await readAll(await post({ ask: "give me 5 hooks for meal prep" }));
    expect(boundTools()).not.toContain("generate_hooks");
    expect(lastRequest().model).toBe(roleModel("chat.anonymous"));
    expect(hookRuns).toEqual([]);
    expect(planReads()).toBe(1);
  });

  it("an anonymous buyer with a running trial: the paid skills bound, and a call to one runs", async () => {
    signInAnonymously(ANON);
    trialRunning();
    script([callRound("generate_hooks", { topic: "meal prep" }), textRound("Here are five.")]);
    await readAll(await post({ ask: "give me 5 hooks for meal prep" }));
    expect(boundTools()).toContain("generate_hooks");
    expect(lastRequest().model).not.toBe(roleModel("chat.anonymous"));
    expect(hookRuns).toHaveLength(1);
    // The seal's read, then the usage gate's.
    expect(planReads()).toBe(2);
  });

  it("a member's seal costs no plan read: the one read is the usage gate's", async () => {
    script([textRound("Post the night-shift story.")]);
    await readAll(await post({ ask: "what should I post today?" }));
    expect(planReads()).toBe(1);
  });
});
