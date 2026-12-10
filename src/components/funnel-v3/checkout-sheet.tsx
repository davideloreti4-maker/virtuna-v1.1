"use client";

import { Bell, CaretLeft, CreditCard, LockOpen, Shield, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";

import { WHITE_SHEET, WhopCheckout } from "@/components/checkout/whop-checkout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { IconButton } from "@/components/ui/icon-button";
import { track } from "@/lib/analytics/funnel-events";
import { cleanEmail, writeV3Answers, type FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { trackStep } from "@/lib/funnel-v3/events";
import { FUNNEL_V3_RETURN_PATH } from "@/lib/funnel-v3/return";
import { trialTimeline } from "@/lib/funnel-v3/timeline";
import { lockedPrice, V3_WORDS } from "@/lib/funnel-v3/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { readPickedPlan } from "@/lib/paywall/picked-plan";
import { getPlan, type Plan } from "@/lib/pricing";
import { cn } from "@/lib/utils";

import type { PreparedCheckout, usePrepared } from "./use-prepared";

const W = V3_WORDS.checkout;
type Prepared = Pick<ReturnType<typeof usePrepared>, "checkout" | "prepareCheckout" | "renewCheckout">;
type Pay = "email" | "card";

/**
 * The Dialog's own classes centre it (`left/top 50%`, translated back by half) at `max-w-lg`. Under 1024 px they are
 * undone into a bottom sheet: full width, on the bottom edge, its top corners 24, sliding up. The new look's radius
 * comes in through `next:` (a higher specificity than a plain class), so the sheet's corners are restated under it.
 * At ≥ 1024 the centred dialog, 480 wide. Both cap at the screen less 24 px and scroll inside.
 */
const SHEET = [
  "max-lg:inset-x-0 max-lg:top-auto max-lg:bottom-0 max-lg:w-full max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0",
  "max-lg:rounded-t-[24px] max-lg:rounded-b-none max-lg:next:rounded-t-[24px] max-lg:next:rounded-b-none",
  "max-lg:data-[state=open]:slide-in-from-left-0 max-lg:data-[state=open]:slide-in-from-bottom max-lg:data-[state=open]:zoom-in-100",
  "lg:w-[480px]",
  "max-h-[calc(100dvh-24px)] overflow-x-hidden overflow-y-auto overscroll-contain",
  "px-5 pt-2 pb-[calc(env(safe-area-inset-bottom)+28px)] lg:px-8 lg:pb-7 text-foreground",
].join(" ");

/**
 * The modal's white (`WHITE_SHEET`: the light text, surface and border tokens) plus what the sheet's own controls read:
 * the ink Continue (action), the timeline's circles and Whop's placeholder (sunken), the close button (hover, active),
 * and the focus ring. Kept here, not in `WHITE_SHEET`: every token added there reaches the modal too. The app's tokens
 * are set on `:root`, dark on /start, so their LIGHT values (`:root[data-look="next"]` in globals.css) are restated on
 * the sheet alone. A token that refers to another (`--focus-ring: var(--color-foreground)`) is resolved where it is
 * declared, on `:root`, so it is restated with the light value, not inherited. Keep them in step with globals.css.
 */
const SHEET_STYLE = {
  ...WHITE_SHEET,
  "--color-surface-sunken": "rgba(25, 25, 24, 0.05)",
  "--color-action": "#191918",
  "--color-action-foreground": "#ffffff",
  "--color-hover": "rgba(25, 25, 24, 0.045)",
  "--color-active": "rgba(25, 25, 24, 0.075)",
  "--focus-ring": "#191918",
} as CSSProperties;

const TITLE = "mt-2 mb-6 text-[28px] leading-[33px] font-bold tracking-[-0.03em] text-foreground outline-none";

/**
 * The checkout over the locked screen (spec part 1, "4. Checkout step 1" / "5. Checkout step 2"): one white sheet, two
 * steps, the step in the address (`pay`, the flow's). Phone: a bottom sheet over the dimmed screen; ≥ 1024 px: a
 * centred dialog. Radix's dialog traps focus and closes on Esc, the scrim, or Close (`onClose`).
 *
 * - Step 1 (`email`): the dated trial timeline, the email, Continue (dimmed until `cleanEmail` reads it). Continue hands
 *   the clean email to the flow (`onEmail`), which keeps it, writes the lead and opens step 2 at once.
 * - Step 2 (`card`): Whop's form for the prepared session, step 1's email in it and locked. "Change email" (`onCard`)
 *   is step 2's Back.
 * - The plan is the prepared checkout's, else the one picked on the landing, else Creator. A refused trial
 *   (`trialApplied: false`, an account that used its $1) shows no $1 timeline: the plan's price in the modal's words.
 * - `checkout_open` once per opening; one `funnel_step` (`checkout_email` / `checkout_card`) per step shown.
 */
export function CheckoutSheet({
  pay,
  answers,
  prepared,
  onEmail,
  onCard,
  onClose,
  onPaid,
}: {
  pay: Pay;
  answers: FunnelV3Answers;
  prepared: Prepared;
  onEmail(email: string): void;
  /** Step 2's "Change email": back to step 1. */
  onCard(): void;
  onClose(): void;
  onPaid(): void;
}) {
  const [picked] = useState(() => readPickedPlan(browserStorage("local"))?.plan ?? "starter");
  const planId = prepared.checkout?.planId ?? picked;
  const content = useRef<HTMLDivElement>(null);
  const latest = useRef(answers);
  useEffect(() => {
    latest.current = answers;
  });

  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    track("checkout_open", { planId, trial: true, funnel: "v3" });
  }, [planId]);

  useEffect(() => {
    const a = latest.current;
    trackStep(pay === "email" ? "checkout_email" : "checkout_card", { goal: a.goal, platform: a.platform, noAccount: a.noAccount === true });
  }, [pay]);

  // A step change inside the open sheet: back to its top, focus on the new step's title (the old step's control is gone).
  const shownPay = useRef(pay);
  useEffect(() => {
    if (shownPay.current === pay) return;
    shownPay.current = pay;
    if (content.current) content.current.scrollTop = 0;
    content.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [pay]);

  // Whop refusing a prepared session is answered with one new session per opening of the sheet, whichever step
  // mounts it; the next refusal is the sentence.
  const renewed = useRef(false);
  const takeRenewal = useCallback(() => {
    if (renewed.current) return false;
    renewed.current = true;
    return true;
  }, []);

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent ref={content} size="lg" style={SHEET_STYLE} aria-describedby={undefined} className={SHEET}>
        <div className="grid h-12 grid-cols-[1fr_auto_1fr] items-center">
          <div className="justify-self-start">
            {pay === "card" ? (
              <button
                type="button"
                onClick={onCard}
                className="-ml-2 flex h-11 items-center gap-1 rounded-lg px-2 text-ui font-[560] text-foreground-secondary hover:text-foreground"
              >
                <CaretLeft aria-hidden size={18} weight="bold" />
                {W.changeEmail}
              </button>
            ) : null}
          </div>
          {/* Two steps: the first filled, the second once the card step shows. */}
          <div aria-hidden className="flex gap-1">
            <span className="h-[3px] w-5 rounded-full bg-foreground" />
            <span className={cn("h-[3px] w-5 rounded-full transition-colors duration-300", pay === "card" ? "bg-foreground" : "bg-border")} />
          </div>
          <DialogClose asChild>
            <IconButton surface="quiet" aria-label={W.close} className="-mr-2 justify-self-end">
              <X />
            </IconButton>
          </DialogClose>
        </div>
        {pay === "email" ? (
          <EmailStep answers={answers} plan={getPlan(planId)} refused={prepared.checkout?.trialApplied === false} onEmail={onEmail} />
        ) : (
          <CardStep email={answers.email} prepared={prepared} planId={planId} takeRenewal={takeRenewal} onPaid={onPaid} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const ICONS = [LockOpen, Bell, CreditCard] as const;

function EmailStep({ answers, plan, refused, onEmail }: { answers: FunnelV3Answers; plan: Plan; refused: boolean; onEmail(email: string): void }) {
  const id = useId();
  const [raw, setRaw] = useState(answers.email ?? "");
  const email = cleanEmail(raw);
  // The browser's day and locale: the sheet opens only after a press, so this never renders on the server.
  const rows = trialTimeline(new Date(), plan, answers.noAccount === true);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (email) onEmail(email);
      }}
    >
      {refused ? (
        <>
          <DialogTitle tabIndex={-1} className={cn(TITLE, "mb-2")}>
            {W.deniedTitle(plan)}
          </DialogTitle>
          <p className="text-ui text-foreground-secondary">{lockedPrice(plan, false).line}</p>
        </>
      ) : (
        <>
          <DialogTitle tabIndex={-1} className={TITLE}>
            {W.howTitle}
          </DialogTitle>
          <ol>
            {rows.map((r, i) => {
              const Icon = ICONS[i]!;
              const last = i === rows.length - 1;
              return (
                <li key={r.title} className="flex gap-3">
                  <span aria-hidden className="flex w-7 flex-none flex-col items-center">
                    <span
                      className={cn(
                        "flex size-7 items-center justify-center rounded-full",
                        i === 0 ? "bg-foreground text-float" : "bg-surface-sunken text-foreground",
                      )}
                    >
                      <Icon size={14} weight="bold" />
                    </span>
                    {last ? null : <span className="my-1 w-0.5 flex-1 rounded-full bg-border" />}
                  </span>
                  <span className={last ? "flex flex-1 flex-col pt-[3px]" : "flex flex-1 flex-col pb-5 pt-[3px]"}>
                    <span className="text-meta font-[560] text-foreground-secondary">{r.when}</span>
                    <span className="mt-0.5 text-title font-[640] text-foreground">{r.title}</span>
                    <span className="mt-0.5 text-ui text-foreground-secondary">{r.line}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <label htmlFor={id} className="mt-7 block text-meta font-[560] text-foreground-secondary">
        {W.emailLabel}
      </label>
      <input
        id={id}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        maxLength={254}
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        aria-describedby={`${id}-help`}
        className="mt-2 h-14 w-full rounded-2xl bg-surface px-4 text-[17px] text-foreground outline-none ring-1 ring-inset ring-foreground/16 focus:ring-2 focus:ring-foreground"
      />
      <p id={`${id}-help`} className="mt-2 text-meta text-foreground-secondary">
        {W.emailHelp}
      </p>
      <Button type="submit" variant="primary" size="xl" className="mt-4 w-full" disabled={!email}>
        {W.continue}
      </Button>
    </form>
  );
}

function CardStep({
  email,
  prepared,
  planId,
  takeRenewal,
  onPaid,
}: {
  email: string | undefined;
  prepared: Prepared;
  planId: PreparedCheckout["planId"];
  takeRenewal(): boolean;
  onPaid(): void;
}) {
  const { prepareCheckout, renewCheckout } = prepared;
  const [initial] = useState(prepared.checkout);
  const [current, setCurrent] = useState<PreparedCheckout | null>(initial);
  const [failed, setFailed] = useState(false);
  // Sessions Whop refused on this mount: one load can report twice (the script and the element), and counts once.
  const refused = useRef(new Set<string>());
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  /** A preparation's answer: its session mounts Whop's form; none (the server or the network said no) is the sentence. */
  const settle = useCallback((next: PreparedCheckout | null) => {
    if (!live.current) return;
    if (next) setCurrent(next);
    else setFailed(true);
  }, []);

  // Not prepared when the step shows (a reload on it, or the preparation still running): wait for it. Whop's
  // place is held meanwhile.
  useEffect(() => {
    if (!initial) void prepareCheckout().then(settle);
  }, [initial, prepareCheckout, settle]);

  const fail = (id: string, reason: string) => {
    if (refused.current.has(id)) return;
    refused.current.add(id);
    console.error("[funnel-v3] Whop refused the checkout", id, reason);
    if (!takeRenewal()) return setFailed(true);
    setCurrent(null);
    void renewCheckout().then(settle);
  };

  const shown = current ?? prepared.checkout;
  const plan = getPlan(shown?.planId ?? planId);
  return (
    <div>
      <DialogTitle tabIndex={-1} className={TITLE}>
        {shown?.trialApplied === false ? W.deniedTitle(plan) : W.cardTitle}
      </DialogTitle>
      {failed ? (
        <p role="alert" className="text-ui font-[560] text-foreground">
          {W.failed}
        </p>
      ) : current ? (
        <WhopCheckout
          key={current.id}
          sessionId={current.id}
          returnUrl={`${window.location.origin}${FUNNEL_V3_RETURN_PATH}`}
          buyerEmail={email}
          lockBuyerEmail
          onFail={(reason) => fail(current.id, reason)}
          onPaid={() => {
            track("checkout_paid", { planId: current.planId, trial: current.trialApplied, funnel: "v3" });
            // The email leaves this browser: kept, it would be the next visitor's locked buyer email on a shared
            // browser. The other answers stay, part 2's fallback if the lead write failed.
            writeV3Answers(browserStorage("local"), { email: undefined });
            onPaid();
          }}
        />
      ) : (
        <div aria-busy className="h-80 animate-pulse rounded-2xl bg-surface-sunken motion-reduce:animate-none">
          <span role="status" className="sr-only">
            {V3_WORDS.locked.preparing}
          </span>
        </div>
      )}
      <p className="mt-4 flex items-center justify-center gap-2 text-meta text-foreground-secondary">
        <Shield aria-hidden size={14} />
        {W.secured}
      </p>
    </div>
  );
}
