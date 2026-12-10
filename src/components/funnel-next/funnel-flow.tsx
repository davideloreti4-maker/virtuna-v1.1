"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { BuildingView } from "@/components/audience-next/building-view";
import type { AudienceLock, PageLock } from "@/components/audience-next/locked-card";
import { Button } from "@/components/ui/button";
import type { IntentLens } from "@/lib/audience/intent-lens";
import { initialOf } from "@/lib/audience-next/audience-model";
import { startBuild, type BuildState } from "@/lib/audience-next/build-state";
import { lockedAction } from "@/lib/funnel-next/actions";
import { answersFor, clearAnswers, forNewHandle, readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import {
  funnelBuildRequest,
  runFunnelBuild,
  type FunnelBuildListener,
  type FunnelBuildOutcome,
  type FunnelEvidence,
} from "@/lib/funnel-next/build";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { FirstTestError, latestPostUrl, runFirstTest, type FirstTestInput } from "@/lib/funnel-next/first-test";
import { goTo } from "@/lib/funnel-next/navigate";
import { PLAN_MOVE_READY } from "@/lib/funnel-next/restore";
import {
  isRunning,
  PAID_GRACE_MS,
  RESUME_BUILD_MS,
  RESUME_TEST_MS,
  startedAfterPaying,
  type FunnelAnswers,
  type FunnelPlatform,
  type FunnelStage,
} from "@/lib/funnel-next/step";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { resultHref } from "@/lib/result/href";

import { AccountCard } from "./cards/account-card";
import { BuildFailedCard } from "./cards/build-failed-card";
import { BuildingCard } from "./cards/building-card";
import { IsItYouCard } from "./cards/is-it-you-card";
import { LensCard } from "./cards/lens-card";
import { PayFirstCard } from "./cards/pay-first-card";
import { PlatformCard } from "./cards/platform-card";
import { TestingCard } from "./cards/testing-card";
import { UnlockingCard } from "./cards/unlocking-card";
import { UnreadableCard } from "./cards/unreadable-card";
import { UploadCard } from "./cards/upload-card";
import { FunnelCheckout } from "./funnel-checkout";
import { FunnelOverlay } from "./funnel-overlay";
import { FACTS_RETRY_MS, useFunnel } from "./use-funnel";

/** Where the flow is mounted: the build page (`/audience/new?funnel=1`), or an audience page that draws itself,
 *  locked on the reveal (`render`'s lock) and as it is otherwise. `isOwn`: the server's read of that audience (a
 *  personal read, not a creator's), the path when no answers are kept. */
export type FunnelPlace =
  | { kind: "build" }
  | { kind: "audience"; audienceId: string; isOwn: boolean; render(lock: PageLock | null): ReactNode };

/** Read the facts again this often while a build runs on the server and this page is not reading its stream. */
const POLL_MS = 5_000;

/** What a build is of: the handle, its platform, whose it is (card 2) and its goal (card 3). */
interface Build {
  handle: string;
  platform: FunnelPlatform;
  isOwn: boolean;
  goal: IntentLens;
}

/**
 * The handle-first funnel on a page (spec 2026-12-07, §1 screens 2–4 and §3): the stage's card over the blurred,
 * inert app, the build run from here (its stream read for card 4), and the page that fits the stage (an audience
 * made opens its page).
 *
 * The reveal has no card: the audience page locks itself, its one action opening Whop's checkout back to it. Paid
 * before the plan is on the user (Whop's webhook): "Unlocking your trial…", which waits for the plan and then reads
 * the facts again. A build after paying first starts only once the plan is there.
 *
 * A funnel visitor (anonymous, no plan: only the funnel makes anonymous sessions) sees an audience page locked from
 * the first frame, the server's: blurred with no card until the kept answers are read in the browser. With none kept
 * for this user, the page is still this funnel's reveal, in the words of the path the server's read says (or, paid
 * here, "Unlocking your trial…"), so it is never left blurred with nothing to press.
 *
 * An anonymous user with a plan bought it in this funnel (only the funnel makes anonymous sessions): "Save your
 * account" comes before anything else, on either page, kept answers or none (spec §1 screen 7). A pay-first buyer's
 * build runs under it: read here, or polled for when this page is not reading it; how it ended without an audience is
 * said under the save, which stays open (the buyer's session is never replaced, `renewSession` refuses). The save done,
 * the facts are read again until they show the account (the card says so when they never do).
 *
 * A build ends one of five ways. Made: the audience id is kept the moment the `done` frame is read. Unreadable:
 * the creator card. Ours: the route's sentence with Try again, or the build-failed card when it has none (a
 * refusal, or a session refused twice: a 401 makes the anonymous session again once and sends the build again).
 * Pay-first (any 402): the pay-first card, whatever the facts say next. Lost: no word from the server, which may
 * still be building, so the stage stays `building` and the facts are read again until the audience shows or the
 * build is too old. Every end but made and lost clears the build's time.
 *
 * Then the first Test (spec §1 screen 7), in a thread pinned to the funnel's audience. The save comes first (owner
 * ruling 2026-12-08): the own path's latest post is tested under it; a Test that needs an upload (the creator path,
 * or a latest post that is missing or cannot be tested) shows its upload card only once the account is saved. A Test
 * the server failed is said after the save, with Try again; one that got no answer may still run, so its result is
 * waited for until it is past its time. The first result opens once the account is saved, and the kept answers go.
 */
export function FunnelFlow({ facts: first, place }: { facts: ServerFacts; place: FunnelPlace }) {
  const router = useRouter();
  const { facts, answers, view, now, returned, answer, markPaid, refresh, markPayFirst, renewSession, dismissNotice } = useFunnel(first);
  const [build, setBuild] = useState<BuildState | null>(null);
  const [evidence, setEvidence] = useState<FunnelEvidence | null>(null);
  // How this page's last build ended without an audience: the route's sentence, or null (the build-failed card).
  const [failed, setFailed] = useState<{ sentence: string | null } | null>(null);
  const [reading, setReading] = useState(false);
  const [checkout, setCheckout] = useState(false);
  // The account card's sentence after a plan move that moved nothing (the plan move, off until the buyer email).
  const [said, setSaid] = useState<string | null>(null);
  const running = useRef(false);
  // The first Test: the own path's latest post is missing (an upload instead, after the save). `testRunning` mirrors
  // `testing` for the poll (a ref is not read again on a render).
  const [missingLatest, setMissingLatest] = useState(false);
  const [testRunning, setTestRunning] = useState(false);
  const testing = useRef(false);
  // The account card's wrapper: Try again under the save goes with the failure, so the focus goes back to the card.
  const accountCard = useRef<HTMLDivElement>(null);
  // This page is still up: the save's reads again stop once it is gone.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Runs a build. `withAnswers`: the answers that start it, written in the same patch as its time (a render
   *  between them would read as a build that failed). */
  const start = useCallback(
    async (b: Build, withAnswers: FunnelAnswers = {}) => {
      if (running.current) return;
      running.current = true;
      setReading(true);
      setFailed(null);
      setEvidence(null);
      let outcome: FunnelBuildOutcome = { kind: "ours", sentence: null };
      try {
        answer({ ...withAnswers, buildStartedAt: Date.now(), unreadable: undefined, audienceId: undefined });
        const request = funnelBuildRequest(b.handle, b.platform, b.isOwn, b.goal);
        const listener: FunnelBuildListener = { state: setBuild, evidence: setEvidence, made: (audienceId) => answer({ audienceId }) };
        outcome = await runFunnelBuild(request, listener);
        if (outcome.kind === "ours" && outcome.status === 401 && (await renewSession())) {
          answer({ buildStartedAt: Date.now() });
          outcome = await runFunnelBuild(request, listener);
        }
      } catch (e) {
        // Nothing above should throw (the run and the session's renewal answer their failures); if something does,
        // the build failed here, and the card says so with a Try again that works.
        console.error("[funnel] the build did not run", e);
        outcome = { kind: "ours", sentence: null };
      } finally {
        running.current = false;
        setReading(false);
      }
      if (outcome.kind === "unreadable") answer({ unreadable: true, buildStartedAt: undefined });
      else if (outcome.kind === "ours") {
        answer({ buildStartedAt: undefined });
        setFailed({ sentence: outcome.sentence });
      } else if (outcome.kind === "pay-first") {
        answer({ buildStartedAt: undefined });
        markPayFirst();
      }
      await refresh();
    },
    [answer, markPayFirst, refresh, renewSession],
  );

  /** The save is done: the facts are read again until they show the account; a read that still says anonymous is
   *  asked again after the same waits as a 503. False when they never do (the card then says so, with a reload), and
   *  once the page is gone (no read after it). */
  const saveShows = useCallback(async (): Promise<boolean> => {
    for (let attempt = 0; ; attempt += 1) {
      if (!(await refresh()).anonymous) return true;
      if (attempt >= FACTS_RETRY_MS.length) return false;
      await new Promise((resolve) => setTimeout(resolve, FACTS_RETRY_MS[attempt]));
      if (!mounted.current) return false;
    }
  }, [refresh]);

  const stage = view?.stage ?? null;
  const audienceId = view?.audienceId ?? null;
  const placeAudience = place.kind === "audience" ? place.audienceId : null;
  // Bought in this funnel and not saved yet: the account card, whatever the kept answers say.
  const saving = facts.anonymous && facts.hasPlan;
  // A pay-first buyer's build, started after paying with no audience yet: running (may still be on the server) or
  // lost past its time (the build-failed state, under the account card).
  const paidBuild = stage === "account" && !audienceId && answers !== null && startedAfterPaying(answers);
  const paidBuildRuns = paidBuild && isRunning(answers.buildStartedAt, now, RESUME_BUILD_MS);
  const resultId = view?.resultId ?? null;
  const platform: FunnelPlatform = answers?.platform ?? "tiktok";
  const testThreadId = answers?.testThreadId;

  /**
   * Runs the first Test on the funnel's audience: their latest post (`"latest"`; none, an upload instead), or an
   * uploaded video, in the kept thread if there is one. Its time is kept as it is sent; the result is found by the
   * facts. How it ended without one: a failure the server answered (or a Test never sent) is kept (`testFailed`);
   * a latest post analyze cannot read is kept too (`latestUntestable`: an upload instead, the link never sent again);
   * no answer is kept as nothing (the run may go on: the poll waits for its result until it is past its time).
   */
  const runTest = useCallback(
    async (input: FirstTestInput | "latest") => {
      if (testing.current || !audienceId) return;
      testing.current = true;
      setTestRunning(true);
      let chosen: FirstTestInput | null = null;
      try {
        if (input === "latest") {
          const url = await latestPostUrl(platform);
          if (!url) {
            setMissingLatest(true);
            return;
          }
          chosen = { kind: "link", url };
        } else chosen = input;
        answer({ testStartedAt: Date.now(), testFailed: undefined });
        await runFirstTest(audienceId, chosen, undefined, { id: testThreadId, made: (id) => answer({ testThreadId: id }) });
        await refresh();
      } catch (e) {
        const failure = e instanceof FirstTestError ? e.failure : "failed";
        if (failure === "unknown") {
          console.warn("[funnel] first Test: no answer; its result is waited for", e);
        } else {
          console.error("[funnel] first Test failed", e);
          if (failure === "untestable" && chosen?.kind === "link") answer({ testStartedAt: undefined, latestUntestable: true });
          else answer({ testFailed: true });
          // A result saved before the failure still opens.
          await refresh();
        }
      } finally {
        testing.current = false;
        setTestRunning(false);
      }
    },
    [audienceId, platform, testThreadId, answer, refresh],
  );

  /** Try again after a Test that did not finish: its time and its failure go, so the own path reads its latest post
   *  again (the effect below), and an upload (the creator path, or a latest post missing or untestable) goes back to
   *  the upload card (the analyze route may have removed the uploaded file). The kept thread stays. */
  const retryTest = useCallback(() => answer({ testStartedAt: undefined, testFailed: undefined }), [answer]);

  /**
   * A build that keeps failing on this handle (a typo, no such account): another handle, typed on the landing (its
   * field shows, nothing resumes: no handle is kept). Everything tied to this handle goes; the user and the payment
   * stay, so a paid buyer is still a buyer and still saves first. A member (signed in with the plan) would find
   * "Open Attila" on the landing, not the field: the app's own build page instead.
   */
  const otherHandle = useCallback(() => {
    const store = browserStorage("local");
    if (store) {
      const kept = forNewHandle(answersFor(readAnswers(store), facts.userId));
      clearAnswers(store);
      writeAnswers(store, { ...kept, userId: facts.userId });
    }
    goTo(!facts.anonymous && facts.hasPlan ? "/audience/new" : "/");
  }, [facts.userId, facts.anonymous, facts.hasPlan]);

  /** Own path, a link Test that did not finish: the buyer chooses an upload instead. Kept as `latestUntestable` (the
   *  upload path from then on, a reload included: the link is never sent again). */
  const uploadInstead = useCallback(
    () => answer({ testStartedAt: undefined, testFailed: undefined, latestUntestable: true }),
    [answer],
  );

  // The right page for the stage: an audience made → its page; none → the build page; out of the funnel → the
  // build page becomes today's /audience/new (an audience page just draws itself: a replace to the same page would
  // mount this flow again and loop).
  useEffect(() => {
    if (!stage) return;
    if (stage === "none") {
      // An anonymous buyer with no kept answers saves the account here first.
      if (placeAudience === null && !saving) router.replace("/audience/new");
      return;
    }
    if (placeAudience === null) {
      if (audienceId) router.replace(`/audience/${encodeURIComponent(audienceId)}?funnel=1`);
    } else if (audienceId !== placeAudience) {
      router.replace(audienceId ? `/audience/${encodeURIComponent(audienceId)}?funnel=1` : FUNNEL_ENTRY);
    }
  }, [stage, audienceId, placeAudience, saving, router]);

  // A build running on the server that this page is not reading (a return mid-build, a lost stream): poll for its
  // audience. Under the account card too, while a pay-first buyer's build has time left.
  const unread = stage === "building" || paidBuildRuns;
  useEffect(() => {
    if (!unread || reading || failed) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [unread, reading, failed, refresh]);

  // Paid with no audience yet (pay-first): the build runs now, under the account card while anonymous, once the
  // plan has landed (before it the route refuses the build again). A time kept from before the payment does not
  // count. A build started after paying is never started again by itself: it runs (the poll waits for it), or it was
  // lost past its time (`build-failed`, or the same state under the account card), and Try again starts it. Started
  // from a timer, not the effect's body: a change before it fires (or StrictMode's second mount) cancels it, and the
  // run's own state lands outside the effect.
  useEffect(() => {
    if (!answers || reading || failed || audienceId || answers.unreadable) return;
    if (stage !== "building" && stage !== "account") return;
    if (!facts.hasPlan) return;
    if (startedAfterPaying(answers)) return;
    const { handle, platform, isOwn, lens } = answers;
    if (!handle || isOwn === undefined || !lens) return;
    const t = setTimeout(() => void start({ handle, platform: platform ?? "tiktok", isOwn, goal: lens }), 0);
    return () => clearTimeout(t);
  }, [stage, answers, reading, failed, audienceId, facts.hasPlan, start]);

  // Own path: the Test of their latest post starts once the plan is on the user, under the account card while it is
  // saved (spec §1 screen 7). Once per Test (its time kept); never with a result in (an `account` stage carrying a
  // `resultId`); never again by itself after a failure (Try again starts it); never for a latest post that is missing
  // or cannot be tested (an upload instead); on the audience page only (the build page moves there at once, and the
  // Test would start again there). From a timer, as the build is.
  const ownTest =
    (stage === "account" || stage === "testing") &&
    answers?.isOwn === true &&
    answers.testStartedAt === undefined &&
    !answers.testFailed &&
    !answers.latestUntestable &&
    !missingLatest &&
    resultId === null &&
    audienceId !== null &&
    audienceId === placeAudience;
  useEffect(() => {
    if (!ownTest) return;
    const t = setTimeout(() => void runTest("latest"), 0);
    return () => clearTimeout(t);
  }, [ownTest, runTest]);

  // A Test running on the server that this page is not waiting for (a reload mid-Test, a request that got no answer,
  // a read that kept the old facts): its result is polled for while it may still run.
  const unreadTest =
    (stage === "testing" || stage === "account") && resultId === null && !answers?.testFailed && isRunning(answers?.testStartedAt, now, RESUME_TEST_MS);
  useEffect(() => {
    if (!unreadTest || testRunning) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [unreadTest, testRunning, refresh]);

  // The first result (the account saved): the funnel is over. Its answers go, and the result opens in this page's
  // place (Back from it leaves the funnel, never a stale card of it).
  const doneWith = stage === "done" ? resultId : null;
  useEffect(() => {
    if (!doneWith) return;
    const store = browserStorage("local");
    if (store) clearAnswers(store);
    router.replace(resultHref(doneWith));
  }, [doneWith, router]);

  const visitor = place.kind === "audience" && facts.anonymous && !facts.hasPlan;
  // The audience page keeps one wrapper in every branch, so it never mounts again as the funnel's stage comes in.
  // Before the kept answers are read (the server's render and the first frame), a funnel visitor's page is locked.
  if (!answers || !view || stage === null) return place.kind === "audience" ? <div className="contents">{place.render(visitor ? "pending" : null)}</div> : null;
  if (stage === "none" && !visitor && !saving) return place.kind === "audience" ? <div className="contents">{place.render(null)}</div> : null;
  // No kept answers: an anonymous buyer saves the account; a funnel visitor on an audience page gets this page's
  // reveal, or, paid here, its unlocking.
  const shownStage: FunnelStage =
    stage === "none" ? (saving ? "account" : isRunning(answers.paidAt, now, PAID_GRACE_MS) ? "unlocking" : "reveal") : stage;

  const handle = answers.handle ?? "";
  const isOwn = answers.isOwn ?? (place.kind === "audience" ? place.isOwn : true);
  const goal: IntentLens = answers.lens ?? "grow";
  const again = () => void start({ handle, platform, isOwn, goal });
  const testUpload = (storagePath: string) => void runTest({ kind: "upload", storagePath, platform });

  // After the save, a Test that needs an upload: the creator path's video, or the own path's when its latest post is
  // missing or cannot be tested. Before the save, nothing shows it (the save comes first).
  const uploadLead =
    answers.testStartedAt !== undefined
      ? null
      : !isOwn
        ? FUNNEL_WORDS.upload.creatorLead(handle)
        : answers.latestUntestable
          ? FUNNEL_WORDS.upload.latestUntestable
          : missingLatest
            ? FUNNEL_WORDS.upload.missingLatest
            : null;

  let card: ReactNode = null;
  // The overlay's name for the card: the stage's, or the upload's when it stands in for the Test's.
  let cardName: string = shownStage;
  if (stage === "platform") card = <PlatformCard handle={handle} onAnswer={(p) => answer({ platform: p })} />;
  else if (stage === "is-it-you") card = <IsItYouCard handle={handle} onAnswer={(own) => answer({ isOwn: own })} />;
  else if (stage === "lens")
    card = (
      <LensCard
        onAnswer={(lens) => {
          // The goal is the build's (owner ruling 2026-12-07): the build starts now, with it. Pay-first waits.
          if (facts.freeBuild === "free") void start({ handle, platform, isOwn, goal: lens }, { lens });
          else answer({ lens });
        }}
      />
    );
  else if (stage === "building" || stage === "build-failed") {
    // Keyed by the failure: Try again unmounts its own button, so the running card mounts anew and its title takes
    // the focus (one instance would leave it on the dialog).
    if (failed?.sentence)
      card = (
        <BuildingCard key="failed" handle={handle} isOwn={isOwn} state={build} evidence={evidence} ours={failed.sentence} onRetry={again} onOtherHandle={otherHandle} />
      );
    else if (failed || stage === "build-failed") card = <BuildFailedCard onRetry={again} onOtherHandle={otherHandle} />;
    else card = <BuildingCard key="running" handle={handle} isOwn={isOwn} state={build} evidence={evidence} ours={null} onRetry={again} onOtherHandle={otherHandle} />;
  } else if (stage === "unreadable")
    card = (
      <UnreadableCard
        handle={handle}
        platform={platform}
        onCreator={(ref) => {
          // The creator's audience instead: their handle, a target build, the unreadable answer gone (one patch).
          const creator = { handle: ref.handle, platform: ref.platform, isOwn: false };
          void start({ ...creator, goal }, creator);
        }}
      />
    );
  else if (stage === "pay-first")
    card = (
      <PayFirstCard
        isOwn={isOwn}
        handle={handle}
        onPay={() => {
          dismissNotice();
          setCheckout(true);
        }}
      />
    );
  else if (shownStage === "unlocking") card = <UnlockingCard onLanded={refresh} />;
  else if (shownStage === "account") {
    // The pay-first build under the save: how it ended without an audience (the route's sentence, a failure with none,
    // a 401, lost past its time), with Try again. The save stays open: it is what protects the purchase.
    const buildFailed = failed
      ? (failed.sentence ?? FUNNEL_WORDS.buildFailed.lead)
      : paidBuild && !paidBuildRuns && !reading
        ? FUNNEL_WORDS.buildFailed.lead
        : null;
    card = (
      <div ref={accountCard} className="flex flex-col gap-4">
        <AccountCard
          userId={facts.userId}
          next={place.kind === "audience" ? `/audience/${encodeURIComponent(place.audienceId)}?funnel=1` : FUNNEL_ENTRY}
          planMove={PLAN_MOVE_READY}
          onDone={(sentence) => {
            if (sentence) setSaid(sentence);
            return saveShows();
          }}
        />
        {/* Always in the card (an alert region), empty while the build runs or when there is none. */}
        <div className={buildFailed ? "flex flex-col gap-3 border-t border-border pt-4" : "contents"}>
          <p role="alert" data-funnel-build-failed="" className={buildFailed ? "text-ui text-foreground" : "sr-only"}>
            {buildFailed ?? ""}
          </p>
          {buildFailed && (
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                // The button goes as the build starts again: the card's title takes the focus (not the dialog).
                accountCard.current?.querySelector<HTMLElement>("h2")?.focus();
                again();
              }}
            >
              {FUNNEL_WORDS.buildFailed.retry}
            </Button>
          )}
          {/* No "Use a different handle" here: it would take an unsaved paid buyer to the landing, away from the
              save (ruling 12). Once they have saved, the build-failed card offers it. */}
        </div>
      </div>
    );
  }
  else if ((stage === "upload" || stage === "testing") && uploadLead) {
    cardName = "upload";
    card = <UploadCard lead={uploadLead} userId={facts.userId} onUploaded={testUpload} />;
  }
  // The Test runs on after the save; one the server failed (under the account card included) or past its time says
  // so, with Try again (one card for both: the failure's words land in its standing alert).
  else if (stage === "testing") card = <TestingCard isOwn={isOwn} failed={false} onRetry={retryTest} />;
  else if (stage === "test-failed")
    card = (
      <TestingCard
        isOwn={isOwn}
        failed
        onRetry={retryTest}
        // Only where Try again sends their latest post's link again; on an upload, Try again is the upload already.
        onUpload={isOwn && !answers.latestUntestable && !missingLatest ? uploadInstead : undefined}
      />
    );
  // The reveal has no card: the page locks itself (below). Done has none: the result opens (above).

  // The backdrop is the build as it runs, never an outcome: the card says how it ended (a failed view's sentence and
  // buttons are not the funnel's, and its "Account not found" would blame the handle behind "on our side").
  const drawn = build ?? startBuild({ handle, type: isOwn ? "personal" : "target", platform, goalIntent: goal, name: `@${handle}` });
  const shown: BuildState = drawn.phase === "thin" || drawn.phase === "failed" ? { ...drawn, phase: "running", sentence: null } : drawn;
  // Whop's failed or canceled return: the stage's notice, or, on a reveal with no kept answers (no stage of
  // `funnelStep`'s), the address's, read and cleared once by `useFunnel` and dropped as a new checkout opens.
  const failedPayment =
    stage === "none" ? shownStage === "reveal" && (returned === "failed" || returned === "canceled") : view.notice === "payment-failed";
  const notice = failedPayment ? FUNNEL_WORDS.reveal.paymentFailed : null;
  // The reveal (spec §1 screen 5): no card; the audience page locks itself, and its one action opens the checkout (a
  // failed payment's sentence goes as it opens).
  const lock: AudienceLock | null =
    shownStage === "reveal"
      ? {
          action: lockedAction(isOwn),
          notice,
          onUnlock: () => {
            dismissNotice();
            setCheckout(true);
          },
        }
      : null;
  const background =
    place.kind === "build" ? (
      // Never interactive: the cards answer for the build while the funnel runs. No handle kept (an anonymous buyer
      // saving the account): no build to draw.
      handle ? (
        <div className="mx-auto w-full max-w-[520px] px-4 pt-6" inert>
          <BuildingView state={shown} slow={false} mode="new" whose={isOwn ? "your" : "their"} initial={initialOf(handle)} onTryAgain={() => {}} keepOpen={null} />
        </div>
      ) : null
    ) : (
      <div className="contents" inert={card !== null}>
        {place.render(lock)}
      </div>
    );

  if (checkout) {
    return (
      <>
        {background}
        <FunnelCheckout
          audienceId={audienceId ?? placeAudience}
          onClose={() => setCheckout(false)}
          onPaid={() => {
            setCheckout(false);
            markPaid();
            void refresh();
          }}
        />
      </>
    );
  }

  if (!card) return <>{background}</>;
  return (
    <>
      {background}
      <FunnelOverlay card={cardName} notice={notice ?? said}>
        {card}
      </FunnelOverlay>
    </>
  );
}
