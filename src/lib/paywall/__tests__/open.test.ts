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
    expect(walls[0]).toMatchObject({ reason: "trial_required", tier: "free", used: 0, limit: 0, inTrial: false });
    expect((walls[0] as { message: string }).message).toMatch(/^\$1 unlocks the whole platform/);
  });

  it("the plan cannot be read: the action runs and the server, the authority, answers", async () => {
    subscription({}, 500);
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
