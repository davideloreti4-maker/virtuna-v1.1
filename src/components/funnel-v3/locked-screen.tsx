"use client";

import { Check, Handbag, InstagramLogo, Lock, Play, TiktokLogo, TrendUp, User } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { PaleRing } from "@/components/audience-next/ring-card";
import { FLOP_TO_VIRAL } from "@/components/marketing/attila/flop-to-viral-data";
import { handleOf } from "@/components/marketing/attila/ledger-data";
import { Button } from "@/components/ui/button";
import type { FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { lockedPrice, V3_WORDS } from "@/lib/funnel-v3/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { readPickedPlan } from "@/lib/paywall/picked-plan";
import { getPlan } from "@/lib/pricing";
import { cn } from "@/lib/utils";

import { ExampleResult } from "./example-result";
import type { usePrepared } from "./use-prepared";

const W = V3_WORDS.locked;
type Prepared = ReturnType<typeof usePrepared>;

const TITLE_TRACKING: CSSProperties = { letterSpacing: "-0.035em" };
/** "1,000 viewers" in the ring's middle: the number over its word, as the app's ring says it. */
const [RING_COUNT, RING_UNIT] = W.ringLabel.split(" ");

/** A row's mark at its end: set (ink check), still open (an empty circle), or unlocked by the trial (the padlock). */
function Mark({ kind }: { kind: "set" | "open" | "locked" }) {
  if (kind === "locked") return <Lock aria-hidden size={18} weight="bold" className="shrink-0 text-foreground-muted" />;
  if (kind === "open") return <span aria-hidden className="size-5 shrink-0 rounded-full border-[1.5px] border-foreground-muted" />;
  return (
    <span aria-hidden className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
      <Check size={12} weight="bold" />
    </span>
  );
}

function Row({ tile, title, line, mark }: { tile: ReactNode; title: string; line: string; mark: "set" | "open" | "locked" }) {
  return (
    <li className="group flex items-center gap-3 pl-4">
      {tile}
      <span className="flex min-w-0 flex-1 items-center gap-3 border-t border-border py-3 pr-4 group-first:border-t-0">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-ui font-[640] text-foreground">{title}</span>
          <span className="text-meta text-foreground-secondary">{line}</span>
        </span>
        <Mark kind={mark} />
      </span>
    </li>
  );
}

/**
 * Screen 3 of /start under FUNNEL_V3 (spec part 1, "3. Locked"; the v6 boards): what is set up for the visitor, the
 * app's pale ring padlocked, "Build my audience" with the price once in the line under it, and below the fold the
 * labelled Example and the Sierra pair.
 *
 * - Phone: one column, the action pinned at the bottom (sticky, inside the page, over the page's ground) so it stays in
 *   reach while the proof scrolls. Desktop ≥ 1024: the ring left, the words and the action right; the proof below in
 *   two columns and the action again after it; nothing pinned.
 * - The price words follow the prepared checkout's plan, else the plan being prepared (`prepared.plan`: a plan picked
 *   in the sheet shows here at once, before its checkout is back), else the plan picked on the landing
 *   (`readPickedPlan`, default Creator; only until the first preparation starts); a refused trial
 *   (`trialApplied: false`) says the plan's price instead (`lockedPrice`).
 * - The checkout is prepared once this screen shows (`prepareCheckout` is memoised). With the session made, the button
 *   opens the checkout sheet at once. Pressed while the session is still being made, it waits: the button's spinner and
 *   "Getting your trial ready", then the sheet, once, when the session is made. After a failed session it asks for the
 *   session again (and the checkout with it), and that press waits the same way.
 * - The account row keys on `noAccount`: "I don't have an account yet" keeps an earlier platform in the answers.
 */
export function LockedScreen({
  answers,
  prepared,
  notice,
  onBuild,
}: {
  answers: FunnelV3Answers;
  prepared: Prepared;
  notice: "payment-failed" | null;
  onBuild(): void;
}) {
  const named = Boolean(answers.handle) && !answers.noAccount;
  const handle = named ? answers.handle! : null;
  const platform = answers.platform === "instagram" ? "Instagram" : "TikTok";
  const sell = answers.goal === "sell";
  const pairTitle = useId();
  const [picked] = useState(() => readPickedPlan(browserStorage("local"))?.plan ?? "starter");
  const plan = getPlan(prepared.checkout?.planId ?? prepared.plan ?? picked);
  const price = lockedPrice(plan, prepared.checkout?.trialApplied ?? true);

  const { prepareCheckout } = prepared;
  useEffect(() => void prepareCheckout(), [prepareCheckout]);

  const failed = prepared.session === "failed";
  // A press made before the session exists: kept, and shown as waiting while the session is being made.
  const [pressed, setPressed] = useState(false);
  const waiting = pressed && (prepared.session === "pending" || prepared.session === "idle");
  const onBuildRef = useRef(onBuild);
  useEffect(() => {
    onBuildRef.current = onBuild;
  });
  // The kept press opens the sheet when the session is made: [pressed, session] reaches (true, "ready") once, as a
  // press with the session made opens the sheet itself and keeps nothing.
  useEffect(() => {
    if (pressed && prepared.session === "ready") onBuildRef.current();
  }, [pressed, prepared.session]);
  const press = () => {
    if (prepared.session === "ready") return onBuild();
    setPressed(true);
    if (failed) prepared.retry();
    void prepareCheckout();
  };
  /** The button and its price line; the sentences over it (`sentences` hides them where the action repeats). */
  const action = (className: string, sentences = "") => (
    <div className={cn("flex flex-col", className)}>
      {notice === "payment-failed" ? (
        <p role="alert" className={cn("mb-3 text-ui font-[560] text-foreground", sentences)}>
          {W.paymentFailed}
        </p>
      ) : null}
      {failed ? (
        <p role="alert" className={cn("mb-3 text-ui font-[560] text-foreground", sentences)}>
          {W.failed}
        </p>
      ) : null}
      {/* Read out once, by the screen's own status line. */}
      {waiting ? (
        <p aria-hidden className="mb-3 text-ui text-foreground-secondary">
          {W.preparing}
        </p>
      ) : null}
      <Button variant="primary" size="xl" className="w-full" onClick={press} loading={waiting}>
        {price.button}
      </Button>
      <p className="mt-2 text-center text-meta text-foreground-secondary">{price.line}</p>
    </div>
  );

  const tileRound = "flex size-10 shrink-0 items-center justify-center bg-surface-sunken text-foreground-secondary";
  const PlatformLogo = answers.platform === "instagram" ? InstagramLogo : TiktokLogo;

  return (
    // The negative bottom margin meets the page's own bottom padding (funnel-v3.tsx), so the pinned bar's box reaches
    // the page's bottom edge and the bar never lifts off it at the end of the scroll.
    <div className="flex flex-1 flex-col -mb-[calc(env(safe-area-inset-bottom)+28px)] md:-mb-16 lg:mb-0">
      <p role="status" className="sr-only">
        {waiting ? W.preparing : null}
      </p>
      <div className="mt-7 grid grid-cols-1 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-x-24">
        <div className="lg:col-start-2 lg:row-start-1 lg:self-end">
          <h1 tabIndex={-1} style={TITLE_TRACKING} className="text-3xl font-bold leading-[35px] text-foreground outline-none lg:text-[44px] lg:leading-[52px]">
            {W.title}
          </h1>
          <p className="mt-2 text-ui text-foreground-secondary lg:mt-3">{W.readyLine(!named)}</p>
        </div>

        {/* PaleRing lays out at 286 px: scaled to 232 (phone) and 380 (desktop) from its centre. */}
        <div
          data-locked-ring=""
          className="relative mx-auto mt-6 flex size-[232px] items-center justify-center lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:size-[380px] lg:self-center"
        >
          <div className="shrink-0 scale-[0.8112] lg:scale-[1.3287]">
            <PaleRing />
          </div>
          <span className="absolute inset-0 flex flex-col items-center justify-center text-foreground-secondary">
            <Lock aria-hidden size={18} weight="bold" />
            <span className="sr-only">{W.ringLabel}</span>
            <span aria-hidden className="mt-1 text-[28px] font-bold leading-[30px] tracking-[-0.045em] tabular-nums lg:text-4xl lg:leading-[38px]">
              {RING_COUNT}
            </span>
            <span aria-hidden className="text-meta lg:text-ui">
              {RING_UNIT}
            </span>
          </span>
        </div>

        <div className="lg:col-start-2 lg:row-start-2 lg:self-start">
          <h2 className="mt-6 text-meta font-[560] text-foreground-secondary lg:mt-7">{W.setUp}</h2>
          <ul className="mt-2 rounded-3xl bg-surface shadow-[var(--shadow-rest)]">
            <Row
              tile={
                <span aria-hidden className={cn(tileRound, "relative rounded-full text-ui font-[640]")}>
                  {handle ? handle[0]!.toUpperCase() : <User size={19} />}
                  {named ? (
                    <span className="absolute -bottom-0.5 -right-0.5 flex size-[17px] items-center justify-center rounded-full bg-background text-foreground ring-2 ring-surface">
                      <PlatformLogo size={10} weight="fill" />
                    </span>
                  ) : null}
                </span>
              }
              title={W.accountTitle(handle)}
              line={W.accountLine(named ? platform : null)}
              mark={named ? "set" : "open"}
            />
            <Row
              tile={<span className={cn(tileRound, "rounded-2xl")}>{sell ? <Handbag aria-hidden size={19} /> : <TrendUp aria-hidden size={19} />}</span>}
              title={sell ? V3_WORDS.goal.sell.title : V3_WORDS.goal.grow.title}
              line={W.goalLine}
              mark="set"
            />
            <Row
              tile={
                <span className="flex size-10 shrink-0 items-center justify-center">
                  <span className="flex h-10 w-[30px] items-center justify-center rounded-md bg-surface-sunken text-foreground-muted">
                    <Play aria-hidden size={10} weight="fill" />
                  </span>
                </span>
              }
              title={W.firstTitle(named)}
              line={W.firstLine(named)}
              mark="locked"
            />
          </ul>
          <p className="mt-5 text-center text-meta tabular-nums text-foreground-secondary lg:mt-7">{W.builtOn}</p>
          {action("mt-3 hidden lg:flex")}
        </div>
      </div>

      <div className="mt-11 grid grid-cols-1 gap-10 lg:mt-24 lg:grid-cols-2 lg:gap-8">
        <ExampleResult />
        <section aria-labelledby={pairTitle}>
          <h2 id={pairTitle} className="text-subhead font-bold text-foreground">
            {W.pair.title}
          </h2>
          <p className="mt-1 text-meta text-foreground-secondary">{`${handleOf(FLOP_TO_VIRAL.hit)} ${W.pair.by}`}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {/* `hit` went up first (Nov 12), `flop` after it (Dec 1): flop-to-viral-data.ts, `inOrder`. */}
            {[
              { run: FLOP_TO_VIRAL.hit, when: W.pair.first },
              { run: FLOP_TO_VIRAL.flop, when: W.pair.again },
            ].map(({ run, when }) => (
              <figure key={run.url} className="flex min-w-0 flex-col">
                {/* eslint-disable-next-line @next/next/no-img-element -- the landing's own stills (public/landing/vs), already sized */}
                <img src={run.still} alt="" loading="lazy" decoding="async" fetchPriority="low" className="h-[196px] w-full rounded-2xl object-cover lg:h-[220px]" />
                <figcaption className="mt-2 flex flex-col">
                  <span className="text-title font-bold tabular-nums text-foreground">{W.pair.views(run.views)}</span>
                  <span className="text-meta text-foreground-secondary">{when}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      </div>

      {/* Phone: the pinned bar over the page's ground (its top fades into the scrolling proof). Desktop: the action again,
          after the proof, nothing pinned; the sentences already stand over the first button. */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-6 bg-[linear-gradient(180deg,transparent,var(--color-background)_28%)] px-5 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-6 lg:static lg:mx-auto lg:mt-12 lg:w-full lg:max-w-[440px] lg:bg-none lg:px-0 lg:pb-0 lg:pt-0">
        {action("", "lg:hidden")}
      </div>
    </div>
  );
}
