import { describe, expect, it } from "vitest";

import { FIRST_RUN_WORDS as W } from "../first-run-words";

/** Every string the words make, functions called with sample answers. */
function leaves(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") {
    const out: string[] = [];
    for (const arg of [9, 1, "sierra", null]) {
      try {
        const s = (v as (a: unknown) => unknown)(arg);
        if (typeof s === "string") out.push(s);
      } catch {
        /* this sample is not this function's */
      }
    }
    return out;
  }
  if (v && typeof v === "object") return Object.values(v).flatMap(leaves);
  return [];
}

/** Any form of "simulate" but the describing word "simulated" (Simulate, simulates, simulating, simulation…). */
const NOT_SIMULATED = /\bsimulat(?!ed\b)/i;

describe("FIRST_RUN_WORDS", () => {
  it("the guard catches every form but 'simulated'", () => {
    for (const bad of ["Simulate", "simulates", "Simulating", "a simulation", "Simulator"]) expect(bad, bad).toMatch(NOT_SIMULATED);
    for (const ok of ["simulated", "1,000 simulated viewers", "Simulated."]) expect(ok, ok).not.toMatch(NOT_SIMULATED);
  });

  it("never says Simulate or simulate (simulated is the only form)", () => {
    for (const s of leaves(W)) expect(s, s).not.toMatch(NOT_SIMULATED);
  });

  it("the spec's lines, word for word", () => {
    expect(W.status.startingTrial).toBe("Starting your trial…");
    expect(W.status.building).toBe("Building your audience");
    expect(W.status.read(9)).toBe("Building your audience · 9 videos read");
    expect(W.status.read(1)).toBe("Building your audience · 1 video read");
    expect(W.status.ready).toBe("Your 1,000 simulated viewers are ready");
    expect(W.status.fromNiche).toBe("Building your audience from your niche");
    expect(W.status.thin("sierra")).toBe("We couldn't read @sierra. It may be private or have no posts yet.");
    expect(W.status.failed).toBe("That's on our side. Try again.");
    expect(W.status.stillBuilding).toBe("Still building…");
    expect(W.card.title(W.goal.grow)).toBe("Your first Test · More views");
    expect(W.card.waits).toBe("Runs when your audience is ready");
    expect(W.card.playing).toBe("Playing it to your simulated audience");
    expect(W.upload.title).toBe("Test a video you haven't posted");
    expect(W.upload.ready).toBe("Play it to your 1,000 simulated viewers");
    expect(W.toast.result).toBe("Your first result is in");
    expect(W.niche.placeholder).toBe("e.g. busy parents who meal-prep");
    expect(W.confirm.line).toBe("Confirm your email to keep your account");
    expect(W.mail.built("sierra")).toBe("1,000 simulated viewers, built from @sierra's videos.");
    expect(W.mail.otherDevice).toBe("On another device? Use the button in our 'Confirm your email' message to sign in there.");
  });

  it("the build sheet's lines (design pass 2026-12-11, F6), word for word", () => {
    expect(W.sheet.building).toBe("Building your audience");
    expect(W.sheet.ready).toBe("Your audience is ready");
    expect(`${W.sheet.step(2, 3)} · ${W.sheet.read(12)}`).toBe("Step 2 of 3 · 12 videos read");
    expect([W.sheet.read(1), W.sheet.read(1200)]).toEqual(["1 video read", "1,200 videos read"]);
    // The spec's line, in two keys: the mail promise is said only to a buyer with an address (first-run-state).
    expect(`${W.sheet.background} ${W.sheet.mailWhenReady}`).toBe("About two minutes. It keeps going if you close Attila. We'll email you when it's ready.");
    expect([W.sheet.builtFrom(12), W.sheet.builtFromNiche]).toEqual(["Built from 12 of your videos.", "Built from your niche."]);
    expect(W.sheet.builtFrom(1200)).toBe("Built from 1,200 of your videos.");
    // Stopped: a short title, the reason under it.
    expect([W.sheet.thinTitle("sierra"), W.sheet.thinLine]).toEqual(["We couldn't read @sierra", "It may be private or have no posts yet."]);
    expect(W.sheet.thinTitle(null)).toBe("We couldn't read your account");
    expect([W.sheet.nicheThinTitle, W.sheet.nicheThinLine]).toEqual(["Not enough videos for that niche", "Try other words."]);
    expect([W.sheet.failedTitle, W.sheet.failedLine]).toEqual(["Something went wrong", "That's on our side. Try again."]);
    expect(W.sheet.trialTitle).toBe("Starting your trial");
  });

  it("no em dash in any line, and no arrow (a button never carries one)", () => {
    for (const s of leaves(W)) expect(s, s).not.toMatch(/[—–→←]/);
  });

  it("the rest of the spec's lines, word for word (split where the spec joins two with ' · ')", () => {
    expect(W.goal.sell).toBe("More sales");
    expect(W.status.read(1200)).toBe("Building your audience · 1,200 videos read");
    expect([W.problem.otherHandle, W.problem.describe, W.problem.tryAgain]).toEqual(["Use a different @", "Describe your niche instead", "Try again"]);
    expect([W.card.latestPost, W.card.firstVideo, W.card.addOne, W.card.open]).toEqual(["Your latest post", "Your first video", "Add one to test it on them", "Open"]);
    expect([W.card.said, W.card.watchEnd, W.card.got]).toEqual(["Attila said", "watch to the end", "It got"]);
    expect([W.card.views(604, false), W.card.views(604, true), W.card.views(1, false), W.card.views(1, true)]).toEqual(["views", "views so far", "view", "view so far"]);
    // Today's TestingCard / upload words (src/lib/funnel-next/words.ts), as the spec says.
    expect([W.card.failed, W.card.tryAgain]).toEqual(["The Test didn't finish.", "Try again"]);
    expect([W.niche.title, W.niche.submit, W.niche.account]).toEqual(["What's your niche?", "Build my audience", "Add your account instead"]);
    expect(W.toast.view).toBe("View");
    expect(W.toast.held).toBe("Runs when your audience is ready");
    expect(W.sheet.viewers).toBe("1,000 simulated viewers");
    // The first sentence of TestingCard's lines: "Choose a video" stands right under them (design pass 2026-12-11).
    expect([W.card.untestable, W.card.noLatest]).toEqual(["We couldn't test your latest post.", "We couldn't find your latest post."]);
    expect([W.sheet.lookAround, W.sheet.playing, W.sheet.done, W.sheet.seeResult]).toEqual(["Look around", "Your latest post is playing to them now.", "Done", "See your first result"]);
    expect(W.sidebar.building).toBe("Building");
    expect(W.confirm.action).toBe("Enter code");
    expect(W.confirm.taken).toBe("This email has an account. Sign in to move your trial there.");
    expect([W.mail.subject, W.mail.button]).toEqual(["Your audience is ready", "See your audience"]);
    expect(W.mail.latest).toBe("Open Attila to see what it says about your latest post.");
    // No handle (a described build): part 1's own sentence for it (V3_WORDS.locked.readyLine).
    expect(W.mail.built(null)).toBe("1,000 simulated viewers, built from your niche.");
  });
});
