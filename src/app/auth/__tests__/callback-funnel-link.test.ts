/**
 * The auth callback when a Google sign-in or link fails or is cancelled, with a funnel page as `next` (Task 16
 * review). Checked here:
 * - a signed-in ANONYMOUS session (card 7's link: the funnel's buyer) goes back to the funnel's page with
 *   `link=failed`, the address rebuilt from the page alone (`/audience/<id>?funnel=1&link=failed`), with any session
 *   cookie the session read refreshed;
 * - a signed-out visitor (a Google sign-in on `/login` whose `next` is a funnel page), a signed-in account, and a
 *   session read that fails get today's `/login?error=` sentences (a refreshed session's cookies with them);
 * - with any session, a `next` that is not a funnel page (none, another page, another host, a deeper or encoded path)
 *   gets today's `/login?error=` sentences;
 * - a link that succeeds goes to `next` as before.
 *
 * Real: the callback, `safeNext`, the funnel page check. Stood in for: Supabase's server client (the session read, the
 * code exchange, the profile read).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type CookieSet = { name: string; value: string; options: Record<string, unknown> };
const h = vi.hoisted(() => ({
  exchange: { data: { user: null as null | { id: string } }, error: null as null | { message: string } },
  session: { data: { user: null as null | { id: string; is_anonymous?: boolean } }, error: null as null | { message: string } },
  /** Cookies the session read writes (a refreshed session), as @supabase/ssr hands them to `setAll`. */
  refreshed: [] as CookieSet[],
  reads: 0,
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll(cookies: CookieSet[]): void } }) => ({
    auth: {
      exchangeCodeForSession: async () => h.exchange,
      getUser: async () => {
        h.reads += 1;
        if (h.refreshed.length) options.cookies.setAll(h.refreshed);
        return h.session;
      },
    },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { onboarding_completed_at: "2026-12-07T10:00:00Z" } }) }) }) }),
  }),
}));

import { GET } from "../callback/route";

const ORIGIN = "http://localhost:3000";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const CANCELLED = `/login?error=${encodeURIComponent("Sign-in was cancelled or failed. Please try again.")}`;
const UNABLE = `/login?error=${encodeURIComponent("Unable to complete sign-in. Please try again.")}`;
const BACK = `/audience/${AUD}?funnel=1&link=failed`;
const ANONYMOUS = { data: { user: { id: "anon-1", is_anonymous: true } }, error: null };
const SIGNED_OUT = { data: { user: null }, error: { message: "Auth session missing!" } };
const MEMBER = { data: { user: { id: "member-1", is_anonymous: false } }, error: null };

/** The callback as Supabase calls it: `next` from the redirect, and Google's cancel (no code) or a code. */
const call = async (next: string | null, code: string | null = null) => {
  const url = new URL("/auth/callback", ORIGIN);
  if (next !== null) url.searchParams.set("next", next);
  if (code) url.searchParams.set("code", code);
  else {
    url.searchParams.set("error", "access_denied");
    url.searchParams.set("error_description", "The user denied the request");
  }
  const res = await GET(new NextRequest(url));
  const to = new URL(res.headers.get("location")!);
  expect(to.origin).toBe(ORIGIN);
  return { to: to.pathname + to.search, res };
};
const where = async (next: string | null, code: string | null = null) => (await call(next, code)).to;
const failedExchange = () => {
  h.exchange = { data: { user: null }, error: { message: "Identity is already linked to another user" } };
};

beforeEach(() => {
  h.exchange = { data: { user: { id: "anon-1" } }, error: null };
  h.session = ANONYMOUS;
  h.refreshed = [];
  h.reads = 0;
});

describe("card 7's link (a signed-in anonymous session) failed or cancelled", () => {
  it.each([
    ["an audience page", `/audience/${AUD}?funnel=1`, BACK],
    ["the build page", "/audience/new?funnel=1", "/audience/new?funnel=1&link=failed"],
  ])("cancelled at Google, from %s: back to that page with link=failed", async (_case, next, back) => {
    expect(await where(next)).toBe(back);
  });
  it("the code exchange fails: back to the funnel's page with link=failed", async () => {
    failedExchange();
    expect(await where(`/audience/${AUD}?funnel=1`, "c0de")).toBe(BACK);
  });
  it("only the page passes through: the rest of the address is the server's own", async () => {
    expect(await where(`/audience/${AUD}?funnel=paid&status=succeeded&payment=pay_1#x`)).toBe(BACK);
  });
  it("a session the read refreshed keeps its new cookies on the way back", async () => {
    h.refreshed = [{ name: "sb-x-auth-token", value: "fresh", options: { path: "/" } }];
    const { to, res } = await call(`/audience/${AUD}?funnel=1`);
    expect(to).toBe(BACK);
    expect(res.cookies.get("sb-x-auth-token")?.value).toBe("fresh");
  });
});

describe("anyone else's failed sign-in with a funnel page as next keeps today's /login?error=", () => {
  it.each([
    ["signed out (a Google sign-in on /login)", SIGNED_OUT],
    ["signed in to an account", MEMBER],
    ["a session read that fails (counted as signed out)", { data: { user: { id: "anon-1", is_anonymous: true } }, error: { message: "Request failed" } }],
  ])("%s: cancelled → /login with today's sentence; the exchange fails → /login with today's sentence", async (_case, session) => {
    h.session = session;
    expect(await where(`/audience/${AUD}?funnel=1`)).toBe(CANCELLED);
    failedExchange();
    expect(await where(`/audience/${AUD}?funnel=1`, "c0de")).toBe(UNABLE);
  });
});

describe("the session read's refreshed cookies go with the /login redirect too", () => {
  it("a signed-in account whose session the read refreshed: /login with today's sentence and the new cookies", async () => {
    h.session = MEMBER;
    h.refreshed = [{ name: "sb-x-auth-token", value: "fresh", options: { path: "/" } }];
    const { to, res } = await call(`/audience/${AUD}?funnel=1`);
    expect(to).toBe(CANCELLED);
    expect(res.cookies.get("sb-x-auth-token")?.value).toBe("fresh");
  });
});

describe("a next that is not a funnel page keeps today's /login?error=, whatever the session", () => {
  it.each([
    ["no next", null],
    ["the app's own page", "/home?claimed=1"],
    ["an audience page outside the funnel", `/audience/${AUD}`],
    ["a deeper audience path", `/audience/${AUD}/edit?funnel=1`],
    ["another host", `https://evil.example/audience/${AUD}?funnel=1`],
    ["a protocol-relative host", `//evil.example/audience/${AUD}?funnel=1`],
    ["a backslash host", `/\\evil.example/audience/${AUD}?funnel=1`],
    ["an encoded slash in the id", `/audience/..%2F..%2Fhome?funnel=1`],
  ])("cancelled, %s: /login with today's sentence, and no session read", async (_case, next) => {
    expect(await where(next)).toBe(CANCELLED);
    expect(h.reads).toBe(0);
  });
  it("the code exchange fails: /login with today's sentence", async () => {
    failedExchange();
    expect(await where("/home?claimed=1", "c0de")).toBe(UNABLE);
  });
});

describe("a link that succeeds", () => {
  it("goes to the funnel's page as asked, no mark", async () => {
    expect(await where(`/audience/${AUD}?funnel=1`, "c0de")).toBe(`/audience/${AUD}?funnel=1`);
  });
});
