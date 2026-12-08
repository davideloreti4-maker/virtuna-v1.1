/**
 * Which stage the handle-first funnel is at (spec 2026-12-07 handle-first, §1 "Resume" and §3). Pure: the
 * server's facts and the answers kept in this browser in, one stage out, so leaving at any point and coming
 * back reopens the same card.
 */
import type { IntentLens } from "@/lib/audience/intent-lens";

import { INSTAGRAM_IN_FUNNEL } from "./platforms";

export type FunnelPlatform = "tiktok" | "instagram";

export interface FunnelAnswers {
  /** Whose answers these are: another user's are cleared (`answersFor`). */
  userId?: string;
  handle?: string;
  /** A pasted profile link's site (the landing's field), or card 1's answer; none for a bare @ until card 1. */
  platform?: FunnelPlatform;
  /** Card 2: their own account (`personal` build) or a creator they look up to (`target`). */
  isOwn?: boolean;
  /** Card 3: the build's goal ("More views" → grow, "More sales" → sell); the build starts only after it. */
  lens?: IntentLens;
  /** The last build read nothing usable (private, unknown, no posts, too few to build from). */
  unreadable?: true;
  /** When this browser started the build (ms since epoch). */
  buildStartedAt?: number;
  /** The audience the build's `done` frame named, read here. */
  audienceId?: string;
  /** Whop returned `status=succeeded` here, or the modal reported the payment (ms). Grants nothing. */
  paidAt?: number;
  /** When this browser started the first Test (ms). */
  testStartedAt?: number;
  /** The first Test's thread, made on its first send: Try again tests in it again (no empty thread per try). */
  testThreadId?: string;
  /** The server answered the first Test with a failure, or the Test was never sent: Try again clears it. A Test that
   *  got no answer is never marked (it may still run and save its result). */
  testFailed?: true;
  /** Own path: analyze could not read the latest post's video (422). The Test is of an upload; the link is never
   *  sent again. */
  latestUntestable?: true;
}

export type WhopStatus = "succeeded" | "failed" | "canceled";

export interface FunnelFacts {
  anonymous: boolean;
  /** A paid plan or a running trial on this user. */
  hasPlan: boolean;
  /** The newest audience of their own (not General, not a preset). */
  audience: { id: string; createdAt: number } | null;
  /** The newest Test result. */
  latestResult: { id: string; createdAt: number } | null;
  /** Whether the next build may run before payment (the free-build gate and the per-IP bucket, unspent). */
  freeBuild: "free" | "pay-first";
  answers: FunnelAnswers;
  /** Whop's `status` on a `funnel=paid` return, read once. */
  returned: WhopStatus | null;
  now: number;
}

export type FunnelStage =
  | "none"
  | "platform"
  | "is-it-you"
  | "lens"
  | "building"
  | "build-failed"
  | "unreadable"
  | "pay-first"
  | "reveal"
  | "unlocking"
  | "upload"
  | "account"
  | "testing"
  | "test-failed"
  | "done";

/**
 * The stage, and what the page opens with it.
 * - `building` and `testing` do not say whether the work runs yet: with `answers.buildStartedAt` (or
 *   `answers.testStartedAt`) undefined the page starts it now and writes that time as it sends the request; with
 *   the time set it is running and the page waits for it (a time older than it can run gives `build-failed` /
 *   `test-failed` instead, and a kept `testFailed` gives `test-failed` at once). After paying, a `buildStartedAt`
 *   before `paidAt` counts as undefined (`startedAfterPaying`).
 * - An anonymous buyer saves the account before anything else (owner ruling 2026-12-08: the save protects the
 *   purchase): `upload` comes only after the save. The own path's latest post is tested under the save.
 * - `resultId` is set on `done`, and on `account` when the result is ready before an anonymous buyer saved the
 *   account: it opens after the save.
 */
export interface FunnelView {
  stage: FunnelStage;
  notice: "payment-failed" | null;
  audienceId: string | null;
  resultId: string | null;
}

/** A build started less than this long ago may still be running (calibrate's maxDuration is 300 s). */
export const RESUME_BUILD_MS = 6 * 60_000;
/** A Test started less than this long ago may still be running (analyze's maxDuration is 300 s). */
export const RESUME_TEST_MS = 6 * 60_000;
/** Browser and database clocks differ: times compared across them get this much slack. */
export const CLOCK_SKEW_MS = 5 * 60_000;
/** Without a plan, a kept `paidAt` counts as paid this long (a slow webhook); after it the price shows again. */
export const PAID_GRACE_MS = 30 * 60_000;

const NONE: FunnelView = { stage: "none", notice: null, audienceId: null, resultId: null };

export function isRunning(since: number | undefined, now: number, ms: number): boolean {
  return since !== undefined && now - since < ms;
}

/** This browser started the build, and not before a payment it recorded: a time before `paidAt` was a
 *  pre-payment attempt, so after paying the build is one to start, not one that runs or failed. */
export function startedAfterPaying(a: Pick<FunnelAnswers, "buildStartedAt" | "paidAt">): boolean {
  return a.buildStartedAt !== undefined && (a.paidAt === undefined || a.buildStartedAt >= a.paidAt);
}

/**
 * The audience this funnel made: the one the build's `done` frame named here, else the newest own audience made
 * after this browser started the build (it finished while the visitor was away). An older audience is not it.
 */
export function funnelAudienceOf(f: Pick<FunnelFacts, "audience" | "answers">): string | null {
  if (f.answers.audienceId) return f.answers.audienceId;
  const started = f.answers.buildStartedAt;
  if (!f.audience || started === undefined) return null;
  return f.audience.createdAt >= started - CLOCK_SKEW_MS ? f.audience.id : null;
}

const noticeOf = (f: FunnelFacts): FunnelView["notice"] =>
  f.returned === "failed" || f.returned === "canceled" ? "payment-failed" : null;

/** `asksPlatform`: Instagram is in the funnel. Without it the platform is never asked (TikTok). */
export function funnelStep(f: FunnelFacts, asksPlatform = INSTAGRAM_IN_FUNNEL): FunnelView {
  const a = f.answers;
  if (a.handle === undefined) return NONE;
  // Without a plan, `paidAt` counts only within the grace, so a lapsed trial or a hand-typed return does not hold
  // the funnel at "unlocking". With a plan it marks "bought in this funnel" at any age (the guard below).
  const paid = f.hasPlan || f.returned === "succeeded" || isRunning(a.paidAt, f.now, PAID_GRACE_MS);
  // A member with a plan who did not pay in this funnel never gets its cards.
  if (!f.anonymous && f.hasPlan && a.paidAt === undefined && f.returned !== "succeeded") return NONE;

  const audienceId = funnelAudienceOf(f);
  const at = (stage: FunnelStage, notice: FunnelView["notice"] = null): FunnelView => ({ stage, notice, audienceId, resultId: null });

  // The first result: a Test made after this funnel's Test (or payment) started; an older Test is not it.
  const since = a.testStartedAt ?? a.paidAt;
  if (audienceId && f.latestResult && since !== undefined && f.latestResult.createdAt >= since - CLOCK_SKEW_MS) {
    // An anonymous buyer saves the account before the result opens: the save protects the purchase.
    const stage = f.anonymous && f.hasPlan ? "account" : "done";
    return { stage, notice: null, audienceId, resultId: f.latestResult.id };
  }

  // A buyer whose plan is on this anonymous user saves the account before any card that asks something of them
  // (owner ruling 2026-12-08, spec ruling 12): cards 2 and 3 typed again on the landing, an unreadable paid build.
  // Each shows after the save.
  const saveFirst = f.anonymous && f.hasPlan;

  // Cards 2 and 3 come before any build: card 3's answer is the build's goal (owner ruling 2026-12-07). Card 1 before
  // them when the landing could not tell the platform (a bare @; owner 2026-12-08: asked after the @). Only there:
  // answers past card 2 with no platform (kept before Instagram was asked) go on as TikTok, never back to it.
  if (a.isOwn === undefined && a.platform === undefined && asksPlatform) return at(saveFirst ? "account" : "platform");
  if (a.isOwn === undefined) return at(saveFirst ? "account" : "is-it-you");
  if (a.lens === undefined) return at(saveFirst ? "account" : "lens");

  if (!audienceId) {
    if (a.unreadable) return at(saveFirst ? "account" : "unreadable");
    if (paid) {
      if (!f.hasPlan) return at("unlocking");
      // Pay-first: the build runs after payment, under "Save your account" while the buyer is anonymous.
      if (f.anonymous) return at("account");
      // A build started before the payment was a pre-payment attempt (refused, or another try): start it now.
      if (startedAfterPaying(a) && !isRunning(a.buildStartedAt, f.now, RESUME_BUILD_MS)) return at("build-failed");
      return at("building");
    }
    if (isRunning(a.buildStartedAt, f.now, RESUME_BUILD_MS)) return at("building");
    if (f.freeBuild === "pay-first") return at("pay-first", noticeOf(f));
    return at("build-failed");
  }

  if (!paid) return at("reveal", noticeOf(f));
  if (!f.hasPlan) return at("unlocking");
  if (f.anonymous) return at("account");
  if (a.isOwn === false && a.testStartedAt === undefined) return at("upload");
  if (a.testFailed || (a.testStartedAt !== undefined && !isRunning(a.testStartedAt, f.now, RESUME_TEST_MS))) return at("test-failed");
  return at("testing");
}
