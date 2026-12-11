import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FUNNEL_COOKIE,
  FUNNEL_V3_COOKIE,
  cookieAction,
  cookieSaysOn,
  cookieSaysV3On,
  funnelModeOf,
  funnelOnFor,
  funnelOnInRequest,
  funnelV3OnInRequest,
} from "../switch";

afterEach(() => {
  vi.unstubAllEnvs();
});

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
  // The third argument defaults to the server's FUNNEL_V3: unset here, as in today's production.
  beforeEach(() => {
    vi.stubEnv("FUNNEL_V3", "");
  });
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

describe("v3", () => {
  it("preview sets the v3 cookie only for ?funnel=v3", () => {
    expect(cookieAction("preview", "v3", undefined, "v3")).toBe("set");
    expect(cookieAction("preview", "v2", undefined, "v3")).toBe("keep");
  });
  it("reads the v3 cookie", () => {
    expect(cookieSaysV3On(`a=1; ${FUNNEL_V3_COOKIE}=1`)).toBe(true);
    expect(cookieSaysV3On(`${FUNNEL_V3_COOKIE}=0`)).toBe(false);
    expect(cookieSaysV3On("funnel_v2=1")).toBe(false);
  });
  it("answers a request from its header and mode", () => {
    expect(funnelV3OnInRequest(null, "on")).toBe(true);
    expect(funnelV3OnInRequest(`${FUNNEL_V3_COOKIE}=1`, "preview")).toBe(true);
    expect(funnelV3OnInRequest(null, "preview")).toBe(false);
    expect(funnelV3OnInRequest(`${FUNNEL_V3_COOKIE}=1`, "off")).toBe(false);
  });
  it("v2 yields to v3 in the browser", () => {
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=1`)).toBe(true);
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=1; ${FUNNEL_V3_COOKIE}=1`)).toBe(false);
  });
  it("v2 yields to v3 in a request", () => {
    expect(funnelOnInRequest("on", `${FUNNEL_V3_COOKIE}=1`, "preview")).toBe(false);
    expect(funnelOnInRequest("on", null, "on")).toBe(false);
    expect(funnelOnInRequest("on", null, "off")).toBe(true);
  });
  it("v3's mode defaults to the server's FUNNEL_V3", () => {
    vi.stubEnv("FUNNEL_V3", "on");
    expect(funnelV3OnInRequest(null)).toBe(true);
    expect(funnelOnInRequest("on", null)).toBe(false);
    vi.stubEnv("FUNNEL_V3", "");
    expect(funnelV3OnInRequest(`${FUNNEL_V3_COOKIE}=1`)).toBe(false);
    expect(funnelOnInRequest("on", `${FUNNEL_V3_COOKIE}=1`)).toBe(true);
  });
});
