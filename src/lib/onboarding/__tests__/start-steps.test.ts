/**
 * start-steps.ts (plan 01-start-and-profile, Task 3): a visitor can go back to any step, never past the first
 * question they have not answered; the address and the bar; and what a visit opens with when the landing sent
 * a TikTok handle in the address.
 */
import { describe, expect, it } from "vitest";

import type { StartAnswers, StoredStart } from "../answers";
import { arrivalOf, barOf, firstOpenStep, nextStep, previousStep, resolveStep, startHref, stepParamOf } from "../start-steps";

const NONE: StartAnswers = { platforms: [], nicheSource: "typed" };
const PLATFORM: StartAnswers = { platforms: ["tiktok"], tiktokHandle: "nia", nicheSource: "typed" };
const NICHE: StartAnswers = { ...PLATFORM, niche: "budget meals" };
const ACCOUNT_NICHE: StartAnswers = { ...PLATFORM, nicheSource: "account" };
const ALL: StartAnswers = { ...NICHE, goal: "growth" };

describe("firstOpenStep", () => {
  it.each([
    ["nothing answered", NONE, "platform"],
    ["the platform", PLATFORM, "niche"],
    ["a typed niche", NICHE, "goal"],
    ["'work it out'", ACCOUNT_NICHE, "goal"],
    ["everything", ALL, "account"],
  ] as const)("%s: %s", (_, answers, want) => {
    expect(firstOpenStep(answers)).toBe(want);
  });
});

describe("resolveStep", () => {
  it("nothing asked: the first open step", () => {
    expect(resolveStep(null, NICHE)).toBe("goal");
  });
  it("an earlier step: that step", () => {
    expect(resolveStep("platform", ALL)).toBe("platform");
    expect(resolveStep("niche", ALL)).toBe("niche");
  });
  it("a step past the first open one: the first open one", () => {
    expect(resolveStep("account", PLATFORM)).toBe("niche");
    expect(resolveStep("goal", NONE)).toBe("platform");
  });
});

describe("the address and the bar", () => {
  it("reads only a known step", () => {
    expect(stepParamOf("niche")).toBe("niche");
    for (const value of ["pay", "", null, undefined, ["niche"]]) expect(stepParamOf(value)).toBeNull();
  });
  it("back and next", () => {
    expect(previousStep("platform")).toBeNull();
    expect(previousStep("account")).toBe("goal");
    expect(nextStep("goal")).toBe("account");
    expect(nextStep("account")).toBeNull();
  });
  it("the bar fills one segment per question; the account step has none", () => {
    expect([barOf("platform"), barOf("niche"), barOf("goal"), barOf("account")]).toEqual([1, 2, 3, null]);
  });
  it("the address", () => {
    expect(startHref("goal")).toBe("/start?step=goal");
  });
});

describe("arrivalOf (the landing's handle in the address)", () => {
  const FRESH: StoredStart = { ...NONE, step: "platform" };
  const arrive = (query: string, stored: StoredStart = FRESH) => arrivalOf(new URLSearchParams(query), stored);
  const handle = (typed: string) => `handle=${encodeURIComponent(typed)}`;

  it("no handle: the stored answers and step, the address's step first, as before", () => {
    expect(arrive("")).toEqual({ answers: NONE, step: "platform" });
    expect(arrive("", { ...NICHE, step: "niche" })).toEqual({ answers: NICHE, step: "niche" });
    expect(arrive("step=platform", { ...ALL, step: "account" })).toEqual({ answers: ALL, step: "platform" });
    expect(arrive("step=goal")).toEqual({ answers: NONE, step: "platform" });
  });

  // The landing's field is a plain form: untouched, it arrives as `handle=`; it shows an "@" people type anyway.
  it.each(["", "   ", "\t\n", "@", " @ "])("an empty handle %j is exactly no handle", (typed) => {
    expect(arrive(handle(typed))).toEqual(arrive(""));
    expect(arrive(handle(typed))).toEqual({ answers: NONE, step: "platform" });
    const stored: StoredStart = { ...NICHE, step: "goal" };
    expect(arrive(handle(typed), stored)).toEqual(arrive("", stored));
    expect(arrive(`${handle(typed)}&step=niche`, stored)).toEqual({ answers: NICHE, step: "niche" });
  });

  it("the form's own encoding of spaces (+) is read as spaces", () => {
    expect(arrive("handle=+++")).toEqual({ answers: NONE, step: "platform" });
    expect(arrive("handle=+%40NiaCooks+").answers.tiktokHandle).toBe("niacooks");
  });

  it.each([
    ["@NiaCooks", "niacooks"],
    ["  niacooks  ", "niacooks"],
    ["  @niacooks ", "niacooks"],
    ["@ niacooks", "niacooks"],
    ["https://www.tiktok.com/@nia.cooks?lang=en", "nia.cooks"],
    ["tiktok.com/@nia_cooks", "nia_cooks"],
  ])("%j: TikTok picked with @%s, the niche next", (typed, want) => {
    expect(arrive(handle(typed))).toEqual({
      answers: { platforms: ["tiktok"], tiktokHandle: want, nicheSource: "typed" },
      step: "niche",
    });
  });

  it("the address's handle wins over a stored one; every other stored answer stays", () => {
    const stored: StoredStart = { ...ALL, platforms: ["tiktok", "instagram"], instagramHandle: "nia.ig", step: "account" };
    const { step: _step, ...answers } = stored;
    expect(arrive(handle("@other"), stored)).toEqual({ answers: { ...answers, tiktokHandle: "other" }, step: "niche" });
  });

  it("TikTok joins a stored Instagram pick, and 'work it out' keeps reading the new handle", () => {
    expect(arrive(handle("nia"), { platforms: ["instagram"], instagramHandle: "nia.ig", nicheSource: "typed", step: "niche" }).answers).toEqual({
      platforms: ["tiktok", "instagram"],
      tiktokHandle: "nia",
      instagramHandle: "nia.ig",
      nicheSource: "typed",
    });
    expect(arrive(handle("other"), { ...ACCOUNT_NICHE, step: "goal" }).answers).toEqual({ ...ACCOUNT_NICHE, tiktokHandle: "other" });
  });

  it("goes through resolveStep: the address may still ask for an earlier step, never a later open one", () => {
    expect(arrive(`${handle("nia")}&step=platform`).step).toBe("platform");
    expect(arrive(`${handle("nia")}&step=account`).step).toBe("niche");
  });

  it.each(["nia cooks", "nia!", "nia@example.com", "https://example.com/nia", "x".repeat(51)])(
    "%j cannot be a handle: the platform step, their text to correct, nothing answered for them",
    (typed) => {
      expect(arrive(handle(typed))).toEqual({ answers: NONE, step: "platform", tiktokDraft: typed });
      expect(arrive(handle(typed), { ...ALL, step: "account" })).toEqual({ answers: ALL, step: "platform", tiktokDraft: typed });
      expect(arrive(`${handle(typed)}&step=account`, { ...ALL, step: "account" }).step).toBe("platform");
    },
  );

  it("the text to correct comes without the spaces around it and the \"@\" the field already shows", () => {
    expect(arrive(handle("  @nia cooks  ")).tiktokDraft).toBe("nia cooks");
  });

  it("a broken escape in the address never throws", () => {
    expect(() => arrive("handle=%E0%A4%A&plan=pro")).not.toThrow();
    expect(arrive("handle=%E0%A4%A").step).toBe("platform");
  });
});
