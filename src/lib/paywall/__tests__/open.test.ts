/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CREDIT_WALL_EVENT, raiseCreditWall, raisedWall } from "@/lib/billing/credit-wall";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";

import { paywallContextOf } from "../context";
import { openPaywall, paywallClosed, paywallPaid, PLAN_WAIT, planShows, waitForPlan } from "../open";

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

describe("openPaywall", () => {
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
    expect(walls[0]).toMatchObject({ reason: "trial_required", tier: "free", inTrial: false });
    expect((walls[0] as { message: string }).message).toMatch(/^\$1 unlocks the whole platform/);
  });

  it("billing enforcement is off (usage.enforced false): a free creator's action runs, no wall", async () => {
    subscription({ tier: "free", isTrial: false, usage: { percentUsed: 100, resetsAt: null, enforced: false, inTrial: false } });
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

/**
 * THE REPLAY — the wall keeps the action its creator asked for, and it runs once the wall's checkout is paid
 * and the plan shows. `fetch` (the plan read) and the clock are the only stand-ins: the payment itself is the
 * dialog's `checkout_paid`, which reaches this module as `paywallPaid(wall)`.
 */
describe("the wall keeps the action until it is paid for or closed", () => {
  const FREE = { tier: "free", isTrial: false };
  const TRIAL_ON = { tier: "free", isTrial: true };
  const DOWN = "down";

  /** `/api/subscription` answers in order, the last one for every read after it. */
  function plans(...answers: unknown[]) {
    const reads = vi.fn(async (..._call: unknown[]) => {
      const next = answers.length > 1 ? answers.shift() : answers[0];
      return next === DOWN ? new Response("{}", { status: 500 }) : new Response(JSON.stringify(next));
    });
    vi.stubGlobal("fetch", reads);
    return reads;
  }

  /** A creator without a plan asks for `pending`: the wall goes up, and this is the wall the dialog is handed. */
  async function walled(pending?: () => void | Promise<void>): Promise<CreditQuotaExceeded> {
    const before = walls.length;
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(walls).toHaveLength(before + 1);
    return walls.at(-1) as CreditQuotaExceeded;
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("the wall the dialog is handed is the very object raised (the action is kept for it by identity)", async () => {
    plans(FREE);
    const wall = await walled(vi.fn());
    expect(raisedWall()).toBe(wall);
  });

  it("paid, and the plan shows on a later read: the wall closes, then the action runs, once", async () => {
    const reads = plans(FREE, FREE, TRIAL_ON);
    const order: string[] = [];
    const pending = vi.fn(() => void order.push("action"));
    const wall = await walled(pending);
    expect(pending).not.toHaveBeenCalled();

    const paid = paywallPaid(wall, () => void order.push("wall closed"));
    expect(paid).not.toBeNull();
    // Nothing is read before the first wait is over: the webhook has not had its moment.
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs - 1);
    expect(reads).toHaveBeenCalledTimes(1);
    // The first read after the payment: still no plan. The action waits.
    await vi.advanceTimersByTimeAsync(1);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(reads.mock.calls[1]).toEqual(["/api/subscription", { cache: "no-store" }]);
    expect(pending).not.toHaveBeenCalled();
    // The next read, a longer wait later (the gap grows): the trial is there.
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs * PLAN_WAIT.grow - 1);
    expect(reads).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(paid).resolves.toBe("ran");
    expect(order).toEqual(["wall closed", "action"]);
    // Nothing is read once it has run, and a late second `checkout_paid` finds nothing to run.
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    expect(reads).toHaveBeenCalledTimes(3);
    expect(paywallPaid(wall)).toBeNull();
    expect(pending).toHaveBeenCalledOnce();
  });

  it("a paid plan counts as well as a trial", async () => {
    plans(FREE, { tier: "pro", isTrial: false });
    const pending = vi.fn();
    const paid = paywallPaid(await walled(pending));
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs);
    await expect(paid).resolves.toBe("ran");
    expect(pending).toHaveBeenCalledOnce();
  });

  it("a double `checkout_paid`: one wait, one run", async () => {
    const reads = plans(FREE, TRIAL_ON);
    const pending = vi.fn();
    const wall = await walled(pending);
    const first = paywallPaid(wall);
    const second = paywallPaid(wall);
    expect(second).toBe(first);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs);
    await expect(first).resolves.toBe("ran");
    expect(pending).toHaveBeenCalledOnce();
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it("closed without paying: the action is dropped, and a payment after it runs nothing", async () => {
    const reads = plans(FREE, TRIAL_ON);
    const pending = vi.fn();
    const wall = await walled(pending);
    paywallClosed(wall);
    expect(paywallPaid(wall)).toBeNull();
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    expect(pending).not.toHaveBeenCalled();
    expect(reads).toHaveBeenCalledTimes(1);
  });

  it("closed while the plan is awaited: dropped, though the plan shows a moment later", async () => {
    plans(FREE, FREE, TRIAL_ON);
    const pending = vi.fn();
    const close = vi.fn();
    const wall = await walled(pending);
    const paid = paywallPaid(wall, close);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs);
    paywallClosed(wall);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    await expect(paid).resolves.toBe("closed");
    expect(pending).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("the plan does not show in time: 'activating', the action is not run, then or later", async () => {
    const reads = plans(FREE);
    const pending = vi.fn();
    const close = vi.fn();
    const wall = await walled(pending);
    const paid = paywallPaid(wall, close);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs - 1);
    // Still waiting just before the limit, and it has backed off: far fewer reads than one every `firstMs`.
    const during = reads.mock.calls.length - 1;
    expect(during).toBeGreaterThanOrEqual(5);
    expect(during).toBeLessThan(PLAN_WAIT.totalMs / PLAN_WAIT.firstMs / 2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(paid).resolves.toBe("activating");
    expect(pending).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    // The plan landing after the limit runs nothing: the creator asks again, and `openPaywall` reads it then.
    plans(TRIAL_ON);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    expect(paywallPaid(wall)).toBeNull();
    expect(pending).not.toHaveBeenCalled();
  });

  it("a plan that cannot be read after the payment is not a plan: it keeps reading, and gives up in time", async () => {
    plans(FREE, DOWN);
    const pending = vi.fn();
    const paid = paywallPaid(await walled(pending));
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    await expect(paid).resolves.toBe("activating");
    expect(pending).not.toHaveBeenCalled();
  });

  it("a wall raised by a server 402 keeps nothing, and does not take the action of the wall before it", async () => {
    plans(FREE, TRIAL_ON);
    const pending = vi.fn();
    const mine = await walled(pending);
    const server: CreditQuotaExceeded = { message: "Start a plan.", tier: "free", inTrial: false, reason: "allowance", percentUsed: 100, resetsAt: null };
    raiseCreditWall(server);
    expect(paywallPaid(server)).toBeNull();
    paywallClosed(server);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    expect(pending).not.toHaveBeenCalled();
    // The first wall still has its own.
    const paid = paywallPaid(mine);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs);
    await expect(paid).resolves.toBe("ran");
    expect(pending).toHaveBeenCalledOnce();
  });

  it("a wall raised without an action keeps none", async () => {
    plans(FREE);
    expect(paywallPaid(await walled())).toBeNull();
  });

  it("asked again with the wall still up: the earlier action is dropped, the new wall keeps the new one", async () => {
    plans(FREE, FREE, TRIAL_ON);
    const earlier = vi.fn();
    const later = vi.fn();
    const first = await walled(earlier);
    const second = await walled(later);
    expect(paywallPaid(first)).toBeNull();
    const paid = paywallPaid(second);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs);
    await expect(paid).resolves.toBe("ran");
    expect(earlier).not.toHaveBeenCalled();
    expect(later).toHaveBeenCalledOnce();
  });

  it("a second press while the plan is awaited, the plan now there: that press runs its action, the kept one is dropped", async () => {
    plans(FREE, TRIAL_ON);
    const kept = vi.fn();
    const pressed = vi.fn();
    const paid = paywallPaid(await walled(kept));
    await openPaywall({ reason: "trial_required", context: {}, pending: pressed });
    expect(pressed).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    await expect(paid).resolves.toBe("closed");
    expect(kept).not.toHaveBeenCalled();
    expect(walls).toHaveLength(1);
  });

  it("while the replayed action runs, a press is ignored (one at a time), and the next one after it runs", async () => {
    plans(FREE, TRIAL_ON);
    let finish = () => {};
    const kept = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const pressed = vi.fn();
    const paid = paywallPaid(await walled(kept));
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs);
    expect(kept).toHaveBeenCalledOnce();
    await openPaywall({ reason: "trial_required", context: {}, pending: pressed });
    expect(pressed).not.toHaveBeenCalled();
    finish();
    await expect(paid).resolves.toBe("ran");
    await openPaywall({ reason: "trial_required", context: {}, pending: pressed });
    expect(pressed).toHaveBeenCalledOnce();
  });

  it("a throw from the replayed action is not swallowed, and frees the next call", async () => {
    plans(FREE, TRIAL_ON);
    const close = vi.fn();
    const paid = paywallPaid(await walled(() => { throw new Error("boom"); }), close);
    const thrown = expect(paid).rejects.toThrow("boom");
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs);
    await thrown;
    // The wall had closed before the action ran, as it does when the action succeeds.
    expect(close).toHaveBeenCalledOnce();
    const pending = vi.fn();
    await openPaywall({ reason: "trial_required", context: {}, pending });
    expect(pending).toHaveBeenCalledOnce();
  });
});

describe("waitForPlan (the funnel's 'Unlocking your trial…' waits on it too)", () => {
  /** `/api/subscription` answers in order, the last one for every read after it. */
  function plans(...answers: unknown[]) {
    const reads = vi.fn(async (..._call: unknown[]) => new Response(JSON.stringify(answers.length > 1 ? answers.shift() : answers[0])));
    vi.stubGlobal("fetch", reads);
    return reads;
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("true once the trial shows, read fresh, the first read after the webhook's moment", async () => {
    const reads = plans({ tier: "free", isTrial: false }, { tier: "free", isTrial: true });
    const landed = waitForPlan(() => true);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.firstMs - 1);
    expect(reads).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    await expect(landed).resolves.toBe(true);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(reads.mock.calls[0]).toEqual(["/api/subscription", { cache: "no-store" }]);
  });

  it("false when the time is up", async () => {
    plans({ tier: "free", isTrial: false });
    const landed = waitForPlan(() => true);
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    await expect(landed).resolves.toBe(false);
  });

  it("false, and no read after it, once nobody waits", async () => {
    const reads = plans({ tier: "free", isTrial: true });
    let waiting = true;
    const landed = waitForPlan(() => waiting);
    waiting = false;
    await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    await expect(landed).resolves.toBe(false);
    expect(reads).not.toHaveBeenCalled();
  });
});

describe("planShows (one fresh read: the unlocking card's quiet check)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["a running trial", { tier: "free", isTrial: true }, 200, true],
    ["a paid plan", { tier: "pro", isTrial: false }, 200, true],
    ["neither", { tier: "free", isTrial: false }, 200, false],
    ["billing not enforced is no plan", { tier: "free", isTrial: false, usage: { enforced: false } }, 200, false],
    ["a read that fails", {}, 500, false],
  ])("%s: %s", async (_case, body, status, shows) => {
    const reads = vi.fn(async (..._call: unknown[]) => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", reads);
    await expect(planShows()).resolves.toBe(shows);
    expect(reads).toHaveBeenCalledExactlyOnceWith("/api/subscription", { cache: "no-store" });
  });
});
