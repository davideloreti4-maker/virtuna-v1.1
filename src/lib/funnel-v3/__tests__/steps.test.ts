import { describe, expect, it } from "vitest";
import { filledOf, firstOpenStep, payParamOf, previousStep, resolvePay, resolveStep, stepParamOf, v3Href } from "../steps";

describe("steps", () => {
  it("opens at the first unanswered question", () => {
    expect(firstOpenStep({})).toBe("goal");
    expect(firstOpenStep({ goal: "grow" })).toBe("account");
    expect(firstOpenStep({ goal: "grow", handle: "sierra", platform: "tiktok" })).toBe("locked");
    expect(firstOpenStep({ goal: "sell", noAccount: true })).toBe("locked");
  });
  it("never opens past the first unanswered question", () => {
    expect(resolveStep("locked", { goal: "grow" })).toBe("account");
    expect(resolveStep("goal", { goal: "grow", noAccount: true })).toBe("goal");
    expect(resolveStep(null, { goal: "grow", noAccount: true })).toBe("locked");
  });
  it("the sheet only on the locked screen, and the card step only with an email", () => {
    expect(resolvePay("email", "account", {})).toBeNull();
    expect(resolvePay("card", "locked", { goal: "grow", noAccount: true })).toBe("email");
    expect(resolvePay("card", "locked", { goal: "grow", noAccount: true, email: "a@b.co" })).toBe("card");
    expect(resolvePay(null, "locked", {})).toBeNull();
  });
  it("reads and writes the address", () => {
    expect(stepParamOf("account")).toBe("account");
    expect(stepParamOf("platform")).toBeNull();
    expect(payParamOf("card")).toBe("card");
    expect(payParamOf("x")).toBeNull();
    expect(v3Href("locked", "email")).toBe("/start?step=locked&pay=email");
    expect(v3Href("goal")).toBe("/start?step=goal");
    expect(v3Href("locked", null, { payment: "failed" })).toBe("/start?step=locked&payment=failed");
  });
  it("Back and the header's segments: one per question, none on the locked screen", () => {
    expect(previousStep("goal")).toBeNull();
    expect(previousStep("locked")).toBe("account");
    expect([filledOf("goal"), filledOf("account"), filledOf("locked")]).toEqual([1, 2, null]);
  });
});
