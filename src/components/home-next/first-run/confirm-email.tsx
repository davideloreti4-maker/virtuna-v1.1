"use client";

import { useState } from "react";

import { AccountCard } from "@/components/funnel-next/cards/account-card";
import { ReadingColumn } from "@/components/shell/reading-column";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { Button } from "@/components/ui/button";
import { readSent } from "@/lib/funnel-next/claim-sent";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { claimStateOf } from "@/lib/funnel-v3/claim-once";
import { trackStep } from "@/lib/funnel-v3/events";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { browserStorage } from "@/lib/onboarding/browser-storage";

const W = FIRST_RUN_WORDS.confirm;
/** Dismissed for this visit (a tab); back on the next. */
const DISMISS_KEY = "attila.firstRun.confirmDismissed";

/**
 * The confirm sheet (spec part 2, "Confirming the email", 4-5): the account card's code step, the lead's email filled
 * in. When that email already has an account, two lines before the code is typed: it does, and only the trial moves
 * there (the audience and the first result stay on this user); known from the first run's send, from the card finding
 * it on Send code, or from a sign-in code already on its way in this tab. The move is on here (`planMove`): funnel
 * v3's webhook writes the buyer's Whop email, which the move finds the plan by. Confirmed or moved: Home loads again with the new session. Signed in to
 * that account but no trial moved (none found, it has a plan, the move failed): the card's sentence, said here with
 * the way to Home (never a silent close, as card 7's host does); not counted as confirmed.
 */
export function ConfirmEmailSheet({
  open,
  onOpenChange,
  email,
  userId,
  returnFocus,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  email: string;
  userId: string;
  returnFocus: HTMLElement | null;
}) {
  // The card found the address taken on Send code (the first run's send may not have).
  const [cardTaken, setCardTaken] = useState(false);
  const taken = cardTaken || claimStateOf(userId) === "taken" || readSent(userId)?.phase === "taken-code";
  // The plan move's sentence when no trial moved (RESTORE_SAID's, through the card's `onDone`).
  const [said, setSaid] = useState<string | null>(null);
  return (
    <AnswerSheet open={open} onOpenChange={onOpenChange} title={W.title} returnFocus={returnFocus}>
      {said ? (
        <div className="flex flex-col gap-4">
          <p role="status" className="text-ui text-foreground">
            {said}
          </p>
          {/* A full load: the session is now the account's. */}
          <Button asChild variant="primary" size="lg">
            <a href="/home">{FUNNEL_WORDS.account.open}</a>
          </Button>
        </div>
      ) : (
        <>
          {taken && (
            <div className="mb-4 px-0.5">
              <p className="text-ui text-foreground">{W.taken}</p>
              <p className="mt-1 text-meta text-foreground-secondary">{W.takenNote}</p>
            </div>
          )}
          <AccountCard
            bare
            userId={userId}
            next="/home"
            initialEmail={email}
            planMove
            onTaken={() => setCardTaken(true)}
            onDone={async (notice) => {
              if (notice) setSaid(notice);
              else {
                trackStep("email_confirmed");
                window.location.assign("/home");
              }
              return true;
            }}
          />
        </>
      )}
    </AnswerSheet>
  );
}

/** "Confirm your email to keep your account · Enter code": one quiet line over the field (and in Settings). */
export function ConfirmEmailLine({ email, userId, dismissable = true }: { email: string; userId: string; dismissable?: boolean }) {
  const [hidden, setHidden] = useState(() => dismissable && browserStorage("session")?.getItem(DISMISS_KEY) === "1");
  const [open, setOpen] = useState(false);
  // The opener, held as state (a callback ref): the sheet hands the focus back to it on close.
  const [opener, setOpener] = useState<HTMLButtonElement | null>(null);
  if (hidden) return null;
  return (
    <>
      <div data-confirm-line="" className="flex min-h-11 items-center gap-1 px-2 text-meta text-foreground-secondary">
        {/* One sentence with "Enter code" in its flow, wrapping, never cut: on a 390 phone the line, the action and
            the dismiss do not fit one row (it was cut at "acco…"); two lines (36) still fit the 44 row, so the dock's
            room for it holds. The dot is held to both sides (no-break spaces): a wrap never starts a line with it. */}
        <p data-confirm-text="" className="min-w-0 flex-1 text-pretty">
          {W.line}
          <span aria-hidden>{" · "}</span>
          <button ref={setOpener} type="button" onClick={() => setOpen(true)} className="tap-44 whitespace-nowrap font-[620] text-foreground">
            {W.action}
          </button>
        </p>
        {dismissable && (
          <button
            type="button"
            aria-label={W.dismiss}
            onClick={() => {
              browserStorage("session")?.setItem(DISMISS_KEY, "1");
              setHidden(true);
            }}
            className="tap-44 ml-auto flex size-8 shrink-0 items-center justify-center rounded-full text-foreground-secondary hover:bg-hover"
          >
            <svg aria-hidden width={12} height={12} viewBox="0 0 12 12">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
      <ConfirmEmailSheet open={open} onOpenChange={setOpen} email={email} userId={userId} returnFocus={opener} />
    </>
  );
}

/** The trial's cancel, for a buyer who has not confirmed yet: part 1 promises "Cancel anytime in Settings". */
const WHOP_MEMBERSHIPS = "https://whop.com/hub/memberships";

/**
 * Settings for an anonymous buyer: the confirm line (not dismissable) and the trial's cancel (spec deviation 4). In
 * Settings' own column (`ReadingColumn`); not a `<main>`: the shell's is the page's one.
 */
export function ConfirmEmailSettings({ email, userId }: { email: string; userId: string }) {
  return (
    <ReadingColumn>
      <div data-confirm-settings="" className="flex flex-col gap-4">
        <ConfirmEmailLine email={email} userId={userId} dismissable={false} />
        <section className="flex items-center justify-between gap-4 rounded-2xl bg-surface p-4 shadow-[var(--shadow-rest)]">
          <span className="flex min-w-0 flex-col">
            <span className="text-ui font-[640] text-foreground">{W.settings.trialTitle}</span>
            <span className="text-meta text-foreground-secondary">{W.settings.trialLine(email)}</span>
          </span>
          <Button variant="secondary" asChild>
            <a href={WHOP_MEMBERSHIPS} target="_blank" rel="noopener noreferrer">
              {W.settings.manage}
            </a>
          </Button>
        </section>
      </div>
    </ReadingColumn>
  );
}
