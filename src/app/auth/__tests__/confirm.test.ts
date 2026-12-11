/**
 * /auth/confirm (spec part 2, "Confirming the email", step 3). Real: the route and `safeNext`. Stood in for:
 * Supabase's server client (`verifyOtp`, which sets the session cookies through `setAll` when the token is good).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type CookieSet = { name: string; value: string; options: Record<string, unknown> };
const h = vi.hoisted(() => ({ error: null as null | { message: string }, calls: [] as unknown[] }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll(cookies: CookieSet[]): void } }) => ({
    auth: {
      verifyOtp: async (args: unknown) => {
        h.calls.push(args);
        if (!h.error) options.cookies.setAll([{ name: "sb-proj-auth-token", value: "session", options: { path: "/" } }]);
        return { data: {}, error: h.error };
      },
    },
  }),
}));

import * as route from "../confirm/route";
import { CONFIRM_FAILED, GET } from "../confirm/route";

const ORIGIN = "http://localhost:3000";
const call = (params: Record<string, string>) => {
  const url = new URL("/auth/confirm", ORIGIN);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return GET(new NextRequest(url));
};
const where = (res: Response) => {
  const u = new URL(res.headers.get("location")!);
  return `${u.pathname}${u.search}`;
};
const FAILED = `/login?error=${encodeURIComponent(CONFIRM_FAILED)}`;

beforeEach(() => {
  h.error = null;
  h.calls = [];
});

describe("GET /auth/confirm", () => {
  it("the confirm mail's button: verifies the email change, sets the session, goes to next", async () => {
    const res = await call({ token_hash: "abc", type: "email_change", next: "/home" });
    expect(res.status).toBe(307);
    expect(where(res)).toBe("/home");
    expect(h.calls).toEqual([{ type: "email_change", token_hash: "abc" }]);
    expect(res.cookies.get("sb-proj-auth-token")?.value).toBe("session");
  });

  it("the ready mail's sign-in link, with a query on next", async () => {
    expect(where(await call({ token_hash: "abc", type: "magiclink", next: "/home?funnel=ready" }))).toBe("/home?funnel=ready");
  });

  it("next is a same-origin path or /home", async () => {
    expect(where(await call({ token_hash: "abc", type: "magiclink", next: "//evil.example" }))).toBe("/home");
    expect(where(await call({ token_hash: "abc", type: "magiclink", next: "https://evil.example/x" }))).toBe("/home");
    expect(where(await call({ token_hash: "abc", type: "magiclink" }))).toBe("/home");
    // Dot segments that resolve to a path starting with "//" (a host to the browser) stay on the site.
    for (const next of ["/.//evil.example", "/%2e%2e//evil.example/login"]) {
      const res = await call({ token_hash: "abc", type: "magiclink", next });
      expect(new URL(res.headers.get("location")!).origin).toBe(ORIGIN);
      expect(where(res)).toBe("/home");
    }
  });

  it("no hash, or a type this route does not take: /login with the sentence, nothing verified", async () => {
    expect(where(await call({ type: "magiclink" }))).toBe(FAILED);
    expect(where(await call({ token_hash: "abc", type: "recovery" }))).toBe(FAILED);
    expect(h.calls).toEqual([]);
  });

  it("a refused token (expired, used): /login with the sentence, no session", async () => {
    h.error = { message: "Token has expired or is invalid" };
    const res = await call({ token_hash: "abc", type: "email_change", next: "/home" });
    expect(where(res)).toBe(FAILED);
    expect(res.cookies.get("sb-proj-auth-token")).toBeUndefined();
  });
});

describe("HEAD /auth/confirm", () => {
  // Next answers a HEAD with the route's GET when the route exports no HEAD: a mail scanner's HEAD on the link would
  // then spend the one-time token before the buyer clicks. The route's own HEAD verifies nothing.
  it("is the route's own, answers 200 and never verifies the token", async () => {
    const head = (route as Record<string, unknown>).HEAD;
    expect(typeof head).toBe("function");
    const url = new URL("/auth/confirm?token_hash=abc&type=magiclink&next=%2Fhome", ORIGIN);
    const res = (await (head as (r: NextRequest) => Response | Promise<Response>)(new NextRequest(url, { method: "HEAD" }))) as Response;
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(h.calls).toEqual([]);
  });
});
