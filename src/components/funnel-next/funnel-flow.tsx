"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { BuildingView } from "@/components/audience-next/building-view";
import type { AudienceLock, PageLock } from "@/components/audience-next/locked-card";
import type { IntentLens } from "@/lib/audience/intent-lens";
import { initialOf } from "@/lib/audience-next/audience-model";
import { startBuild, type BuildState } from "@/lib/audience-next/build-state";
import { lockedAction } from "@/lib/funnel-next/actions";
import {
  funnelBuildRequest,
  runFunnelBuild,
  type FunnelBuildListener,
  type FunnelBuildOutcome,
  type FunnelEvidence,
} from "@/lib/funnel-next/build";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import {
  isRunning,
  PAID_GRACE_MS,
  RESUME_BUILD_MS,
  startedAfterPaying,
  type FunnelAnswers,
  type FunnelPlatform,
  type FunnelStage,
} from "@/lib/funnel-next/step";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { BuildFailedCard } from "./cards/build-failed-card";
import { BuildingCard } from "./cards/building-card";
import { IsItYouCard } from "./cards/is-it-you-card";
import { LensCard } from "./cards/lens-card";
import { PayFirstCard } from "./cards/pay-first-card";
import { UnlockingCard } from "./cards/unlocking-card";
import { UnreadableCard } from "./cards/unreadable-card";
import { FunnelCheckout } from "./funnel-checkout";
import { FunnelOverlay } from "./funnel-overlay";
import { useFunnel } from "./use-funnel";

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
 * A build ends one of five ways. Made: the audience id is kept the moment the `done` frame is read. Unreadable:
 * the creator card. Ours: the route's sentence with Try again, or the build-failed card when it has none (a
 * refusal, or a session refused twice: a 401 makes the anonymous session again once and sends the build again).
 * Pay-first (any 402): the pay-first card, whatever the facts say next. Lost: no word from the server, which may
 * still be building, so the stage stays `building` and the facts are read again until the audience shows or the
 * build is too old. Every end but made and lost clears the build's time.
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
  const running = useRef(false);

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

  const stage = view?.stage ?? null;
  const audienceId = view?.audienceId ?? null;
  const placeAudience = place.kind === "audience" ? place.audienceId : null;

  // The right page for the stage: an audience made → its page; none → the build page; out of the funnel → the
  // build page becomes today's /audience/new (an audience page just draws itself: a replace to the same page would
  // mount this flow again and loop).
  useEffect(() => {
    if (!stage) return;
    if (stage === "none") {
      if (placeAudience === null) router.replace("/audience/new");
      return;
    }
    if (placeAudience === null) {
      if (audienceId) router.replace(`/audience/${encodeURIComponent(audienceId)}?funnel=1`);
    } else if (audienceId !== placeAudience) {
      router.replace(audienceId ? `/audience/${encodeURIComponent(audienceId)}?funnel=1` : FUNNEL_ENTRY);
    }
  }, [stage, audienceId, placeAudience, router]);

  // A build running on the server that this page is not reading (a return mid-build, a lost stream): poll for its
  // audience.
  useEffect(() => {
    if (stage !== "building" || reading || failed) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [stage, reading, failed, refresh]);

  // Paid with no audience yet (pay-first): the build runs now, under the account card while anonymous, once the
  // plan has landed (before it the route refuses the build again). A time kept from before the payment does not
  // count as running. Started from a timer, not the effect's body: a change before it fires (or StrictMode's second
  // mount) cancels it, and the run's own state lands outside the effect.
  useEffect(() => {
    if (!answers || reading || failed || audienceId || answers.unreadable) return;
    if (stage !== "building" && stage !== "account") return;
    if (!facts.hasPlan) return;
    if (startedAfterPaying(answers) && isRunning(answers.buildStartedAt, Date.now(), RESUME_BUILD_MS)) return;
    const { handle, platform, isOwn, lens } = answers;
    if (!handle || isOwn === undefined || !lens) return;
    const t = setTimeout(() => void start({ handle, platform: platform ?? "tiktok", isOwn, goal: lens }), 0);
    return () => clearTimeout(t);
  }, [stage, answers, reading, failed, audienceId, facts.hasPlan, start]);

  const visitor = place.kind === "audience" && facts.anonymous && !facts.hasPlan;
  // The audience page keeps one wrapper in every branch, so it never mounts again as the funnel's stage comes in.
  // Before the kept answers are read (the server's render and the first frame), a funnel visitor's page is locked.
  if (!answers || !view || stage === null) return place.kind === "audience" ? <div className="contents">{place.render(visitor ? "pending" : null)}</div> : null;
  if (stage === "none" && !visitor) return place.kind === "audience" ? <div className="contents">{place.render(null)}</div> : null;
  // No kept answers for a funnel visitor on an audience page: this page's reveal, or, paid here, its unlocking.
  const shownStage: FunnelStage = stage === "none" ? (isRunning(answers.paidAt, now, PAID_GRACE_MS) ? "unlocking" : "reveal") : stage;

  const handle = answers.handle ?? "";
  const platform = answers.platform ?? "tiktok";
  const isOwn = answers.isOwn ?? (place.kind === "audience" ? place.isOwn : true);
  const goal: IntentLens = answers.lens ?? "grow";
  const again = () => void start({ handle, platform, isOwn, goal });

  let card: ReactNode = null;
  if (stage === "is-it-you") card = <IsItYouCard handle={handle} onAnswer={(own) => answer({ isOwn: own })} />;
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
      card = <BuildingCard key="failed" handle={handle} isOwn={isOwn} state={build} evidence={evidence} ours={failed.sentence} onRetry={again} />;
    else if (failed || stage === "build-failed") card = <BuildFailedCard onRetry={again} />;
    else card = <BuildingCard key="running" handle={handle} isOwn={isOwn} state={build} evidence={evidence} ours={null} onRetry={again} />;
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
  // The reveal has no card: the page locks itself (below). Task 16: account. Task 17: upload, testing, test-failed, done.

  // The backdrop is the build as it runs, never an outcome: the card says how it ended (a failed view's sentence and
  // buttons are not the funnel's, and its "Account not found" would blame the handle behind "on our side").
  const drawn = build ?? startBuild({ handle, type: isOwn ? "personal" : "target", platform: "tiktok", goalIntent: goal, name: `@${handle}` });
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
      // Never interactive: the cards answer for the build while the funnel runs.
      <div className="mx-auto w-full max-w-[520px] px-4 pt-6" inert>
        <BuildingView state={shown} slow={false} mode="new" whose={isOwn ? "your" : "their"} initial={initialOf(handle)} onTryAgain={() => {}} keepOpen={null} />
      </div>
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
      <FunnelOverlay card={shownStage} notice={notice}>
        {card}
      </FunnelOverlay>
    </>
  );
}
