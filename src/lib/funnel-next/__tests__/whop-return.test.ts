import { describe, expect, it } from "vitest";
import { addressWithoutReturn, whopReturnOf } from "../whop-return";

describe("whopReturnOf", () => {
  it("reads Whop's status and payment", () => {
    expect(whopReturnOf(new URLSearchParams("funnel=paid&payment=pay_1&status=succeeded"))).toEqual({ status: "succeeded", paymentId: "pay_1" });
    expect(whopReturnOf(new URLSearchParams("status=failed")).status).toBe("failed");
    expect(whopReturnOf(new URLSearchParams("status=canceled")).status).toBe("canceled");
  });
  it("anything else is no return", () => {
    expect(whopReturnOf(new URLSearchParams("status=paid"))).toEqual({ status: null, paymentId: null });
    expect(whopReturnOf(new URLSearchParams(""))).toEqual({ status: null, paymentId: null });
  });
});

describe("addressWithoutReturn", () => {
  it("drops payment and status, keeps the funnel and the niche", () => {
    const u = new URL("https://attilalabs.com/feed?funnel=paid&niche=comedy&payment=pay_1&status=succeeded");
    expect(addressWithoutReturn(u)).toBe("/feed?funnel=1&niche=comedy");
  });
});
