"use client";

import * as React from "react";
import { useId, useState } from "react";

import { FIELD_BOX, FIELD_INPUT } from "@/components/start/start-parts";
import { Button } from "@/components/ui/button";
import type { CardView, UploadRowView } from "@/lib/funnel-v3/first-run-state";
import { FIRST_RUN_WORDS } from "@/lib/funnel-v3/first-run-words";
import { cleanNiche, NICHE_MAX } from "@/lib/onboarding/answers";
import { cn } from "@/lib/utils";

import { TenArcs } from "./ten-arcs";

/**
 * Home's first Test card (spec 2026-12-10 part 2, "Home after paying" 3; the v6 board's Home): in the carousel's
 * place, under the greeting, above the skills card. Presentational: the container is `first-run-card.tsx`.
 *
 *   ▶ (cover)  Your first Test · More views          pending: the subject, the line; a spinner while it plays
 *              Your latest post
 *              Runs when your audience is ready
 *   [ Choose a video ]                               when the card takes a video of theirs: under the words, full width
 *
 *   Your first Test · More views          [Open]     the result: the ring (ink stayed, coral left), the sentence,
 *   (ring)  A third leave by 0:03.                   After posting's two tiles ("Attila said", "It got")
 *           Your latest post
 *   [ Attila said 20% watch to the end ] [ It got 604 views so far ]
 *   ──────────────────────────────────────────
 *   (+) Test a video you haven't posted     ›        the upload row: once the result is in (design pass 2026-12-11,
 *                                                    F8); none when the card itself takes the video
 */

const W = FIRST_RUN_WORDS;
export const FIRST_RUN_CARD = "overflow-hidden rounded-2xl bg-surface shadow-[var(--shadow-rest)]";
/** After posting's tiles (`after-posting-card.tsx`), at the board's 12 radius and 8 / 12 padding. */
const TILE = "min-w-0 rounded-xl bg-surface-sunken px-3 pb-2 pt-2";
const LABEL = "text-meta text-foreground-secondary";
const FIGURE = "mt-0.5 text-heading font-bold leading-7 tracking-[-0.03em] text-foreground tabular-nums";
/**
 * On a phone too short for the whole result (the head, this card with its tiles, the skills card: 645 of room), the
 * two tiles give way: the ring, the sentence and Open stay. A query on Home's first-run page (`home-screen.tsx`,
 * `FIRST_RUN_PAGE`), as the carousel's `CAROUSEL_TIGHT` is on its own room.
 */
const TILES_TIGHT = "[@container_first-run-page_(max-height:644.98px)]:hidden";
/**
 * Shorter still (a 375×667 phone: 538 of room; Safari's page on most iPhones: about 530), the upload row gives way
 * too, so the skills card's foot is not cut: the head (68, 92 with the greeting on two lines), this card without its
 * tiles (140) and the row (64), the skills card (256) need 552 to 576. The field's + still takes a video.
 */
const ROW_TIGHT = "[@container_first-run-page_(max-height:575.98px)]:hidden";
/** The board's 16 / 21 at 600: the title role at the board's line. A first-run card's own label too. */
export const FIRST_RUN_CARD_TITLE = "text-title font-semibold leading-[21px] text-foreground";

/** The latest post's cover once the build has read it; until then the play mark (never a placeholder picture). */
function Cover({ src }: { src: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <span aria-hidden className="relative flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-sunken text-foreground-muted">
      <svg width={11} height={11} viewBox="0 0 24 24" fill="currentColor">
        <path d="M7 4.5v15l12.5-7.5L7 4.5z" />
      </svg>
      {src && failed !== src && (
        // eslint-disable-next-line @next/next/no-img-element -- a cover's stored address; nothing for next/image to do
        <img src={src} alt="" onError={() => setFailed(src)} className="absolute inset-0 size-full object-cover" />
      )}
    </span>
  );
}

function Spinner({ size = 20 }: { size?: number }) {
  return (
    <span
      aria-hidden
      className="shrink-0 rounded-full border-2 border-foreground/15 border-t-foreground motion-safe:animate-spin"
      style={{ width: size, height: size }}
    />
  );
}

/** Ten wedges: the share that watched to the end in ink, who left in coral (the app's one coral, `--color-below`). */
export function ResultRing({ completion }: { completion: number }) {
  const stayed = Math.round(Math.max(0, Math.min(100, completion)) / 10);
  return (
    <TenArcs
      size={64}
      stroke={8}
      gapDeg={5}
      linecap="butt"
      tone={(i) => ({ color: i < stayed ? "var(--color-foreground)" : "var(--color-below)", opacity: 1 })}
    />
  );
}

export interface FirstTestCardProps {
  card: Extract<CardView, { kind: "pending" | "result" }>;
  upload: UploadRowView | null;
  onOpen(): void;
  onRetry(): void;
  onPick(): void;
}

export function FirstTestCard({ card, upload, onOpen, onRetry, onPick }: FirstTestCardProps): React.JSX.Element {
  return (
    <section data-first-test={card.kind} aria-label={card.head} className={FIRST_RUN_CARD}>
      {card.kind === "result" ? (
        <div className="p-4">
          <div className="flex h-8 items-center justify-between gap-3">
            <span className={cn("min-w-0 truncate", LABEL)}>{card.head}</span>
            <Button type="button" variant="primary" size="sm" onClick={onOpen} className="px-3.5">
              {W.card.open}
            </Button>
          </div>
          <div className="mt-3 flex items-center gap-3">
            {card.completion !== null && <ResultRing completion={card.completion} />}
            <span className="min-w-0 flex-1">
              {card.headline && <span className={cn("block", FIRST_RUN_CARD_TITLE)}>{card.headline}</span>}
              <span className={cn("block", LABEL, card.headline && "mt-0.5")}>{card.title}</span>
            </span>
          </div>
          {card.completion !== null && (
            <dl className={cn("mt-3 grid grid-cols-2 gap-2", TILES_TIGHT)}>
              <div className={TILE}>
                <dt className={LABEL}>{W.card.said}</dt>
                <dd className={FIGURE}>{card.completion}%</dd>
                <dd className={LABEL}>{W.card.watchEnd}</dd>
              </div>
              {card.got && (
                <div className={TILE}>
                  <dt className={LABEL}>{W.card.got}</dt>
                  <dd className={FIGURE}>{card.got.number}</dd>
                  <dd className={LABEL}>{card.got.unit}</dd>
                </div>
              )}
            </dl>
          )}
        </div>
      ) : (
        <div className="p-4">
          <div className="flex items-center gap-3">
            <Cover src={card.cover} />
            <span role="status" aria-live="polite" className="min-w-0 flex-1">
              <span className={cn("block", LABEL)}>{card.head}</span>
              <span className={cn("block", FIRST_RUN_CARD_TITLE)}>{card.title}</span>
              <span className={cn("mt-px block", LABEL)}>{card.line}</span>
            </span>
            {card.running && <Spinner />}
            {card.failed && (
              <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
                {W.card.tryAgain}
              </Button>
            )}
          </div>
          {/* Under the words, full width, as the first run's other cards' buttons (the niche card, the problem card):
              beside them it took the row and wrapped every line (a 390 phone, 2026-12-11). */}
          {card.picks && (
            <Button type="button" variant="primary" size="lg" className="mt-3 w-full" onClick={onPick}>
              {W.card.choose}
            </Button>
          )}
        </div>
      )}
      {upload && (
        <div data-first-run-upload="" className={ROW_TIGHT}>
          <div aria-hidden className="ml-4 h-px bg-border" />
          <button
            type="button"
            onClick={onPick}
            disabled={upload.busy}
            className="flex w-full items-center gap-3 px-4 py-3 text-left disabled:opacity-60"
          >
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-foreground">
              <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-ui font-semibold text-foreground">{W.upload.title}</span>
              <span className={cn("block", LABEL)}>{upload.line}</span>
            </span>
            {upload.busy ? (
              <Spinner size={16} />
            ) : (
              <svg aria-hidden width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="shrink-0 opacity-40">
                <path d="M9 6l6 6-6 6" />
              </svg>
            )}
          </button>
        </div>
      )}
    </section>
  );
}

/** The build could not read the account (thin): another @ or a niche; or it failed on our side: Try again. The status
 *  line under the greeting says which. A niche that found too little (`described`) leads with other words (the
 *  niche card), as its status line asks, then "Add your account instead" (the niche card's own words: they never gave
 *  an @, so not "a different" one); an account that could not be read leads with another @. */
export function ProblemCard({
  problem,
  described = false,
  onOtherHandle,
  onDescribe,
  onRetry,
}: {
  problem: "thin" | "failed";
  /** The build was a niche, not an account. */
  described?: boolean;
  onOtherHandle(): void;
  onDescribe(): void;
  onRetry(): void;
}): React.JSX.Element {
  const otherHandle = { label: described ? W.niche.account : W.problem.otherHandle, onClick: onOtherHandle };
  const describe = { label: W.problem.describe, onClick: onDescribe };
  const [first, second] = described ? [describe, otherHandle] : [otherHandle, describe];
  return (
    <section data-first-run-problem={problem} className={cn(FIRST_RUN_CARD, "flex flex-col gap-2 p-4")}>
      {problem === "failed" ? (
        <Button type="button" variant="primary" size="lg" className="w-full" onClick={onRetry}>
          {W.problem.tryAgain}
        </Button>
      ) : (
        <>
          <Button type="button" variant="primary" size="lg" className="w-full" onClick={first.onClick}>
            {first.label}
          </Button>
          <Button type="button" variant="secondary" size="lg" className="w-full" onClick={second.onClick}>
            {second.label}
          </Button>
        </>
      )}
    </section>
  );
}

/** No account (spec part 2, "No account"): the niche, then "Build my audience" (the described path). */
export function NicheCard({
  ready,
  onGive,
  onAccount,
}: {
  /** The plan is there: a build can be queued. */
  ready: boolean;
  /** Sends the cleaned niche; true when the build was queued (the card then gives way), false to try again. */
  onGive(description: string): Promise<boolean>;
  onAccount(): void;
}): React.JSX.Element {
  const id = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const niche = cleanNiche(text);
  return (
    <form
      noValidate
      // A task: on a phone too short for it and the skills card whole, Home leaves the skills card out (home-screen.tsx).
      data-first-run-task="niche"
      className={cn(FIRST_RUN_CARD, "flex flex-col gap-3 p-4")}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!niche || !ready || busy) return;
        setBusy(true);
        let ok = false;
        try {
          ok = await onGive(niche);
        } finally {
          if (!ok) setBusy(false);
        }
      }}
    >
      <label htmlFor={id} className={FIRST_RUN_CARD_TITLE}>
        {W.niche.title}
      </label>
      <div className={FIELD_BOX}>
        <input
          id={id}
          className={FIELD_INPUT}
          value={text}
          maxLength={NICHE_MAX}
          placeholder={W.niche.placeholder}
          autoComplete="off"
          enterKeyHint="go"
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <Button type="submit" variant="primary" size="lg" className="w-full" disabled={!niche || !ready || busy} aria-busy={busy || undefined}>
        {W.niche.submit}
      </Button>
      <button type="button" onClick={onAccount} className="h-11 text-ui font-[560] text-foreground-secondary underline-offset-4 hover:underline">
        {W.niche.account}
      </button>
    </form>
  );
}
