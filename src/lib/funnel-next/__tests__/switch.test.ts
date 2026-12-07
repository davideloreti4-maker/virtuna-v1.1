import { describe, expect, it } from "vitest";
import { FUNNEL_COOKIE, cookieAction, cookieSaysOn, funnelModeOf, funnelOnFor } from "../switch";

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
    expect(cookieAction("off", "v2", true)).toBe("clear");
    expect(cookieAction("off", "v2", false)).toBe("keep");
  });
  it("on sets the cookie for every browser once", () => {
    expect(cookieAction("on", null, false)).toBe("set");
    expect(cookieAction("on", null, true)).toBe("keep");
  });
  it("preview sets it only for ?funnel=v2", () => {
    expect(cookieAction("preview", "v2", false)).toBe("set");
    expect(cookieAction("preview", null, false)).toBe("keep");
    expect(cookieAction("preview", "1", false)).toBe("keep");
    expect(cookieAction("preview", null, true)).toBe("keep");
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
