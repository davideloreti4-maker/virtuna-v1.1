/**
 * first-run-state.ts — what Home's first run draws, from the read and this tab's own knowledge (spec part 2, "Home
 * after paying"). Pure: no React, no request, no clock (`now` is given).
 *
 * `FirstRunLocal` is what only this tab knows: how its first Test ended when no result came (a refused link is not a
 * row the read could find), the video held in this browser, a held video's Test still running, and whether the first
 * Test became a video of theirs because the latest post could not be it (`uploadFirst`, kept past a later failure).
 *
 * The read names the first Test's subject (`test.subject`) only once its result is in: while it runs ("running":
 * started, no result named yet) or after the give-up ("failed"), whether it plays the latest post or a video of theirs
 * is known from the build and this tab (`testsUpload`).
 */
import { firstNameOf } from "@/components/home-next/greeting";
import { CALIBRATION_PLAN, CALIBRATION_PLAN_DESCRIBED } from "@/lib/audience/calibration-stages";
import type { FirstTestInput } from "@/lib/funnel-next/first-test";
import { viewsWord } from "@/lib/posted/posted-words";

import type { FirstRunData, FirstRunRead } from "./first-run-types";
import { FIRST_RUN_WORDS } from "./first-run-words";

const W = FIRST_RUN_WORDS;

export interface FirstRunLocal {
  testFailure: "failed" | "untestable" | "no_latest" | null;
  held: FirstTestInput | null;
  extraRunning: boolean;
  /**
   * The latest post was refused (`untestable`) or not found (`no_latest`), so the first Test is a video of theirs. Set
   * with that failure and never cleared during the first run: a failure of the upload's own Test overwrites
   * `testFailure` with "failed", and the card must stay the upload (its failure line, Try again on the held video).
   */
  uploadFirst: boolean;
}

export const NO_LOCAL: FirstRunLocal = { testFailure: null, held: null, extraRunning: false, uploadFirst: false };

export const isBuilding = (fr: FirstRunData): boolean => fr.build?.status === "queued" || fr.build?.status === "running";
export const isReady = (fr: FirstRunData): boolean => fr.build?.status === "done";
export const firstTestSent = (fr: FirstRunData): boolean => fr.test.status === "running" || fr.test.status === "done";

/**
 * The first Test is a video of theirs, not the latest post: no account, a niche, or a latest post that could not be
 * tested or found (this tab's `uploadFirst`, or the failure itself before it is set). The card, the upload row and the
 * sheet all decide "the card is the upload" here.
 */
export function testsUpload(fr: FirstRunData, local: FirstRunLocal): boolean {
  return (
    fr.noAccount ||
    fr.build?.kind === "described" ||
    local.uploadFirst ||
    local.testFailure === "untestable" ||
    local.testFailure === "no_latest" ||
    fr.test.subject === "upload"
  );
}

/** The ring's wedges by steps done (`audience-next/build-state.ts`'s rule: 0, 3, 7, 10). */
export const WEDGES_BY_STEP = [0, 3, 7, 10] as const;

export function litOf(fr: FirstRunData): number {
  if (!fr.build) return 0;
  if (fr.build.status === "done") return 10;
  return WEDGES_BY_STEP[Math.max(0, Math.min(3, fr.build.step))]!;
}

export interface StatusView {
  text: string;
  tone: "quiet" | "done" | "problem";
  busy: boolean;
}

export function statusOf(fr: FirstRunData): StatusView {
  const b = fr.build;
  if (!b) {
    if (!fr.plan) return { text: W.status.startingTrial, tone: "quiet", busy: true };
    if (fr.noAccount) return { text: W.status.nicheFirst, tone: "quiet", busy: false };
    return { text: W.status.building, tone: "quiet", busy: true };
  }
  if (b.status === "done") return { text: W.status.ready, tone: "done", busy: false };
  if (b.status === "thin") {
    return { text: b.kind === "account" ? W.status.thin(b.handle ?? fr.handle ?? "") : W.status.nicheThin, tone: "problem", busy: false };
  }
  if (b.status === "failed") return { text: W.status.failed, tone: "problem", busy: false };
  if (b.retrying) return { text: W.status.stillBuilding, tone: "quiet", busy: true };
  if (b.kind === "described") return { text: W.status.fromNiche, tone: "quiet", busy: true };
  return { text: b.videosRead > 0 ? W.status.read(b.videosRead) : W.status.building, tone: "quiet", busy: true };
}

export interface GotLine {
  number: string;
  unit: string;
}

/** A post this young still gains views: "so far". */
export const SO_FAR_MS = 3 * 86_400_000;

/** "It got 604 views" (spec: the post's views as the build read them; "so far" under three days; none for 0). */
export function gotLine(views: number | null, postedAt: string | null, now: Date): GotLine | null {
  if (views === null || !Number.isFinite(views) || views <= 0) return null;
  const at = postedAt ? Date.parse(postedAt) : Number.NaN;
  return { number: viewsWord(views), unit: W.card.views(views, Number.isFinite(at) && now.getTime() - at < SO_FAR_MS) };
}

export type CardView =
  | { kind: "niche"; ready: boolean }
  | { kind: "problem"; problem: "thin" | "failed"; described: boolean }
  | { kind: "pending"; head: string; title: string; line: string; cover: string | null; running: boolean; failed: boolean; picks: boolean }
  | { kind: "result"; head: string; title: string; headline: string | null; completion: number | null; got: GotLine | null; resultId: string };

/** "The Test didn't finish": this tab's failure, or the read's give-up on a Test that never named its result. */
const testFailed = (fr: FirstRunData, local: FirstRunLocal): boolean =>
  fr.test.status !== "running" && (local.testFailure === "failed" || fr.test.status === "failed");

export function cardOf(fr: FirstRunData, local: FirstRunLocal, now: Date): CardView {
  const b = fr.build;
  if (b && (b.status === "thin" || b.status === "failed")) return { kind: "problem", problem: b.status, described: b.kind === "described" };
  if (fr.noAccount && !b) return { kind: "niche", ready: fr.plan };

  const head = W.card.title(W.goal[fr.goal]);
  const upload = testsUpload(fr, local);
  const title = upload ? W.card.firstVideo : W.card.latestPost;
  if (fr.test.status === "done" && fr.test.resultId) {
    return {
      kind: "result",
      head,
      title,
      headline: fr.test.headline,
      completion: fr.test.completion,
      got: gotLine(fr.test.views, fr.test.postedAt, now),
      resultId: fr.test.resultId,
    };
  }
  const running = fr.test.status === "running";
  const failed = testFailed(fr, local);
  const line = failed
    ? W.card.failed
    : running
      ? W.card.playing
      : local.testFailure === "untestable"
        ? W.card.untestable
        : local.testFailure === "no_latest"
          ? W.card.noLatest
          : upload && !local.held
            ? W.card.addOne
            : W.card.waits;
  return {
    kind: "pending",
    head,
    title,
    line,
    // Never a placeholder: the latest post's own cover, once the build has read it.
    cover: upload ? null : (b?.coverUrl ?? null),
    running,
    failed,
    picks: upload && !running && !failed && !local.held,
  };
}

export interface UploadRowView {
  line: string;
  busy: boolean;
}

/** The row under the card ("Test a video you haven't posted"); null when the card itself takes the video. */
export function uploadRowOf(fr: FirstRunData, local: FirstRunLocal): UploadRowView | null {
  if (testsUpload(fr, local)) return null;
  if (local.extraRunning) return { line: W.upload.playing, busy: true };
  if (local.held) return { line: isReady(fr) ? W.upload.afterLatest : W.upload.waits, busy: false };
  return { line: isReady(fr) && firstTestSent(fr) ? W.upload.ready : W.upload.afterLatest, busy: false };
}

export interface SheetView {
  title: string;
  /** Nothing builds (no build yet, a thin build, a failed one not retried): the sheet is its title and Done. */
  stopped: boolean;
  ready: boolean;
  lit: number;
  steps: Array<{ name: string; at: "done" | "now" | "next" }>;
  line: string;
  button: { label: string; action: "close" | "result" };
  evidence: { count: number; covers: string[] } | null;
}

/**
 * The build sheet. `local` (this tab's knowledge) says whether the first Test plays the latest post or a video of
 * theirs while it runs: the read names the subject only once the result is in.
 *
 * While it builds, the line promises the ready mail only to a buyer with an address to send it to (`email.address`).
 *
 * When nothing builds (no build yet: before the plan lands or before a niche is given; a thin build; a failed one not
 * retried, which gets no retry and no mail) the sheet makes no promise (`stopped`): the status line is its title, then
 * the close button only; no ring, no steps.
 */
export function sheetOf(fr: FirstRunData, local: FirstRunLocal): SheetView {
  const b = fr.build;
  const described = fr.noAccount || b?.kind === "described";
  const plan = described ? CALIBRATION_PLAN_DESCRIBED : CALIBRATION_PLAN;
  const ready = isReady(fr);
  const step = ready ? plan.length : (b?.step ?? 0);
  const going = isBuilding(fr);
  const stopped = !b || b.status === "thin" || (b.status === "failed" && !b.retrying);
  const result = fr.test.status === "done" && fr.test.resultId !== null;
  const upload = testsUpload(fr, local);
  const line = stopped
    ? statusOf(fr).text
    : !ready
      ? fr.email.address
        ? `${W.sheet.background} ${W.sheet.mailWhenReady}`
        : W.sheet.background
      : result
        ? W.sheet.resultIn
        : testFailed(fr, local)
          ? W.card.failed
          : !upload
            ? W.sheet.playing
            : fr.test.status === "running"
              ? W.card.playing
              : W.sheet.readyNoAccount;
  return {
    title: stopped ? line : ready ? W.sheet.ready : W.sheet.building,
    stopped,
    ready,
    lit: litOf(fr),
    steps: plan.map((name, i) => ({ name, at: i < step ? "done" : i === step && going ? "now" : "next" })),
    line,
    button: stopped
      ? { label: W.sheet.done, action: "close" }
      : !ready
        ? { label: W.sheet.lookAround, action: "close" }
        : result
          ? { label: W.sheet.seeResult, action: "result" }
          : { label: W.sheet.done, action: "close" },
    evidence: !described && b && b.videosRead > 0 ? { count: b.videosRead, covers: b.coverUrl ? [b.coverUrl] : [] } : null,
  };
}

/** How often the read is asked (spec: every 3 s while the build runs, every 10 s while the Test runs; else not). */
export function pollMsOf(read: FirstRunRead | null | undefined): number | false {
  const fr = read?.firstRun;
  if (!fr) return false;
  // Before the plan, the plan wait asks (`usePlanLanded`), and the read follows when it lands.
  if (!fr.plan) return false;
  if (!fr.build) return fr.noAccount ? false : 3000;
  if (isBuilding(fr)) return 3000;
  if (isReady(fr) && (fr.test.status === "ready" || fr.test.status === "running")) return 10_000;
  return false;
}

/** "Good afternoon, Sierra." once the build has read the account; before that, no name. */
export function greetingNameOf(fr: FirstRunData): string | null {
  return firstNameOf(fr.build?.displayName);
}
