"use client";

/**
 * /start under FUNNEL_V3 (spec 2026-12-10, part 1): goal → account → locked → the checkout sheet.
 *
 * - The step is in the address (`?step=goal|account|locked`, the sheet adds `&pay=email|card`): going on pushes it, so
 *   the browser's Back walks the screens; the header's Back replaces it, and on the goal goes to the landing. An address
 *   past the first unanswered question shows that question (`resolveStep`), and the address is corrected.
 * - The answers live in local storage (`attila.funnel.v3`); a reload reopens the furthest screen they allow. Without a
 *   working store they live in this page alone (`latest`), and each write builds on them.
 * - A plan picked on the landing (`?plan=&cycle=`) is kept for the checkout before the address is rewritten.
 * - Storage and the address exist only in the browser: the server and hydration's first pass draw the ground alone,
 *   then the body reads both once, in its state's first value.
 * - One `funnel_step` per screen shown. What runs behind the screens (the session, the lead, the checkout) is
 *   `usePrepared`'s; nothing here waits on the network. The kept answers belong to the session's user once it resolves.
 * - Each screen fades in when it shows (`FADE_IN`, keyed by the step); the header stays put.
 */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { readV3Answers, writeV3Answers, type FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { trackStep } from "@/lib/funnel-v3/events";
import { FUNNEL_V3_RETURN_PATH } from "@/lib/funnel-v3/return";
import { filledOf, payParamOf, previousStep, resolvePay, resolveStep, stepParamOf, v3Href, type V3Pay, type V3Step } from "@/lib/funnel-v3/steps";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { pickedPlanOf, writePickedPlan } from "@/lib/paywall/picked-plan";
import { cn } from "@/lib/utils";

import { AccountScreen } from "./account-screen";
import { CheckoutSheet } from "./checkout-sheet";
import { FADE_IN } from "./fade";
import { GoalScreen } from "./goal-screen";
import { LockedScreen } from "./locked-screen";
import { usePrepared } from "./use-prepared";
import { V3Header } from "./v3-header";

const LANDING_HREF = "/";
const COLUMN = "flex flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[440px]";

const stay = () => () => {};
/** True in the browser once hydrated; false on the server and in hydration's first pass. */
const useInBrowser = () => useSyncExternalStore(stay, () => true, () => false);

export function FunnelV3({ member }: { member: boolean }) {
  const inBrowser = useInBrowser();
  // `data-funnel-v3`: globals.css lets the locked screen's bar stick to the page's scroll on this page alone.
  return (
    <main data-funnel-v3="" className="min-h-dvh bg-background text-foreground">
      {inBrowser ? <Body member={member} /> : null}
    </main>
  );
}

function readAddress(): { step: V3Step | null; pay: V3Pay; payment: string | null } {
  const q = new URLSearchParams(window.location.search);
  return { step: stepParamOf(q.get("step")), pay: payParamOf(q.get("pay")), payment: q.get("payment") };
}

/** Rewrites the address to the screen shown when it says another (the browser's Back to a step the answers do not allow). */
function correctAddress(step: V3Step, pay: V3Pay): void {
  const href = v3Href(step, pay);
  if (`${window.location.pathname}${window.location.search}` !== href) window.history.replaceState(null, "", href);
}

// `member` (a signed-in account without a plan) is passed by the page; part 1's screens and sheet draw nothing
// different for it (a refused trial is the prepared checkout's `trialApplied`, not this), so it stays unread here.
function Body({ member: _member }: { member: boolean }) {
  const router = useRouter();
  const [first] = useState(() => {
    const answers = readV3Answers(browserStorage("local"));
    const at = readAddress();
    const pick = pickedPlanOf(new URLSearchParams(window.location.search));
    const step = resolveStep(at.step, answers);
    return { answers, step, pay: resolvePay(at.pay, step, answers), payment: at.payment, pick };
  });
  const [answers, setAnswers] = useState<FunnelV3Answers>(first.answers);
  const [step, setStep] = useState<V3Step>(first.step);
  const [pay, setPay] = useState<V3Pay>(first.pay);
  const [notice] = useState<"payment-failed" | null>(first.payment === "failed" ? "payment-failed" : null);
  // The answers as last written (`answer` sets it with the state): read by the popstate listener and a screen's event,
  // so the event carries the answers given on the way to it.
  const latest = useRef(first.answers);
  // When the session resolves, its user owns the kept answers: usePrepared tags them, and drops answers another user
  // left in this browser. The screen then shows what is kept, back at the first question it leaves open.
  const prepared = usePrepared(answers, (next) => {
    latest.current = next;
    setAnswers(next);
    const at = readAddress();
    const s = resolveStep(at.step, next);
    const p = resolvePay(at.pay, s, next);
    if (s === at.step && p === at.pay) return;
    setStep(s);
    setPay(p);
    correctAddress(s, p);
  });
  const body = useRef<HTMLDivElement>(null);
  const shownStep = useRef(first.step);

  // The address says the screen shown from the first paint on. That drops the plan picked on the landing from it,
  // so the pick is kept first. No pick in the address writes nothing: an earlier one stays.
  useEffect(() => {
    if (first.pick) writePickedPlan(browserStorage("local"), first.pick);
    window.history.replaceState(null, "", v3Href(first.step, first.pay));
  }, [first]);

  // The browser's Back and Forward between the screens this visit pushed.
  useEffect(() => {
    const onPop = () => {
      const at = readAddress();
      const s = resolveStep(at.step, latest.current);
      const p = resolvePay(at.pay, s, latest.current);
      setStep(s);
      setPay(p);
      correctAddress(s, p);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const a = latest.current;
    trackStep(step, { goal: a.goal, platform: a.platform, noAccount: a.noAccount === true });
  }, [step]);

  // A screen change (not the first render): the page back to the top and focus on the new screen's title, so a
  // screen reader says the new screen instead of losing focus with the old screen's control.
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    window.scrollTo(0, 0);
    body.current?.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [step]);

  const answer = (patch: Partial<Record<keyof FunnelV3Answers, unknown>>) => {
    // The answers in memory are the base when the store gives nothing back (no local storage, or one that throws).
    const next = writeV3Answers(browserStorage("local"), patch, latest.current);
    latest.current = next;
    setAnswers(next);
    return next;
  };
  const go = (s: V3Step, p: V3Pay = null) => {
    setStep(s);
    setPay(p);
    window.history.pushState(null, "", v3Href(s, p));
  };
  const back = () => {
    const prev = previousStep(step);
    if (prev === null) return router.push(LANDING_HREF);
    setStep(prev);
    setPay(null);
    window.history.replaceState(null, "", v3Href(prev));
  };

  return (
    <div
      ref={body}
      className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+28px)] md:min-h-0 md:py-16 lg:max-w-[1040px]"
    >
      <div className="lg:mx-auto lg:w-full lg:max-w-[440px]">
        <V3Header onBack={back} filled={filledOf(step)} />
      </div>
      {step === "goal" ? (
        <div key="goal" className={cn(COLUMN, FADE_IN)}>
          <GoalScreen
            value={answers.goal}
            onPick={(goal) => {
              answer({ goal });
              prepared.ensureSession();
              prepared.writeLead({ goal });
            }}
            onDone={() => go("account")}
          />
        </div>
      ) : null}
      {step === "account" ? (
        <div key="account" className={cn(COLUMN, FADE_IN)}>
          <AccountScreen
            handle={answers.handle}
            platform={answers.platform}
            onDone={({ handle, platform }) => {
              answer({ handle, platform, noAccount: undefined });
              prepared.ensureSession();
              prepared.writeLead({ handle, platform, goal: latest.current.goal });
              go("locked");
            }}
            onNoAccount={() => {
              answer({ noAccount: true, handle: undefined });
              prepared.ensureSession();
              prepared.writeLead({ noAccount: true, goal: latest.current.goal });
              go("locked");
            }}
          />
        </div>
      ) : null}
      {step === "locked" ? (
        <div key="locked" className={cn("flex flex-1 flex-col", FADE_IN)}>
          <LockedScreen answers={answers} prepared={prepared} notice={notice} onBuild={() => go("locked", "email")} />
        </div>
      ) : null}
      {/* The checkout over the locked screen. Each step is pushed, so the browser's Back walks the sheet back; closing
          it pushes the locked screen alone, and Back reopens the sheet. Paid: Whop may send the tab first; otherwise
          Home replaces /start in the history, so Back never lands on the checkout again (the page also sends a paying
          session to Home, and the checkout route refuses it a second plan). */}
      {step === "locked" && pay ? (
        <CheckoutSheet
          pay={pay}
          answers={answers}
          prepared={prepared}
          onEmail={(email) => {
            answer({ email });
            prepared.writeLead({ email });
            go("locked", "card");
          }}
          onCard={() => go("locked", "email")}
          onClose={() => go("locked")}
          onPaid={() => window.location.replace(FUNNEL_V3_RETURN_PATH)}
        />
      ) : null}
    </div>
  );
}
