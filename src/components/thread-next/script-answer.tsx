"use client";

import { useId, useRef, useState } from "react";

import { IconButton } from "@/components/ui/icon-button";
import type { ScriptCardBlock } from "@/lib/tools/blocks";
import { beatName } from "@/lib/thread-next/beat-name";
import { clockLabel, timingEnd, timingStart } from "@/lib/thread-next/beat-timing";
import { filmNotesOf } from "@/lib/thread-next/film-notes";
import { afterRows, landStyle, rowLand } from "@/lib/thread-next/landing";
import { cn } from "@/lib/utils";

import { AnswerCard, AnswerFoot, AnswerPrimary, CardHeader, PROSE, keepHyphens } from "./answer-card";
import type { GaugeState } from "./answer-gauge";
import { CheckIcon, CopyIcon, UploadIcon } from "./answer-icons";
import { ChevronIcon } from "./field-icons";
import { WithFilmButton } from "./film-button";
import { FILM_TITLE, FilmSheet } from "./film-sheet";
import { useLandedNews } from "./landed-news";
import { useCopyText } from "./sheet-actions";
import { useAdoptDetail } from "./side-panel";
import { SourceStrip } from "./source-strip";
import { TestStatus } from "./test-status";
import { NO_RING, useFocusHold } from "./use-focus-hold";

/** The script as plain text: each beat's words, a blank line between beats, no times. */
export function scriptText(beats: readonly { content: string }[]): string {
  return beats
    .map((beat) => beat.content.trim())
    .filter((content) => content.length > 0)
    .join("\n\n");
}

/** "Format · topic" under the header: either alone when the other is missing, null when both are. */
export function scriptMeta(props: { format?: string | null; topic?: string | null }): string | null {
  const parts = [props.format, props.topic].map((part) => part?.trim() ?? "").filter((part) => part.length > 0);
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** The place of a script's last part in a landing: its button, after the last staggered beat. */
export function scriptLastLand(beatCount: number): number {
  return afterRows(beatCount);
}

/**
 * The script card (spec §4.3; drawing `.scratch/next-look/part3/answers/answers.html`, `axScript`,
 * `.tq-beat`, `.ax-b0`, `.ax-slot`): one card, the beats on a time rail.
 *
 * - Header "Script" and, when the last beat's timing has an end, the total ("0:24"), then Copy: the
 *   whole script as plain text, a blank line between beats, no times (`scriptText`). The script is
 *   what the creator takes away; without Copy the only way out was selecting it by hand (review
 *   2026-11-23). The icon is a check for a moment after, and "Copied" is announced.
 * - A beat: its start ("0:03") when its timing parses, else no time; the rail; its name (thread depth
 *   §3.1, `beatName`: the label as sent, "CTA" written "Call to action", an empty one draws nothing);
 *   its `content`. Copy takes the words only.
 * - Under the opening beat its test (`TestStatus`, spec 2026-12-07 §2.4): the pill "Test the opening",
 *   "Waiting", "Testing" over its bar, then the number as a chip and "would stop to watch" — one link to
 *   its result page once the thread and its key are known (a script has no sheet); after a failure
 *   "Couldn't test" and the pill again. The text it tests is `openingBeatSeed`, else the first beat's
 *   content. One 40-tall box in every state, so the beats below never jump. What lands there is said
 *   once in the card's own polite region ("The opening: 41% would stop to watch", "The opening: couldn't
 *   test"; `useLandedNews`), silent on the first render. The pill leaves as its test starts: focus goes
 *   to the box, which stays (`useFocusHold`, final review F1; no ring: a place, not a control).
 * - The one primary "Add your take" (upload icon, free, the arrow). Under it, only when the script
 *   has a beat with a filming cue or a shoot plan (`filmNotesOf`), the quiet "How to film it" (thread
 *   depth §3.2, `WithFilmButton`, shared with the remix card): it opens the look's sheet
 *   (`FilmSheet`), which hands the focus back to it on close.
 * - Under the header (loading audit, card gaps, 2026-12-06): the script's format and topic, "Format · topic",
 *   and, when it was built on a real video, the compact source strip (`SourceStrip`, cover 32 × 44), which
 *   opens the video's in-app preview. Every recent script carries both words; about half a proof.
 * - "Why each beat works" (quiet, under the beats, only when a beat has its reason): opens, in place, each
 *   beat's `retentionMarker` under its words, the writer's reason that beat holds attention (craft words,
 *   not a score). Shut by default: the reasons run about 226 characters each, and the script is the words.
 * - In a landing (thread feel §4.3, `[data-thread-landing] .land`): the beats come in one after another,
 *   then the button (with "How to film it"). The card itself takes its height at once.
 *
 * Geometry as drawn: rows 2 / 2 on a 28 · 3 · 1fr grid 10 apart; the time 12 / 21 in the muted ink
 * 6 down; the rail 3 wide on 13% of the ink; the text 15 / 21, 6 above and 8 under (the opening's
 * 2 under, then the 40 slot and 4). A named beat: the name 12 / 16 at 640 in the secondary ink takes
 * the 6 above and has 1 under, so it is 17 taller. "How to film it": see `WithFilmButton`. The
 * header's "Script" 14 / 640 in ink (`.tq-h b`).
 */
export function ScriptAnswer({
  block,
  opener,
  onAddTake,
  save,
}: {
  block: ScriptCardBlock;
  /** The opening's test (spec 2026-12-07 §2.4): its state, whether its last run failed, and `href`, its result page once tested and its key is known. */
  opener: { state: GaugeState; failed?: boolean; onSimulate?: () => void; href?: string | null };
  onAddTake?: () => void;
  /** The quiet Save (`CardSave`, type "script"), after Copy; none: no Save is drawn. */
  save?: React.ReactNode;
}) {
  const { beats, openingBeatSeed } = block.props;
  const meta = scriptMeta(block.props);
  // The video it was built on, as the overview's strip draws it, compact (spec §2.4).
  const source = block.props.proof?.handle?.trim() ? block.props.proof : null;
  const failed = opener.failed ?? false;
  // The opening's box takes focus when the pressed pill leaves with its test.
  const hold = useFocusHold();
  const openingBox = useRef<HTMLDivElement>(null);
  const onSimulate = opener.onSimulate;
  const testOpening = onSimulate
    ? () => {
        hold(() => openingBox.current);
        onSimulate();
      }
    : undefined;
  // What lands under the opening, said once in the card's own region (silent on the first render).
  const news = useLandedNews(opener.state, failed, "The opening");
  const hasWhy = beats.some((beat) => beat.retentionMarker.trim().length > 0);
  const [why, setWhy] = useState(false);
  const whyId = useId();
  const last = beats[beats.length - 1];
  const end = last ? timingEnd(last.timing) : null;
  const openingText = openingBeatSeed || beats[0]?.content || "";
  const text = scriptText(beats);
  const { copied, copy } = useCopyText(text);
  // "How to film it": what its sheet holds (none: no button), whether it is open (null until the first
  // press), and the button it hands the focus back to.
  const notes = filmNotesOf(block.props);
  const [film, setFilm] = useState<boolean | null>(null);
  const [filmButton, setFilmButton] = useState<HTMLButtonElement | null>(null);
  // Desktop side panel (owner 2026-12-10): this card's copy after the fold opens its "How to film it" again
  // when the panel was showing it (`useAdoptDetail`).
  useAdoptDetail(notes ? [FILM_TITLE] : [], () => setFilm(true));
  const primary = (
    <AnswerPrimary icon={<UploadIcon size={20} aria-hidden className="shrink-0" />} label="Add your take" onClick={onAddTake} trailingArrow />
  );

  return (
    <AnswerCard>
      <CardHeader
        left={<b className="block text-reading font-[640] leading-[21px] text-foreground">Script</b>}
        right={
          <span className="flex items-center gap-1.5">
            {end !== null ? clockLabel(end) : null}
            {text.length > 0 && (
              <>
                {/* 32 on a 21 line: the negative margins keep the header's height as drawn. */}
                <IconButton surface="quiet" aria-label="Copy script" onClick={copy} className={cn("-my-1.5 h-8 w-8", !save && "-mr-1.5")}>
                  {copied ? <CheckIcon aria-hidden data-part="copied-mark" /> : <CopyIcon aria-hidden />}
                </IconButton>
                <span role="status" className="sr-only">
                  {copied ? "Copied" : ""}
                </span>
              </>
            )}
            {save && <span className="-my-1.5 -mr-1.5 flex">{save}</span>}
          </span>
        }
      />
      {(meta || source) && (
        // The words inset 2, as the header's; the strip at the card's width, as the beats' dividers and
        // "Add your take" (final review V5). The pull-up under the header is the meta line's: drawn whenever
        // the line is, with a strip under it or not; over a strip alone it left ~7 above it and ~21 under.
        <div data-part="script-meta" className={cn("pb-2.5", meta && "-mt-1")}>
          {meta && <p className="px-0.5 text-meta leading-[18px] text-foreground-secondary">{keepHyphens(meta)}</p>}
          {source && <SourceStrip proof={source} compact className={cn(meta && "mt-2")} />}
        </div>
      )}
      <ol id={whyId} className="m-0 list-none p-0">
        {beats.map((beat, i) => {
          const start = timingStart(beat.timing);
          const name = beatName(beat.label);
          const reason = beat.retentionMarker.trim();
          return (
            <li key={i} data-part="beat" className="land grid grid-cols-[28px_3px_minmax(0,1fr)] gap-x-2.5 p-0.5" style={landStyle(rowLand(i))}>
              <span data-part="time" className="pt-1.5 text-label leading-[21px] text-foreground-muted tabular-nums">
                {start !== null ? clockLabel(start) : ""}
              </span>
              <i aria-hidden className="block rounded-full bg-foreground/13" />
              <div className={cn("min-w-0", PROSE)}>
                {/* The 6 above the words moves above the name, so a named beat is 17 taller (16 + 1). */}
                {name && (
                  <p data-part="beat-name" className="pb-px pt-1.5 text-label font-[640] leading-4 text-foreground-secondary">
                    {name}
                  </p>
                )}
                <p className={cn("text-pretty text-ui leading-[21px] text-foreground", i === 0 || (why && reason) ? "pb-0.5" : "pb-2", !name && "pt-1.5")}>
                  {keepHyphens(beat.content)}
                </p>
                {why && reason && (
                  <p data-part="beat-why" className={cn("text-pretty text-meta leading-[18px] text-foreground-secondary", i === 0 ? "pb-1.5" : "pb-2")}>
                    {keepHyphens(reason)}
                  </p>
                )}
                {i === 0 && (
                  // One 40-tall box in every state (pill, Waiting, Testing, the number), so the beat
                  // below never jumps as the test moves on.
                  <div ref={openingBox} data-part="opening-test" tabIndex={-1} style={NO_RING} className="mb-1 flex h-10 items-center">
                    <TestStatus
                      variant="slot"
                      state={opener.state}
                      failed={failed}
                      text={openingText}
                      label="Test the opening"
                      onTest={testOpening}
                      href={opener.href ?? null}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {/* Mounted in every state, so a change is heard: the opening's number as it lands, or its failure
          (`useLandedNews`); never what was already there when the card was drawn. */}
      <p aria-live="polite" aria-atomic="true" data-part="opening-news" className="sr-only">
        {news}
      </p>
      {hasWhy && (
        // As the fallback card's "Show all": a hairline row, its chevron turning up when open.
        <div className="mt-1 border-t border-border">
          <button
            type="button"
            data-part="why-toggle"
            aria-expanded={why}
            aria-controls={whyId}
            onClick={() => setWhy((open) => !open)}
            className="flex h-[45px] w-full cursor-pointer items-center justify-between rounded-xl px-0.5 text-reading font-[620] text-foreground"
          >
            <span>{why ? "Hide why each beat works" : "Why each beat works"}</span>
            <ChevronIcon
              size={15}
              strokeWidth={2.1}
              aria-hidden
              className={cn("shrink-0 text-foreground-muted motion-safe:transition-transform motion-safe:duration-150", why && "-rotate-90")}
            />
          </button>
        </div>
      )}
      {/* A plain block: the footer's own top margin still sits between the beats and the button. The
          quiet "How to film it" comes in with it, as filmed. */}
      <div className="land" style={landStyle(scriptLastLand(beats.length))}>
        <AnswerFoot>
          {notes ? <WithFilmButton primary={primary} expanded={film === true} onOpen={() => setFilm(true)} buttonRef={setFilmButton} /> : primary}
        </AnswerFoot>
      </div>
      {/* Mounted from the first press on, so it can animate closed; a card never pressed carries none. */}
      {notes && film !== null && <FilmSheet notes={notes} open={film} onOpenChange={setFilm} returnFocus={filmButton} />}
    </AnswerCard>
  );
}
