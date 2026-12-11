"use client";

import { Fragment } from "react";
import { PROSE, keepHyphens } from "@/components/thread-next/answer-card";
import { AnswerSheet } from "@/components/thread-next/answer-sheet";
import { FILM_TITLE } from "@/components/thread-next/film-sheet";
import { QuietCopyButton, useCopyText } from "@/components/thread-next/sheet-actions";
import type { RemixPageModel } from "@/lib/remix/page-model";
import { cn } from "@/lib/utils";

/**
 * "Film it": the shoot plan in the app's own sheet (task 6 addendum §8; `AnswerSheet`: from the bottom on a phone,
 * a dialog from 768), titled as the chat's "How to film it", with the heading and section of that sheet's "The shoot"
 * (`film-sheet.tsx`; its parts are not exported, so their classes are copied here). The rows are the card's plan,
 * Setup, Shots, On screen and Edit, the empty ones left out; a version with no plan lists each beat's shot instead
 * (a merged beat's shots one per line). Beside the heading, the app's quiet Copy (as the chat's sheet has "Copy plan")
 * takes the whole version as plain text (`remixVersionText`): each beat's line, on-screen text and shots, then the shoot.
 *
 * The rows read as the page's own (controller ruling 2026-12-11: the page's type rules win over the chat sheet's look):
 * names 13 in the page's one grey, as the rows' "@tom / You / Shot"; values 15 in ink; no third grey.
 */

/** `film-sheet.tsx`'s `Section` (hairline, name), copied. */
const SECTION = "border-t border-border px-0.5 py-3 first:border-t-0 first:pt-2";
const SECTION_NAME = "text-meta font-[620] leading-[18px] text-foreground-secondary";
/** The name column, 76: "On screen" whole at 13 (about 60) on one line, beside a value that starts on the same baseline. */
const FACTS = "grid grid-cols-[4.75rem_minmax(0,1fr)] items-baseline gap-x-2.5 gap-y-2 md:gap-x-3";
const FACT_NAME = "whitespace-nowrap text-meta text-foreground-secondary";
const FACT_TEXT = cn("min-w-0 whitespace-pre-line text-pretty text-ui text-foreground", PROSE);

export type ShootRow = readonly [name: string, text: string];

/** The plan's rows for this version: the card's plan, else each beat's shot ("Hook", its shot); none: [] (no sheet). */
export function shootRows(model: RemixPageModel): ShootRow[] {
  const plan = model.production;
  const rows: [string, string | null][] = plan
    ? [["Setup", plan.setup], ["Shots", plan.shots], ["On screen", plan.onScreenText], ["Edit", plan.edit]]
    : model.beats.map((beat) => [beat.name, beat.shot]);
  return rows.flatMap(([name, text]) => (text ? [[name, text] as const] : []));
}

export function FilmItSheet({
  rows,
  text,
  open,
  onOpenChange,
  returnFocus,
}: {
  rows: readonly ShootRow[];
  /** This version as plain text, for Copy. */
  text: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The Film it button: the sheet is not opened by a Radix trigger, so it hands the focus back itself. */
  returnFocus: HTMLElement | null;
}) {
  const { copied, copy } = useCopyText(text);
  return (
    <AnswerSheet
      open={open}
      onOpenChange={onOpenChange}
      title={FILM_TITLE}
      returnFocus={returnFocus}
      headingAside={<QuietCopyButton label="Copy" copied={copied} onCopy={copy} />}
    >
      <div className={cn("mt-1", PROSE)}>
        <section data-sheet="film-plan" className={SECTION}>
          <h3 className={SECTION_NAME}>The shoot</h3>
          <dl className={cn(FACTS, "mt-2")}>
            {rows.map(([name, text], i) => (
              <Fragment key={i}>
                <dt className={FACT_NAME}>{name}</dt>
                <dd className={FACT_TEXT}>{keepHyphens(text)}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      </div>
    </AnswerSheet>
  );
}
