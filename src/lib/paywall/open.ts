/**
 * openPaywall — the one door to the paywall (funnel spec 3.4, 3.5; master plan "Paywall API").
 *
 * A creator with a plan or a running trial gets the action at once (`pending`); one without gets the wall
 * (`maven:credit-wall`, the same dialog a server 402 opens), and the wall keeps the action.
 * While billing is not enforced, every creator gets the action, as the server lets it through.
 * When the plan cannot be read, the action runs: the server is the authority and answers with its own 402.
 *
 * One at a time; a second call while one is open is ignored (it resolves without running its `pending` or
 * raising the wall), so a double tap cannot run a paid action twice. A throw from `pending` propagates.
 *
 * THE REPLAY. The action a wall keeps is in memory, for that wall only (`raisedWall`: the object the dialog is
 * handed), and it leaves in one of three ways, so it runs once or not at all:
 *  - the wall's checkout is paid (`paywallPaid`): the plan arrives by webhook after the payment, so the plan is
 *    read until it shows (`PLAN_WAIT`), then the wall closes and the action runs. Not in time: it is dropped;
 *  - the wall is closed (`paywallClosed`), before paying or during that wait: dropped;
 *  - `openPaywall` is called again: dropped, the new call has its own.
 */
import { raiseCreditWall, raisedWall } from "@/lib/billing/credit-wall";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import type { Goal, Platform } from "@/lib/onboarding/answers";
import { isPaidPlanId } from "@/lib/pricing";

import { trialRequiredMessage } from "./words";

export type PaywallReason = CreditQuotaExceeded["reason"];

export interface PaywallContext {
  niche?: string;
  platform?: Platform;
  handle?: string;
  goal?: Goal;
  displayName?: string;
}

type Pending = () => void | Promise<void>;

export interface OpenPaywallInput {
  reason: PaywallReason;
  context: PaywallContext;
  pending?: Pending;
}

/** `GET /api/subscription`: a plan or a running trial (`entitled`), and whether billing is enforced. Null when
 *  it cannot be read. `fresh` for the read after a payment: never an answer from before it. */
async function readPlan(fresh = false): Promise<{ entitled: boolean; enforced: boolean } | null> {
  try {
    const res = await (fresh ? fetch("/api/subscription", { cache: "no-store" }) : fetch("/api/subscription"));
    if (!res.ok) return null;
    const body = (await res.json()) as { tier?: unknown; isTrial?: unknown; usage?: { enforced?: unknown } };
    return { entitled: isPaidPlanId(body.tier) || body.isTrial === true, enforced: body.usage?.enforced !== false };
  } catch {
    return null;
  }
}

/** True with a plan or a running trial, or while billing is not enforced (`usage.enforced` false: the
 *  server lets the free build through then too), false without, null when it cannot be read. */
async function hasPlan(): Promise<boolean | null> {
  const plan = await readPlan();
  return plan && (plan.entitled || !plan.enforced);
}

/** After `checkout_paid`, the reads for the plan the webhook writes: the first after `firstMs`, each gap
 *  `grow` times the last up to `maxStepMs`, for `totalMs` in all. */
export const PLAN_WAIT = { firstMs: 700, grow: 1.5, maxStepMs: 4_000, totalMs: 25_000 } as const;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** One fresh read: true when the plan or the trial shows now, false without it or when it cannot be read. */
export async function planShows(): Promise<boolean> {
  return (await readPlan(true))?.entitled === true;
}

/** After a payment, the plan the webhook writes: true once the plan or the trial shows; false when the time is up
 *  (`PLAN_WAIT.totalMs`), or when `wanted` says nobody waits (no read after that). The wall's replay and the funnel's
 *  "Unlocking your trial…" wait on it. */
export async function waitForPlan(wanted: () => boolean): Promise<boolean> {
  const deadline = Date.now() + PLAN_WAIT.totalMs;
  let step: number = PLAN_WAIT.firstMs;
  while (wanted() && Date.now() < deadline) {
    await sleep(Math.min(step, deadline - Date.now()));
    if (wanted() && (await planShows())) return true;
    step = Math.min(step * PLAN_WAIT.grow, PLAN_WAIT.maxStepMs);
  }
  return false;
}

/** True while one `openPaywall` is open (from its plan read until its `pending` settles). */
let open = false;

/** The action a wall keeps, and (once that wall is paid) the wait that ends in it. One at a time. */
interface Kept {
  wall: CreditQuotaExceeded;
  run: Pending;
  paid?: Promise<PaidOutcome>;
}
let kept: Kept | null = null;

/** What became of a paid wall's action: it ran; the plan was not there in time (not run); the wall was closed
 *  or replaced while waiting (not run). */
export type PaidOutcome = "ran" | "activating" | "closed";

/**
 * `wall`'s checkout was paid. Null when that wall keeps no action (a server 402's wall): nothing more to do.
 * Else the wait for the plan, then `close` (the wall leaves the screen first) and the action, once: a second
 * `checkout_paid` gets the same promise. A throw from the action rejects it.
 */
export function paywallPaid(wall: CreditQuotaExceeded, close?: () => void): Promise<PaidOutcome> | null {
  const mine = kept;
  if (!mine || mine.wall !== wall) return null;
  return (mine.paid ??= (async () => {
    const landed = await waitForPlan(() => kept === mine);
    if (kept !== mine) return "closed";
    kept = null;
    if (!landed) return "activating";
    close?.();
    open = true;
    try {
      await mine.run();
    } finally {
      open = false;
    }
    return "ran";
  })());
}

/** `wall` left the screen and its action has not run (closed before paying, or while its plan was awaited):
 *  the action is dropped. */
export function paywallClosed(wall: CreditQuotaExceeded): void {
  if (kept?.wall === wall) kept = null;
}

export async function openPaywall({ reason, pending }: OpenPaywallInput): Promise<void> {
  if (open) return;
  open = true;
  kept = null; // a new call takes the place of whatever an earlier wall kept
  try {
    if ((await hasPlan()) !== false) {
      await pending?.();
      return;
    }
    raiseCreditWall({ message: trialRequiredMessage(), tier: "free", used: 0, limit: 0, inTrial: false, reason, cost: 0 });
  } finally {
    open = false;
  }
  // Only the wall's path gets here (the plan's returned above): the wall just raised keeps the action.
  const wall = raisedWall();
  if (pending && wall) kept = { wall, run: pending };
}
