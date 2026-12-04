/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CREDIT_WALL_EVENT } from "@/lib/billing/credit-wall";

import { paywallContextOf } from "../context";
import { openPaywall } from "../open";

let walls: unknown[];
const hear = (e: Event) => walls.push((e as CustomEvent).detail);
const subscription = (body: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));

beforeEach(() => {
  walls = [];
  window.addEventListener(CREDIT_WALL_EVENT, hear);
});
afterEach(() => {
  window.removeEventListener(CREDIT_WALL_EVENT, hear);
  vi.unstubAllGlobals();
});

describe("openPaywall (part 2's stub)", () => {
  it("a plan: the action runs, no wall", async () => {
    subscription({ tier: "starter", isTrial: false });
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledOnce();
    expect(walls).toEqual([]);
  });

  it("a running trial: the action runs", async () => {
    subscription({ tier: "free", isTrial: true });
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledOnce();
  });

  it("no trial, no plan: the existing wall, with the trial's sentence; the action does not run", async () => {
    subscription({ tier: "free", isTrial: false });
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: { niche: "budget meals" }, pending });
    expect(pending).not.toHaveBeenCalled();
    expect(walls).toHaveLength(1);
    // isDemo false: a signed-in creator's wall (the no-plan or just-activated wall), not the /go demo's.
    expect(walls[0]).toMatchObject({ reason: "trial_required", tier: "free", used: 0, limit: 0, inTrial: false, isDemo: false });
    expect((walls[0] as { message: string }).message).toMatch(/^\$1 unlocks the whole platform/);
  });

  it("billing enforcement is off (usage.enforced false): a free creator's action runs, no wall", async () => {
    subscription({ tier: "free", isTrial: false, usage: { used: 0, limit: 0, enforced: false } });
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledOnce();
    expect(walls).toEqual([]);
  });

  it("the plan cannot be read: the action runs and the server, the authority, answers", async () => {
    subscription({}, 500);
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledOnce();
  });

  it("offline (the fetch throws): the action runs and the server decides", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledOnce();
  });

  it("a double tap with a plan: the action runs once; after it settles a new call runs again", async () => {
    subscription({ tier: "starter", isTrial: false });
    const pending = vi.fn();
    await Promise.all([
      openPaywall({ reason: "trial_required", context: {}, pending }),
      openPaywall({ reason: "trial_required", context: {}, pending }),
    ]);
    expect(pending).toHaveBeenCalledOnce();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledTimes(2);
  });

  it("a double tap without a plan: the wall is raised once; after it settles a new call raises it again", async () => {
    subscription({ tier: "free", isTrial: false });
    await Promise.all([
      openPaywall({ reason: "trial_required", context: {} }),
      openPaywall({ reason: "trial_required", context: {} }),
    ]);
    expect(walls).toHaveLength(1);
    await openPaywall({ reason: "trial_required", context: {} });
    expect(walls).toHaveLength(2);
  });

  it("a throw from the action propagates and frees the next call", async () => {
    subscription({ tier: "starter", isTrial: false });
    await expect(
      openPaywall({ reason: "trial_required", context: {}, pending: () => { throw new Error("boom"); } }),
    ).rejects.toThrow("boom");
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledOnce();
  });
});

describe("paywallContextOf", () => {
  it("the creator's terms from the guide's read", () => {
    expect(
      paywallContextOf({ step: 4, dismissed: false, niche: "budget meals", nicheSource: "typed", tiktokHandle: "nia", platforms: ["instagram", "tiktok"], goal: "growth", displayName: "Nia", hasAudience: true, searchWords: "budget meals" }),
    ).toEqual({ niche: "budget meals", platform: "instagram", handle: "nia", goal: "growth", displayName: "Nia" });
    expect(paywallContextOf(null)).toEqual({});
  });
});
