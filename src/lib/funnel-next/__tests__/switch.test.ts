import { describe, expect, it } from "vitest";
import { FUNNEL_COOKIE, cookieAction, cookieSaysOn, funnelModeOf, funnelOnFor, funnelOnInRequest } from "../switch";

describe("funnelModeOf", () => {
  it("reads on and preview, anything else is off", () => {
    expect(funnelModeOf("on")).toBe("on");
    expect(funnelModeOf("preview")).toBe("preview");
    expect(funnelModeOf(undefined)).toBe("off");
    expect(funnelModeOf("true")).toBe("off");
    expect(funnelModeOf("ON")).toBe("off");
  });
});

describe("cookieAction", () => {
  it("off clears a cookie left from before and sets none", () => {
    expect(cookieAction("off", "v2", "1")).toBe("clear");
    expect(cookieAction("off", "v2", "0")).toBe("clear");
    expect(cookieAction("off", "v2", undefined)).toBe("keep");
  });
  it("on sets the cookie until it reads 1", () => {
    expect(cookieAction("on", null, undefined)).toBe("set");
    expect(cookieAction("on", null, "0")).toBe("set");
    expect(cookieAction("on", null, "1")).toBe("keep");
  });
  it("preview sets it only for ?funnel=v2", () => {
    expect(cookieAction("preview", "v2", undefined)).toBe("set");
    expect(cookieAction("preview", "v2", "0")).toBe("set");
    expect(cookieAction("preview", null, undefined)).toBe("keep");
    expect(cookieAction("preview", "1", undefined)).toBe("keep");
    expect(cookieAction("preview", null, "1")).toBe("keep");
  });
});

describe("funnelOnInRequest", () => {
  it("reads the request's cookie header (route handlers: no next/headers)", () => {
    expect(funnelOnInRequest("on", null)).toBe(true);
    expect(funnelOnInRequest("preview", `a=1; ${FUNNEL_COOKIE}=1`)).toBe(true);
    expect(funnelOnInRequest("preview", `${FUNNEL_COOKIE}=0`)).toBe(false);
    expect(funnelOnInRequest("preview", null)).toBe(false);
    expect(funnelOnInRequest("off", `${FUNNEL_COOKIE}=1`)).toBe(false);
  });
});

describe("funnelOnFor", () => {
  it("on is on for everyone, preview only with the cookie, off never", () => {
    expect(funnelOnFor("on", undefined)).toBe(true);
    expect(funnelOnFor("preview", "1")).toBe(true);
    expect(funnelOnFor("preview", undefined)).toBe(false);
    expect(funnelOnFor("off", "1")).toBe(false);
  });
});

describe("cookieSaysOn", () => {
  it("finds the cookie among others, exactly", () => {
    expect(cookieSaysOn(`a=1; ${FUNNEL_COOKIE}=1; b=2`)).toBe(true);
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=1`)).toBe(true);
    expect(cookieSaysOn(`x${FUNNEL_COOKIE}=1`)).toBe(false);
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=0`)).toBe(false);
    expect(cookieSaysOn("")).toBe(false);
  });
});
