import { describe, expect, it } from "vitest";
import { clientIpOf } from "../client-ip";

describe("clientIpOf (Vercel's headers)", () => {
  it("prefers x-vercel-forwarded-for, then the first x-forwarded-for entry, then x-real-ip", () => {
    expect(clientIpOf(new Headers({ "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.7");
    expect(clientIpOf(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
    expect(clientIpOf(new Headers({ "x-real-ip": "192.0.2.4" }))).toBe("192.0.2.4");
  });
  it("none: null (local dev)", () => {
    expect(clientIpOf(new Headers())).toBeNull();
    expect(clientIpOf(new Headers({ "x-forwarded-for": " " }))).toBeNull();
  });
});
