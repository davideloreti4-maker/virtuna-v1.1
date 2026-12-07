import { describe, expect, it } from "vitest";
import { addressWithoutReturn, funnelReturnPath, whopReturnOf } from "../whop-return";

describe("whopReturnOf", () => {
  it("reads Whop's status and payment on the funnel's return address", () => {
    expect(whopReturnOf(new URLSearchParams("funnel=paid&payment=pay_1&status=succeeded"))).toEqual({ status: "succeeded", paymentId: "pay_1" });
    expect(whopReturnOf(new URLSearchParams("funnel=paid&status=failed")).status).toBe("failed");
    expect(whopReturnOf(new URLSearchParams("funnel=paid&status=canceled")).status).toBe("canceled");
  });
  it("a status without funnel=paid, or an unknown one, is no return", () => {
    expect(whopReturnOf(new URLSearchParams("status=succeeded"))).toEqual({ status: null, paymentId: null });
    expect(whopReturnOf(new URLSearchParams("funnel=paid&status=paid"))).toEqual({ status: null, paymentId: null });
  });
});

describe("addressWithoutReturn", () => {
  it("drops payment and status, marks the funnel, keeps other params and the hash", () => {
    const u = new URL("https://attilalabs.com/audience/aud-1?funnel=paid&tab=x&payment=pay_1&status=succeeded#top");
    expect(addressWithoutReturn(u)).toBe("/audience/aud-1?funnel=1&tab=x#top");
  });
});

describe("funnelReturnPath", () => {
  it("the audience page when the build made one, the build page before", () => {
    expect(funnelReturnPath("0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa")).toBe("/audience/0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa?funnel=paid");
    expect(funnelReturnPath(null)).toBe("/audience/new?funnel=paid");
  });
});
