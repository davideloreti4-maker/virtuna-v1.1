/** @vitest-environment node */
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { proxy } from "@/proxy";

import { paidReturnRedirect, paidReturnRedirectFor } from "../paid-return";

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

describe("paidReturnRedirectFor (the request's address)", () => {
  const at = (href: string) => new URL(href, "https://attilalabs.com");
  it("Home's failed or canceled return goes back to the locked screen", () => {
    expect(paidReturnRedirectFor(at("/home?funnel=paid&status=failed&payment=pay_1"))).toBe("/start?step=locked&payment=failed");
    expect(paidReturnRedirectFor(at("/home?funnel=paid&status=canceled"))).toBe("/start?step=locked&payment=failed");
  });
  it("only on /home, only for the funnel's return, a repeated key is not one", () => {
    expect(paidReturnRedirectFor(at("/home?funnel=paid"))).toBeNull();
    expect(paidReturnRedirectFor(at("/home?funnel=paid&status=succeeded"))).toBeNull();
    expect(paidReturnRedirectFor(at("/start?funnel=paid&status=failed"))).toBeNull();
    expect(paidReturnRedirectFor(at("/home?funnel=paid&funnel=x&status=failed"))).toBeNull();
  });
});

describe("proxy: Whop's failed return", () => {
  it("is a real 307 to the locked screen, before Home's page (no session read)", async () => {
    const res = await proxy(new NextRequest("https://attilalabs.com/home?funnel=paid&status=failed&payment=pay_1"));
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location")!);
    expect(to.origin).toBe("https://attilalabs.com");
    expect(to.pathname + to.search).toBe("/start?step=locked&payment=failed");
  });
});
