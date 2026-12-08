import { describe, expect, it } from "vitest";
import { clientIpOf } from "../client-ip";

describe("clientIpOf (Vercel's headers)", () => {
  it("prefers the first x-forwarded-for entry (Vercel overwrites it), then x-vercel-forwarded-for, then x-real-ip", () => {
    expect(clientIpOf(new Headers({ "x-forwarded-for": "203.0.113.7", "x-vercel-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.7");
    expect(clientIpOf(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
    expect(clientIpOf(new Headers({ "x-vercel-forwarded-for": "203.0.113.9", "x-real-ip": "192.0.2.4" }))).toBe("203.0.113.9");
    expect(clientIpOf(new Headers({ "x-real-ip": "192.0.2.4" }))).toBe("192.0.2.4");
  });
  it("no header, or a blank one: null", () => {
    expect(clientIpOf(new Headers())).toBeNull();
    expect(clientIpOf(new Headers({ "x-forwarded-for": " " }))).toBeNull();
  });
  it("loopback (next dev sets x-forwarded-for to the socket address): null, and no later header is read", () => {
    for (const ip of ["::1", "127.0.0.1", "127.8.9.10", "::ffff:127.0.0.1", "::FFFF:127.0.0.1"]) {
      expect(clientIpOf(new Headers({ "x-forwarded-for": ip }))).toBeNull();
    }
    expect(clientIpOf(new Headers({ "x-forwarded-for": "::1", "x-real-ip": "192.0.2.4" }))).toBeNull();
    expect(clientIpOf(new Headers({ "x-forwarded-for": "128.0.0.1" }))).toBe("128.0.0.1");
    expect(clientIpOf(new Headers({ "x-forwarded-for": "::ffff:198.51.100.1" }))).toBe("::ffff:198.51.100.1");
    expect(clientIpOf(new Headers({ "x-forwarded-for": "::12" }))).toBe("::12");
  });
});
