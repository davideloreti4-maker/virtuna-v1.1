/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AMREntry, JwtPayload, User, UserIdentity } from "@supabase/supabase-js";

/**
 * Only the Supabase clients are faked (the auth server and the database are I/O); the route's own checks run.
 * The session's sign-in method is read from the VERIFIED claims (`auth.getClaims()`), never from the request:
 * with email confirmation off, a password session's email proves nothing (owner ruling 2026-12-07).
 */
type Caller = Pick<User, "id" | "email" | "is_anonymous" | "identities">;

let user: Caller | null = null;
let claims: { data: { claims: JwtPayload } | null; error: { message: string } | null } = { data: null, error: null };
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user } }),
      getClaims: async () => claims,
    },
  }),
}));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ rpc }) }));

import { POST } from "../route";

const req = (body = "{}") =>
  new Request("https://attilalabs.com/api/funnel/restore", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://attilalabs.com" },
    body,
  });

const EMAIL = "buyer@example.com";
const SIGNED_IN_AT = 1_765_100_000;

/** A Google identity as `getUser()` lists it, holding the email Google vouched for. */
const google = (email: string): UserIdentity => ({
  id: "1098",
  identity_id: "c0ffee00-0000-4000-8000-000000000001",
  user_id: "u1",
  provider: "google",
  identity_data: { email, email_verified: true, sub: "1098" },
});

/** The caller's verified access-token claims: the `JwtPayload` shape, `amr` as Supabase Auth issues it. */
function signedInWith(amr: AMREntry[] | string[], id = "u1"): void {
  claims = {
    data: {
      claims: {
        iss: "https://project.supabase.co/auth/v1",
        sub: id,
        aud: "authenticated",
        exp: SIGNED_IN_AT + 3600,
        iat: SIGNED_IN_AT,
        role: "authenticated",
        aal: "aal1",
        session_id: "5e551011-0000-4000-8000-000000000001",
        email: EMAIL,
        is_anonymous: false,
        amr,
      },
    },
    error: null,
  };
}

const method = (name: string): AMREntry[] => [{ method: name, timestamp: SIGNED_IN_AT }];

beforeEach(() => {
  user = null;
  claims = { data: null, error: null };
  rpc.mockReset();
  rpc.mockResolvedValue({ data: "moved", error: null });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/funnel/restore", () => {
  it("refuses an anonymous or signed-out caller", async () => {
    expect((await POST(req())).status).toBe(401);
    user = { id: "u", email: undefined, is_anonymous: true };
    signedInWith(method("anonymous"), "u");
    expect((await POST(req())).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a signed-in account with no email", async () => {
    user = { id: "u1", email: undefined, is_anonymous: false };
    signedInWith(method("otp"));
    expect((await POST(req())).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("moves by the caller's own verified email, never one from the body", async () => {
    user = { id: "u1", email: EMAIL, is_anonymous: false };
    signedInWith(method("otp"));
    const res = await POST(req(JSON.stringify({ email: "someone-else@example.com", p_email: "someone-else@example.com" })));
    expect(rpc).toHaveBeenCalledWith("move_paid_anonymous_plan", { p_to: "u1", p_email: EMAIL });
    expect(await res.json()).toEqual({ outcome: "moved" });
  });

  describe("only a sign-in that proved the inbox moves a plan", () => {
    it.each([
      ["an emailed code (verifyOtp issues `otp`)", method("otp")],
      ["a magic link opened through PKCE", method("magiclink")],
      ["an emailed code in the RFC 8176 string form", ["otp"]],
    ])("%s: moved", async (_label, amr) => {
      user = { id: "u1", email: EMAIL, is_anonymous: false };
      signedInWith(amr);
      const res = await POST(req());
      expect(res.status).toBe(200);
      expect(rpc).toHaveBeenCalledWith("move_paid_anonymous_plan", { p_to: "u1", p_email: EMAIL });
    });

    it("Google, whose identity holds the account's email: moved", async () => {
      user = { id: "u1", email: EMAIL, is_anonymous: false, identities: [google("Buyer@Example.com")] };
      signedInWith(method("oauth"));
      expect((await POST(req())).status).toBe(200);
      expect(rpc).toHaveBeenCalledTimes(1);
    });

    it.each([
      ["a password", method("password")],
      ["a password, then a TOTP step", [{ method: "totp", timestamp: SIGNED_IN_AT + 60 }, ...method("password")]],
      ["a password in the RFC 8176 string form", ["password"]],
      ["no method at all", []],
    ])("%s: 403 verify_email, nothing moves", async (_label, amr) => {
      user = { id: "u1", email: EMAIL, is_anonymous: false };
      signedInWith(amr);
      const res = await POST(req());
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "verify_email" });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("an OAuth sign-in whose Google identity holds another email proves nothing about this one: 403", async () => {
      // A password account opened on the buyer's email (no confirmation in prod), then a Google identity of the
      // attacker's own linked to it: the Google sign-in proves the attacker's inbox, not the account email's.
      user = { id: "u1", email: EMAIL, is_anonymous: false, identities: [google("someone-else@gmail.com")] };
      signedInWith(method("oauth"));
      const res = await POST(req());
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "verify_email" });
      expect(rpc).not.toHaveBeenCalled();
    });

    it("an OAuth sign-in with no Google identity: 403", async () => {
      user = { id: "u1", email: EMAIL, is_anonymous: false, identities: [] };
      signedInWith(method("oauth"));
      expect((await POST(req())).status).toBe(403);
      expect(rpc).not.toHaveBeenCalled();
    });

    it("claims of another user's session are not this caller's proof: 401", async () => {
      user = { id: "u1", email: EMAIL, is_anonymous: false };
      signedInWith(method("otp"), "u2");
      expect((await POST(req())).status).toBe(401);
      expect(rpc).not.toHaveBeenCalled();
    });

    it("claims that cannot be read or verified: 500, nothing moves", async () => {
      user = { id: "u1", email: EMAIL, is_anonymous: false };
      claims = { data: null, error: { message: "jwks fetch failed" } };
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      expect((await POST(req())).status).toBe(500);
      expect(consoleError).toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    });
  });

  it("a database error is a 500, not a silent 'none'", async () => {
    user = { id: "u1", email: EMAIL, is_anonymous: false };
    signedInWith(method("otp"));
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await POST(req())).status).toBe(500);
    expect(consoleError).toHaveBeenCalledWith("[funnel/restore] move failed", { message: "boom" });
  });

  it.each(["moved", "none", "target-has-plan"])("passes the function's outcome %s through", async (outcome) => {
    user = { id: "u1", email: EMAIL, is_anonymous: false };
    signedInWith(method("otp"));
    rpc.mockResolvedValue({ data: outcome, error: null });
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ outcome });
  });

  it.each([["an unknown word", "partial"], ["nothing", null], ["a number", 1]])(
    "an outcome the function never documents (%s) is a 500, not a guess",
    async (_label, data) => {
      user = { id: "u1", email: EMAIL, is_anonymous: false };
      signedInWith(method("otp"));
      rpc.mockResolvedValue({ data, error: null });
      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      const res = await POST(req());
      expect(res.status).toBe(500);
      expect(await res.json()).not.toHaveProperty("outcome");
      expect(consoleError).toHaveBeenCalledWith("[funnel/restore] unexpected outcome", data);
    },
  );
});
