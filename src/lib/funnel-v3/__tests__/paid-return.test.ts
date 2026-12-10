import { describe, expect, it } from "vitest";

import { paidReturnRedirect } from "../paid-return";

describe("paidReturnRedirect", () => {
  it("failed and canceled go back to the locked screen with part 1's sentence", () => {
    expect(paidReturnRedirect({ funnel: "paid", status: "failed", payment: "pay_1" })).toBe("/start?step=locked&payment=failed");
    expect(paidReturnRedirect({ funnel: "paid", status: "canceled" })).toBe("/start?step=locked&payment=failed");
  });
  it("succeeded, no status, or not the funnel's return: Home", () => {
    expect(paidReturnRedirect({ funnel: "paid", status: "succeeded" })).toBeNull();
    expect(paidReturnRedirect({ funnel: "paid" })).toBeNull();
    expect(paidReturnRedirect({ status: "failed" })).toBeNull();
    expect(paidReturnRedirect({ funnel: ["paid", "x"], status: "failed" })).toBeNull();
  });
});
