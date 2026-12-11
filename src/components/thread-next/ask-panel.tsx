"use client";

import { useContext, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useFollowupHandler } from "@/lib/followup-context";
import { AskAnswersContext, answerLines, visibleText, type AskRecord } from "@/lib/thread-next/ask-answers";
import type { AskPickProps, AskUserBlock } from "@/lib/tools/blocks";
import { cn } from "@/lib/utils";

import { CheckIcon } from "./answer-icons";

/**
 * The ask-back panel (Part 2; spec 2026-12-10-router-askback-tools §4): Attila asks, the creator answers in a tap.
 * The reference is Claude's own question panel (owner 2026-12-10: the phone as the Claude iOS app, the desktop
 * as the Claude desktop app). Drawn in a turn as its last part (`partsOf`), in the old look too (`MessageBlocks`).
 *
 * Its state comes from the thread (`AskAnswersContext`, provided by `PersistedThreadStream`):
 *   - open (the thread's newest panel, no question after it): one card at the end of the turn, right above the
 *     field. With 2 or 3 questions a chip per question shows which is up ("1 Platform"); one question shows its
 *     header alone. The question, then a row per option (the whole row is the button: a key badge, the label,
 *     the description under it), then "Other", which opens a one-line field in place. Single choice: a tap
 *     picks and moves on to the next question (on the last it arms Submit). Multi: rows toggle with a check.
 *     Skip (local: the panel says "Skipped", the field takes the cursor, nothing is saved) and Submit (once every
 *     question has a pick or typed text; "Next" while a later question still has none). Keys: 1 to 4 pick (the
 *     next number opens Other), Enter does the primary, Escape skips (in the Other field it closes that field).
 *     The keys work once the panel has the cursor: it takes it as it opens only when nothing else has it.
 *   - answered: one quiet line per question, `<header>: <answer>`.
 *   - neither (a newer message came instead): the question in one quiet line, "Not answered".
 * Submit sends the visible text (`visibleText`) through the thread's one send (`useFollowupHandler`) with the
 * picks as `{ answer: { askId, picks } }`, and tells the thread it was sent (`markSent`), so the panel reads as
 * answered before the reload stores the row.
 *
 * Built from the field's parts (`thread-field.tsx`: the solid card, radius 16, padding 12, its ring and fall) and
 * the menu's rows (`more-sheet.tsx`: label 15 / 560 over a 13 secondary line, hover and lit tints). Ink only where
 * a choice is made (the picked key, a check) and on Submit. No accent, no glass.
 */

/** One question's answer while it is being given: the options picked, and the typed text (`null`: Other closed). */
interface Draft {
  options: number[];
  other: string | null;
}

const hasAnswer = (d: Draft) => d.options.length > 0 || !!d.other?.trim();

/** The field's card (thread-field.tsx `CARD`, its desktop values): solid on every width, no glass. The old look has
 *  no `--shadow-field`, so it falls back to the hairline. */
const CARD =
  "rounded-3xl bg-float p-3 text-foreground shadow-[var(--shadow-field,0_0_0_1px_var(--color-border))] outline-none " +
  // Enters once: a 150 ms fade and an 8 px rise; nothing under reduced motion.
  "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-150 " +
  // Scrolled into view above the field, which floats over the thread's foot.
  "scroll-mb-[calc(var(--field-reserve,0px)+16px)]";

/** A question's chip (the card `Chip`'s shape, a step smaller to sit in the card). */
const CHIP =
  "tap-44 inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-meta font-[560] leading-none transition-colors duration-150";

/** A row (more-sheet.tsx `Row`): the whole row is the button, 44 at least. */
const ROW = "flex min-h-11 w-full items-start gap-3 rounded-lg px-1.5 py-2.5 text-left transition-colors duration-150";

/* Dark: on the lit row (white 15%) over the card's lighter fill, secondary text falls under 4.5:1; the quiet words
   go to full strength there, as the menu's lit row does (more-sheet.tsx `LIT_QUIET`). */
const LIT_QUIET = "dark:text-foreground";

/** The quiet line a panel leaves in the turn once it is not open. */
const QUIET = "text-meta text-foreground-secondary text-pretty";

export function AskPanel({ block }: { block: AskUserBlock }) {
  const answers = useContext(AskAnswersContext);
  const [sent, setSent] = useState<AskRecord | null>(null);
  const [skipped, setSkipped] = useState(false);
  const { askId, questions } = block.props;
  const record = answers?.answered.get(askId) ?? sent;

  if (record) {
    return (
      <div data-part="ask-panel" data-state="answered" className="flex flex-col gap-0.5">
        {answerLines(block, record).map((line, i) => (
          <p key={i} className={QUIET}>
            {line}
          </p>
        ))}
      </div>
    );
  }
  if (skipped || answers?.openAskId !== askId) {
    return (
      <div data-part="ask-panel" data-state={skipped ? "skipped" : "unanswered"}>
        <p className={QUIET}>
          {questions[0]!.question}
          <span aria-hidden> · </span>
          {skipped ? "Skipped" : "Not answered"}
        </p>
      </div>
    );
  }
  return (
    <OpenPanel
      block={block}
      onSent={(r) => {
        setSent(r);
        answers?.markSent?.(askId, r);
      }}
      onRefused={() => {
        setSent(null);
        answers?.unmarkSent?.(askId);
      }}
      onSkip={() => setSkipped(true)}
    />
  );
}

/** The field the thread's send reads, for the cursor after Skip (the new look's, else the old composer's). */
function focusComposer() {
  const field =
    document.querySelector<HTMLTextAreaElement>('[data-testid="thread-field"] textarea') ??
    document.querySelector<HTMLTextAreaElement>("form textarea");
  field?.focus();
}

/** May the panel take the cursor as it opens? Only when nothing has it: never from the thread's field or any other
 *  control, empty or not (typed keys would land in the panel: "1" and Enter would send an answer). */
function mayTakeFocus(): boolean {
  const el = document.activeElement;
  return !el || el === document.body;
}

function OpenPanel({
  block,
  onSent,
  onRefused,
  onSkip,
}: {
  block: AskUserBlock;
  onSent: (record: AskRecord) => void;
  /** The send was refused before anything was saved (the weekly meter): answerable again. */
  onRefused: () => void;
  onSkip: () => void;
}) {
  const send = useFollowupHandler();
  const { askId, questions } = block.props;
  const [drafts, setDrafts] = useState<Draft[]>(() => questions.map(() => ({ options: [], other: null })));
  const [at, setAt] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const otherRef = useRef<HTMLInputElement>(null);
  const sentRef = useRef(false);
  // What the next render should put the cursor on: the question (after moving on) or the Other field.
  const focusNext = useRef<"group" | "other" | null>(null);
  const id = useId();

  const q = questions[at]!;
  const draft = drafts[at]!;
  const several = questions.length > 1;
  const ready = drafts.every(hasAnswer);
  // "Next" while a question still has no answer (several questions): it goes to the first one after this.
  const primaryLabel = several && !ready ? "Next" : "Submit";
  const primaryOn = ready ? !!send : several && hasAnswer(draft);

  // Opened: in view above the field; the cursor on the question only when nothing has it (`mayTakeFocus`).
  useEffect(() => {
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cardRef.current?.scrollIntoView?.({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    if (mayTakeFocus()) groupRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === "group") groupRef.current?.focus({ preventScroll: true });
    else if (target === "other") otherRef.current?.focus({ preventScroll: true });
  });

  const setDraft = (next: Draft) => setDrafts((all) => all.map((d, i) => (i === at ? next : d)));

  const pick = (option: number) => {
    if (q.multi) {
      const options = draft.options.includes(option) ? draft.options.filter((o) => o !== option) : [...draft.options, option];
      setDraft({ ...draft, options: options.sort((a, b) => a - b) });
      return;
    }
    setDraft({ options: [option], other: null });
    if (at < questions.length - 1) {
      setAt(at + 1);
      focusNext.current = "group";
    }
  };

  const openOther = () => {
    setDraft(q.multi ? { ...draft, other: draft.other ?? "" } : { options: [], other: draft.other ?? "" });
    focusNext.current = "other";
  };

  const go = (index: number) => {
    setAt(index);
    focusNext.current = "group";
  };

  // Called by `primary` once every question has an answer.
  const submit = () => {
    if (!send || sentRef.current) return;
    sentRef.current = true;
    const picks: AskPickProps[] = drafts.map((d, q) => {
      const other = d.other?.trim();
      return { q, options: d.options, ...(other ? { other } : {}) };
    });
    const text = visibleText(block, picks);
    onSent({ text, picks });
    void Promise.resolve(send(text, undefined, { answer: { askId, picks } })).then((outcome) => {
      if (outcome === "refused") onRefused();
    });
  };

  const primary = () => {
    if (!primaryOn) return;
    if (ready) return submit();
    // The first question after this one with no answer yet.
    for (let k = 1; k <= questions.length; k++) {
      const i = (at + k) % questions.length;
      if (!hasAnswer(drafts[i]!)) return go(i);
    }
  };

  const skip = () => {
    onSkip();
    focusComposer();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // An input method's key (a candidate list's Escape, the Enter that ends a composition), as user-turn.tsx.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    const target = e.target as HTMLElement;
    const inOther = target === otherRef.current;
    if (e.key === "Escape") {
      e.preventDefault();
      // In the Other field, Escape closes that field (the panel and its other picks stay); anywhere else it skips.
      if (inOther) {
        setDraft({ ...draft, other: null });
        focusNext.current = "group";
      } else skip();
      return;
    }
    // In the Other field every other key is text, but Enter does the primary.
    if (inOther) {
      if (e.key === "Enter") {
        e.preventDefault();
        primary();
      }
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[1-9]$/.test(e.key)) {
      const n = Number(e.key) - 1;
      if (n < q.options.length) {
        e.preventDefault();
        pick(n);
      } else if (n === q.options.length) {
        e.preventDefault();
        openOther();
      }
      return;
    }
    // On a button, Enter presses that button; anywhere else in the card it is the primary.
    if (e.key === "Enter" && !target.closest("button")) {
      e.preventDefault();
      primary();
    }
  };

  const qId = `${id}-q${at}`;
  return (
    <div ref={cardRef} data-part="ask-panel" data-state="open" className={CARD} onKeyDown={onKeyDown}>
      <div className="flex flex-wrap gap-1.5 pb-2.5">
        {several ? (
          questions.map((question, i) => (
            <button
              key={i}
              type="button"
              aria-current={i === at ? "step" : undefined}
              onClick={() => go(i)}
              className={cn(
                CHIP,
                i === at
                  ? "bg-active text-foreground"
                  : cn("hover:bg-hover hover:text-foreground", hasAnswer(drafts[i]!) ? "text-foreground" : "text-foreground-secondary"),
              )}
            >
              <span className="tabular-nums">{i + 1}</span> {question.header}
            </button>
          ))
        ) : (
          <span className={cn(CHIP, "bg-surface-sunken text-foreground-secondary")}>{q.header}</span>
        )}
      </div>

      {/* Takes the cursor (tabIndex -1, never in the tab order) as the panel opens and as a question changes, so the
          keys work and the new question is read; it draws no ring of its own (`!`: the app's `:focus-visible` rule is
          unlayered and would draw one round the whole list). Each row keeps its ring. */}
      <div ref={groupRef} role="group" aria-labelledby={qId} tabIndex={-1} className="outline-none!">
        <p id={qId} className="px-1.5 pb-2 text-ui font-[560] text-foreground text-pretty">
          {q.question}
        </p>
        <div className="flex flex-col gap-0.5">
          {q.options.map((o, i) => {
            const on = draft.options.includes(i);
            const rowId = `${id}-q${at}-o${i}`;
            return (
              <button
                key={rowId}
                type="button"
                aria-pressed={on}
                aria-labelledby={`${rowId}-l`}
                aria-describedby={o.description ? `${rowId}-d` : undefined}
                onClick={() => pick(i)}
                className={cn(ROW, on ? "bg-active" : "hover:bg-hover")}
              >
                <Key n={i + 1} lit={on && !q.multi} />
                <span className="min-w-0 flex-1">
                  <span id={`${rowId}-l`} className="block text-ui font-medium leading-6 text-foreground">
                    {o.label}
                  </span>
                  {o.description ? (
                    <span id={`${rowId}-d`} className={cn("block text-meta text-foreground-secondary", on && LIT_QUIET)}>
                      {o.description}
                    </span>
                  ) : null}
                </span>
                {q.multi && <Check on={on} />}
              </button>
            );
          })}
          {draft.other === null ? (
            <button
              type="button"
              aria-pressed={false}
              onClick={openOther}
              className={cn(ROW, "hover:bg-hover")}
            >
              <Key n={q.options.length + 1} lit={false} />
              <span className="min-w-0 flex-1 text-ui font-medium leading-6 text-foreground">Other</span>
              {q.multi && <Check on={false} />}
            </button>
          ) : (
            <div className={cn(ROW, "items-center bg-active")}>
              <Key n={q.options.length + 1} lit={!q.multi} />
              <input
                ref={otherRef}
                type="text"
                aria-label="Other answer"
                placeholder="Type your answer"
                maxLength={500}
                value={draft.other}
                onChange={(e) => setDraft({ ...draft, other: e.target.value })}
                // 16 on the phone: iOS zooms the page into a field set smaller (as user-turn.tsx's edit box).
                className="min-w-0 flex-1 bg-transparent text-title leading-6 text-foreground outline-none placeholder:text-foreground-secondary md:text-ui"
              />
              {q.multi && <Check on={!!draft.other.trim()} />}
            </div>
          )}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-end gap-2">
        <Button variant="ghost" size="sm" className="tap-44" onClick={skip}>
          Skip
        </Button>
        <Button variant="primary" size="sm" className="tap-44" disabled={!primaryOn} onClick={primary}>
          {primaryLabel}
        </Button>
      </div>
    </div>
  );
}

/** The number key a row answers to: a small square in the tint, in ink once that row is the pick. */
function Key({ n, lit }: { n: number; lit: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-sm text-label font-[560] leading-none tabular-nums transition-colors duration-150",
        lit ? "bg-action text-action-foreground" : "bg-surface-sunken text-foreground-secondary",
      )}
    >
      {n}
    </span>
  );
}

/** A multi-choice row's check: an empty square with the hover hairline, in ink with a check once picked. */
function Check({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-sm transition-colors duration-150",
        on ? "bg-action text-action-foreground" : "shadow-[inset_0_0_0_1.5px_var(--color-border-hover)]",
      )}
    >
      {on && <CheckIcon size={13} strokeWidth={2.6} />}
    </span>
  );
}
