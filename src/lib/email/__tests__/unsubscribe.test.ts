import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unsubscribeHref, unsubscribeToken, userIdOfUnsubscribeToken } from "../unsubscribe";

const U = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("unsubscribe tokens", () => {
  it("round-trips", () => {
    expect(userIdOfUnsubscribeToken(unsubscribeToken(U))).toBe(U);
  });
  it("refuses a forged or altered token", () => {
    const t = unsubscribeToken(U);
    expect(userIdOfUnsubscribeToken(t.slice(0, -2) + "xx")).toBeNull();
    expect(userIdOfUnsubscribeToken(`00000000-0000-4000-8000-000000000002.${t.split(".")[1]}`)).toBeNull();
    expect(userIdOfUnsubscribeToken("junk")).toBeNull();
    expect(userIdOfUnsubscribeToken(`${t}.x`)).toBeNull();
  });
  it("the link", () => {
    expect(unsubscribeHref(U)).toMatch(/^https:\/\/attilalabs\.com\/api\/email\/unsubscribe\?t=/);
  });
  it("no secret: no token that verifies", () => {
    const t = unsubscribeToken(U);
    vi.stubEnv("CRON_SECRET", "");
    expect(userIdOfUnsubscribeToken(t)).toBeNull();
  });
});
