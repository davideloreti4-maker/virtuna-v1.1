/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { applyFunnelCookie } from "../proxy-cookie";

const at = (path: string, cookie?: string) =>
  new NextRequest(`https://attilalabs.com${path}`, cookie ? { headers: { cookie } } : undefined);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("applyFunnelCookie", () => {
  it("preview: /?funnel=v2 sets a readable cookie for 30 days", () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    const res = applyFunnelCookie(at("/?funnel=v2"), NextResponse.next());
    const c = res.cookies.get("funnel_v2");
    expect(c?.value).toBe("1");
    expect(c?.httpOnly).toBe(false);
    expect(c?.maxAge).toBe(60 * 60 * 24 * 30);
    expect(c?.path).toBe("/");
  });
  it("preview: a plain visit sets nothing", () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    const res = applyFunnelCookie(at("/"), NextResponse.next());
    expect(res.cookies.get("funnel_v2")).toBeUndefined();
  });
  it("off: an old cookie is cleared", () => {
    vi.stubEnv("FUNNEL_V2", "off");
    const res = applyFunnelCookie(at("/", "funnel_v2=1"), NextResponse.next());
    expect(res.cookies.get("funnel_v2")?.value).toBe("");
  });
  it("keeps a redirect a redirect", () => {
    vi.stubEnv("FUNNEL_V2", "on");
    const redirect = NextResponse.redirect("https://attilalabs.com/login");
    const res = applyFunnelCookie(at("/home"), redirect);
    expect(res.status).toBe(307);
    expect(res.cookies.get("funnel_v2")?.value).toBe("1");
  });
  it("on: a cookie that does not read 1 is set again (server and browser agree)", () => {
    vi.stubEnv("FUNNEL_V2", "on");
    const res = applyFunnelCookie(at("/", "funnel_v2=0"), NextResponse.next());
    expect(res.cookies.get("funnel_v2")?.value).toBe("1");
  });
});

describe("applyFunnelCookie, v3", () => {
  it("preview: /?funnel=v3 sets funnel_v3, not funnel_v2", () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    vi.stubEnv("FUNNEL_V3", "preview");
    const res = applyFunnelCookie(at("/?funnel=v3"), NextResponse.next());
    expect(res.cookies.get("funnel_v3")?.value).toBe("1");
    expect(res.cookies.get("funnel_v2")).toBeUndefined();
  });
  it("off: an old v3 cookie is cleared; v2 untouched", () => {
    vi.stubEnv("FUNNEL_V2", "on");
    vi.stubEnv("FUNNEL_V3", "off");
    const res = applyFunnelCookie(at("/", "funnel_v2=1; funnel_v3=1"), NextResponse.next());
    expect(res.cookies.get("funnel_v3")?.value).toBe("");
    expect(res.cookies.get("funnel_v2")).toBeUndefined();
  });
});
