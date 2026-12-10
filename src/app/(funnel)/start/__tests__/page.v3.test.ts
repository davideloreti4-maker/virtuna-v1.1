/** @vitest-environment node */
/**
 * /start under FUNNEL_V3 (spec 2026-12-10 part 1; final review). A session that pays (anonymous too) goes to the app:
 * Back from Home after paying would otherwise reopen the checkout and sell a second plan. A paying member without the
 * onboarding stamp is stamped first: the middleware sends a signed-in user without it from /home to /start, and this
 * page sends a paying one back (a loop). Real: the page, the paying rule, the stamp. Stood in for: the session
 * Supabase client, the cookie jar and `redirect`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";

const log = vi.hoisted(() => [] as string[]);
const db = vi.hoisted(() => ({
  user: null as { id: string; is_anonymous?: boolean } | null,
  sub: null as Record<string, unknown> | null,
  profile: null as Record<string, unknown> | null,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    log.push(`redirect:${to}`);
    throw new Error(`redirect:${to}`);
  },
  useRouter: () => ({}),
}));
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user } }) },
    from: (table: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => {
          log.push(`read:${table}`);
          return { data: table === "user_subscriptions" ? db.sub : table === "creator_profiles" ? db.profile : null, error: null };
        },
        upsert: async (values: Record<string, unknown>) => {
          log.push(`upsert:${table}:${values.user_id}:${values.onboarding_step}`);
          return { error: null };
        },
      };
      return q;
    },
  }),
}));

import { FunnelV3 } from "@/components/funnel-v3/funnel-v3";

import StartPage from "../page";

const PAYING = { virtuna_tier: "starter", status: "active" };
type V3Element = ReactElement<{ member: boolean }>;

beforeEach(() => {
  vi.stubEnv("FUNNEL_V3", "on");
  log.length = 0;
  db.user = null;
  db.sub = null;
  db.profile = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("/start under v3", () => {
  it("signed out: the flow, nothing read", async () => {
    const el = (await StartPage()) as V3Element;
    expect(isValidElement(el) && el.type).toBe(FunnelV3);
    expect(el.props.member).toBe(false);
    expect(log).toEqual([]);
  });

  it("an anonymous session that pays goes to the app (Back from Home never reopens the checkout)", async () => {
    db.user = { id: "anon-1", is_anonymous: true };
    db.sub = PAYING;
    await expect(StartPage()).rejects.toThrow("redirect:/home");
    // The middleware lets anonymous sessions through: no stamp is needed, and none is written here.
    expect(log).toEqual(["read:user_subscriptions", "redirect:/home"]);
  });

  it("an anonymous session on a $1 trial counts as paying", async () => {
    db.user = { id: "anon-1", is_anonymous: true };
    db.sub = { virtuna_tier: "free", trial_started_at: new Date(Date.now() - 3_600_000).toISOString(), trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() };
    await expect(StartPage()).rejects.toThrow("redirect:/home");
  });

  it("an anonymous session that does not pay: the flow", async () => {
    db.user = { id: "anon-1", is_anonymous: true };
    db.sub = { virtuna_tier: "free" };
    const el = (await StartPage()) as V3Element;
    expect(el.type).toBe(FunnelV3);
    expect(el.props.member).toBe(false);
  });

  it("a paying member without the onboarding stamp is stamped, then sent to the app", async () => {
    db.user = { id: "user-1", is_anonymous: false };
    db.sub = PAYING;
    await expect(StartPage()).rejects.toThrow("redirect:/home");
    expect(log).toEqual(["read:user_subscriptions", "read:creator_profiles", "upsert:creator_profiles:user-1:completed", "redirect:/home"]);
  });

  it("a paying member already stamped keeps the stamp", async () => {
    db.user = { id: "user-1", is_anonymous: false };
    db.sub = PAYING;
    db.profile = { onboarding_completed_at: "2026-11-01T00:00:00Z" };
    await expect(StartPage()).rejects.toThrow("redirect:/home");
    expect(log).toEqual(["read:user_subscriptions", "read:creator_profiles", "redirect:/home"]);
  });

  it("a member without a plan: the flow, as a member, nothing stamped", async () => {
    db.user = { id: "user-1", is_anonymous: false };
    const el = (await StartPage()) as V3Element;
    expect(el.type).toBe(FunnelV3);
    expect(el.props.member).toBe(true);
    expect(log).toEqual(["read:user_subscriptions"]);
  });
});
