/**
 * The auth callback when card 7's Google link fails or is cancelled (Task 16 review): `/login` sends any signed-in
 * visitor, the paid anonymous buyer included, on to `/home`, so a link started from the funnel goes back to the
 * funnel's own page with `link=failed` and the save card says so. Only a same-origin `/audience/<id>` page carrying
 * `funnel` counts, rebuilt by the server (nothing else of the request's address passes through); every other failed
 * sign-in keeps today's `/login?error=` exactly.
 *
 * Real: the callback, `safeNext`, the funnel page check. Stood in for: Supabase's server client (the code exchange,
 * the profile read).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const h = vi.hoisted(() => ({ exchange: { data: { user: null as null | { id: string } }, error: null as null | { message: string } } }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { exchangeCodeForSession: async () => h.exchange },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { onboarding_completed_at: "2026-12-07T10:00:00Z" } }) }) }) }),
  }),
}));

import { GET } from "../callback/route";

const ORIGIN = "http://localhost:3000";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const CANCELLED = `/login?error=${encodeURIComponent("Sign-in was cancelled or failed. Please try again.")}`;
const UNABLE = `/login?error=${encodeURIComponent("Unable to complete sign-in. Please try again.")}`;

/** The callback as Supabase calls it: `next` from the link's redirect, and Google's cancel (no code) or a code. */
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
  return to.pathname + to.search;
};

beforeEach(() => {
  h.exchange = { data: { user: { id: "anon-1" } }, error: null };
});

describe("a failed or cancelled link started from the funnel", () => {
  it.each([
    ["an audience page", `/audience/${AUD}?funnel=1`, `/audience/${AUD}?funnel=1&link=failed`],
    ["the build page", "/audience/new?funnel=1", "/audience/new?funnel=1&link=failed"],
  ])("cancelled at Google, from %s: back to that page with link=failed", async (_case, next, back) => {
    expect(await call(next)).toBe(back);
  });
  it("the code exchange fails: back to the funnel's page with link=failed", async () => {
    h.exchange = { data: { user: null }, error: { message: "Identity is already linked to another user" } };
    expect(await call(`/audience/${AUD}?funnel=1`, "c0de")).toBe(`/audience/${AUD}?funnel=1&link=failed`);
  });
  it("only the page passes through: the rest of the address is the server's own", async () => {
    expect(await call(`/audience/${AUD}?funnel=paid&status=succeeded&payment=pay_1#x`)).toBe(`/audience/${AUD}?funnel=1&link=failed`);
  });
  it("linked: the funnel's page as asked, no mark", async () => {
    expect(await call(`/audience/${AUD}?funnel=1`, "c0de")).toBe(`/audience/${AUD}?funnel=1`);
  });
});

describe("every other failed sign-in keeps today's /login?error=", () => {
  it.each([
    ["no next", null],
    ["the app's own page", "/home?claimed=1"],
    ["an audience page outside the funnel", `/audience/${AUD}`],
    ["a deeper audience path", `/audience/${AUD}/edit?funnel=1`],
    ["another host", `https://evil.example/audience/${AUD}?funnel=1`],
    ["a protocol-relative host", `//evil.example/audience/${AUD}?funnel=1`],
    ["a backslash host", `/\\evil.example/audience/${AUD}?funnel=1`],
    ["an encoded slash in the id", `/audience/..%2F..%2Fhome?funnel=1`],
  ])("cancelled, %s: /login with today's sentence", async (_case, next) => {
    expect(await call(next)).toBe(CANCELLED);
  });
  it("the code exchange fails outside the funnel: /login with today's sentence", async () => {
    h.exchange = { data: { user: null }, error: { message: "bad code" } };
    expect(await call("/home?claimed=1", "c0de")).toBe(UNABLE);
  });
});
