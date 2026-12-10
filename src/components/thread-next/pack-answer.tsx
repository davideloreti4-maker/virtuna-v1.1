"use client";

import { Fragment, useId, useRef, useState } from "react";

import { useCoverSource } from "@/lib/covers/use-cover-source";
import { afterRows, landStyle, rowLand } from "@/lib/thread-next/landing";
import { leadOf } from "@/lib/thread-next/pack-lead";
import type { RowProof } from "@/lib/thread-next/row-proof";
import type { HookProof } from "@/lib/tools/blocks";
import { cn } from "@/lib/utils";

import { AnswerCard, AnswerFoot, AnswerPrimary, CardHeader, PROSE, keepHyphens } from "./answer-card";
import { PulseGlyph, clipName, stopWords, type GaugeState } from "./answer-gauge";
import { DocIcon } from "./field-icons";
import { SourceStrip } from "./source-strip";
import { TestStatus } from "./test-status";
import { NO_RING, useFocusHold } from "./use-focus-hold";

/**
 * The hook pack and the idea pack — the overview (skills UI, spec 2026-12-07 §2.1; owner 2026-12-07:
 * "not up to standard of a billion dollar company").
 *
 * - The header first, as every skill card opens (the script's "Script", the remix's "Remix"; design pass
 *   2026-12-10): "5 hooks" / "4 ideas" in the ink (`packHeader`). It never swaps for the numbers' meaning and
 *   names no scale: each number says it. Then the source strip (`SourceStrip`), when the run was built on one
 *   proven video (`source`, read by `runSourceOf`: every item on the same row), and the rows under it with no
 *   hairline over the first (the strip's own box ends it). It used to be the strip first and "5 hooks on its
 *   shape" after it, the one card that opened on something other than its name.
 * - Rows, numbered (the line under the pack and "Script hook 3" name rows by number): the number, the
 *   text (a hook's line; an idea's title and its grey line; on an old pack a hook's own video under its
 *   line, `rowProofOf`, never under a strip), and the status slot (`TestStatus`): the Test pill, Waiting,
 *   Testing over its bar, the number as a chip with "Best" / "Ahead" over the leader's (`leadOf`), and
 *   after a failure the pill again with "Couldn't test" under the text. With `onOpen` the text is ONE
 *   button ("Open: <text>", a dialog's opener) whose `::after` covers the row, described by its place
 *   first ("Hook 2", the words the live region and the footer use; the drawn number is hidden), then by the
 *   lines its name leaves out and by its status once it has one ("Hook 2, 41% would stop to watch": the
 *   chip is not focusable, so a keyboard reaches the number through the row); the slot is its sibling
 *   above that layer, never inside it, and passes every tap but the pill's through to the row. A row is
 *   never a link: the result is in its sheet, one tap away.
 * - The slot is one fixed box (as tall as the pill, at least as wide as it), so a row does not jump as
 *   its state moves from the pill to Waiting, Testing and the number. The row's number sits with its text
 *   (aligned with the first line), and the two are centred against the slot.
 * - The footer, full width at every size: "Test all N on your audience" (N not tested) or "Test the
 *   rest"; while a queue runs, "Testing 2 of 5" over the progress bar ("Testing" for one), in a box as
 *   tall as the primary, so the card does not jump; once every row has a number, "Script the best" or
 *   "Script hook K" / "Script idea K". A row running or waiting outside
 *   a queue leaves the card without a primary until it lands.
 * - One polite live region for the card says a result as it lands ("Hook 2: 41% would stop to watch") and
 *   a test that failed ("Hook 2: couldn't test"); never what was already there when the card was drawn.
 * - In a landing (thread feel §4.3): the rows come in one after another, then the footer's row, one
 *   element whatever it holds. The strip and the header come with the card, at once.
 * - A press that starts a test takes its control away; focus does not fall to the page with it
 *   (`useFocusHold`, final review F1): a row's pill hands it to that row's button (described by "Hook 2,
 *   Waiting"), "Test all" to the footer's place, which stays whatever it holds (no ring: a place, not a
 *   control). A press the queue refuses keeps its control, and focus on it.
 *
 * Retired here: the gauge as a button, the done gauge as a hidden link, the pulse glyph on rows.
 */

export interface PackRow {
  /** The row's seal key (a hook's line, an idea's title): what `onSimulate` receives. */
  key: string;
  /** A hook's line, or an idea's title. */
  text: string;
  /** An idea's one grey line. */
  sub?: string | null;
  state: GaugeState;
  /** Its last test failed: billed or not, there is no number. */
  failed?: boolean;
  /** A hook's own proven video (`rowProofOf`), drawn under its line only on a pack with no run source. */
  proof?: RowProof | null;
  /** A hook's place in the writer's ranking (1 is its first choice), for the line under the pack; not drawn on the row. */
  rank?: number;
  /** A hook's plain reason as the writer gave it (Attila's pick), for the line under the pack; not drawn on the row. */
  why?: string | null;
}

/** The place of a pack's last part in a landing: its button's row, after the last staggered row. */
export function packLastLand(rowCount: number): number {
  return afterRows(rowCount);
}

/** A queue in flight: `done` runs finished of `total`. The label counts the run in flight. */
export interface PackQueue {
  done: number;
  total: number;
}

/** The pack's header: the rows counted, "5 hooks", "1 idea". */
export function packHeader(kind: "hook" | "idea", count: number): string {
  return `${count} ${kind}${count === 1 ? "" : "s"}`;
}

/**
 * A row's place in words: "Hook 2", "Idea 2". The live region says it and the footer's "Script hook 3"
 * counts by it; the drawn number is hidden, so a row's button is described by these words first.
 */
function rowWordsOf(kind: "hook" | "idea", index: number): string {
  return `${kind === "hook" ? "Hook" : "Idea"} ${index + 1}`;
}

/**
 * A row's status in words, for its button's description once the slot says something: "Waiting",
 * "Testing", "45% would stop to watch" ("Best: 45% would stop to watch" with the leader's tag).
 * Null for the pill: it is a control with a name of its own.
 */
function statusWordsOf(state: GaugeState, tag: string | null): string | null {
  if (state.kind === "done") return tag ? `${tag}: ${stopWords(state.value)}` : stopWords(state.value);
  if (state.kind === "running") return "Testing";
  if (state.kind === "waiting") return "Waiting";
  return null;
}

/** A row's status as the live region compares it: its number, a failure, or the state it is in. */
function statusOf(row: PackRow): string {
  if (row.state.kind === "done") return `done:${Math.round(row.state.value)}`;
  if (row.failed) return "failed";
  return row.state.kind;
}

/**
 * What changed between two reads of the rows, in words: each number that landed and each test that
 * failed ("Hook 2: 41% would stop to watch"); "" when a new test was asked for and nothing landed (the
 * region is cleared, so the same words can be said again); null when there is nothing to say. The
 * queue moving on (waiting → running) is neither.
 */
function newsOf(kind: "hook" | "idea", before: readonly string[], now: readonly string[]): string | null {
  const said: string[] = [];
  let asked = false;
  now.forEach((is, i) => {
    const was = before[i];
    // A row not there before (a pack still arriving) is not news.
    if (was === undefined || was === is) return;
    if (is.startsWith("done:")) said.push(`${rowWordsOf(kind, i)}: ${stopWords(Number(is.slice("done:".length)))}`);
    else if (is === "failed") said.push(`${rowWordsOf(kind, i)}: couldn't test`);
    else if ((is === "waiting" || is === "running") && was !== "waiting" && was !== "running") asked = true;
  });
  if (said.length > 0) return said.join(". ");
  return asked ? "" : null;
}

/**
 * The card's live words: compared with the last render's (state kept, not an effect: React's "adjust
 * state when a prop changes"), so the first render, rows already done or not, says nothing.
 */
function useLandedNews(kind: "hook" | "idea", rows: readonly PackRow[]): string {
  const signature = rows.map(statusOf).join("|");
  const [last, setLast] = useState(signature);
  const [news, setNews] = useState("");
  if (signature !== last) {
    setLast(signature);
    const said = newsOf(kind, last.split("|"), signature.split("|"));
    if (said !== null) setNews(said);
  }
  return news;
}

/**
 * The progress line in the primary's place: in the same footer row, in a box as tall as the primary (the
 * primary's next-look height, button.tsx `lg`), the bar and its words centred in it, so the card keeps one
 * height as a batch begins and ends (final review V3).
 */
function ProgressLine({ queue }: { queue: PackQueue }) {
  const total = Math.max(1, queue.total);
  const current = Math.min(queue.done + 1, total);
  // The run in flight counts half, as drawn: one of three done and the second running is 50%.
  const share = Math.max(0, Math.min(1, (queue.done + 0.5) / total));
  // One test alone says what it does; a batch counts.
  const text = total > 1 ? `Testing ${current} of ${total}` : "Testing";
  return (
    <div className="flex min-h-[50px] items-center gap-3 px-0.5">
      <div
        role="progressbar"
        aria-label="Testing"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={queue.done}
        aria-valuetext={text}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-gauge-track"
      >
        <div className="h-full rounded-full bg-foreground" style={{ width: `${(share * 100).toFixed(2)}%` }} />
      </div>
      <span aria-hidden className="text-meta font-semibold leading-[21px] text-foreground-secondary tabular-nums">
        {text}
      </span>
    </div>
  );
}

/**
 * The proven video's cover on a row (16 by 22): a plain `img`, so a stored address that has expired
 * draws no broken picture; at this size it draws no picture at all, and the words stay.
 */
export function RowCover({ src }: { src: string }) {
  // Its small copy first, then the original (`useCoverSource`).
  const { src: shown, onError, readEarlyError } = useCoverSource(src, { thumb: true });
  if (!shown) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a stored cover address (it can expire); next/image has nothing to optimise
    <img src={shown} alt="" onError={onError} ref={readEarlyError} className="block h-[22px] w-4 shrink-0 rounded-xs bg-surface-sunken object-cover" />
  );
}

/** A row's words: a hook's line (and, on an old pack, the video it is built on), or an idea's title and
 *  its grey line; a failed row's note. The ids let the row's button be described by the lines its name leaves out. */
function RowText({
  kind,
  row,
  proof,
  waiting,
  subId,
  proofId,
  failedId,
}: {
  kind: "hook" | "idea";
  row: PackRow;
  proof: RowProof | null;
  waiting: boolean;
  subId?: string;
  proofId?: string;
  failedId?: string;
}) {
  const ink = waiting ? "text-foreground-secondary" : "text-foreground";
  return (
    <>
      {kind === "idea" ? (
        <>
          <span className={cn("block text-ui font-[620] leading-5 tracking-[-0.012em]", ink)}>{keepHyphens(row.text)}</span>
          {row.sub && (
            <span id={subId} className="mt-0.5 block text-pretty text-meta leading-[18px] text-foreground-secondary">
              {keepHyphens(row.sub)}
            </span>
          )}
        </>
      ) : (
        <>
          <span className={cn("block text-pretty text-ui font-[520] leading-5 tracking-[-0.01em]", ink)}>{keepHyphens(row.text)}</span>
          {/* Not a link of its own: the row is one button, and its sheet links to the video. */}
          {proof && (
            <span data-part="row-proof" className="mt-1.5 flex items-center gap-[7px]">
              {proof.cover && <RowCover src={proof.cover} />}
              <span id={proofId} className="block min-w-0 truncate text-meta leading-[18px] text-foreground-secondary">
                {proof.line}
              </span>
            </span>
          )}
        </>
      )}
      {row.failed && (
        <span id={failedId} className="mt-0.5 block text-meta text-foreground-secondary">
          Couldn&apos;t test
        </span>
      )}
    </>
  );
}

export function PackAnswer({
  kind,
  rows,
  queue,
  source = null,
  onSimulate,
  onSimulateAll,
  onScript,
  onOpen,
}: {
  kind: "hook" | "idea";
  rows: PackRow[];
  /** Non-null while a queue runs: the progress line replaces the primary. */
  queue: PackQueue | null;
  /** The run's one proven video (`runSourceOf`): the strip under the header, no hook's own video on a row. */
  source?: HookProof | null;
  /** A row's Test: the thread's one queue. */
  onSimulate?: (key: string) => void;
  /** "Test all N on your audience" / "Test the rest". */
  onSimulateAll?: () => void;
  /** The row to script (0-based): the best, else the highest. */
  onScript?: (rowIndex: number) => void;
  /** Opens the row's details: the row becomes one button. */
  onOpen?: (rowIndex: number, trigger: HTMLButtonElement) => void;
}) {
  const ids = useId();
  const news = useLandedNews(kind, rows);
  // Where focus goes when a pressed control leaves with its test: the row's button, the footer's place.
  const hold = useFocusHold();
  const openButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const foot = useRef<HTMLDivElement>(null);
  const lead = leadOf(rows.map((r) => (r.state.kind === "done" ? r.state.value : null)));
  const emptyRows = rows.filter((r) => r.state.kind === "empty").length;
  const scriptRow = lead.allDone ? (lead.best ?? lead.top) : null;
  // The row the sentence and the primary name is marked: "Best" on a clear lead, "Ahead" on a small one, nothing on a tie.
  const tagRow = lead.best ?? (lead.allDone && lead.lead !== null && lead.lead > 0 ? lead.top : null);
  const tagWord = lead.best !== null ? "Best" : "Ahead";
  // Each row's status in words (null for the pill), drawn once, hidden, for its button's description.
  const statusWords = rows.map((row, i) => statusWordsOf(row.state, tagRow === i ? tagWord : null));
  const idOf = (i: number, part: "number" | "sub" | "proof" | "failed" | "status") => `${ids}-${i}-${part}`;
  // A hook's own video, only on a pack with no run source (an old pack): the strip says it once.
  const proofs = rows.map((row) => (kind === "hook" && !source ? (row.proof ?? null) : null));
  // What describes a row's button after its number ("Hook 2", read first): the lines its name leaves out,
  // then the slot's words once it says something (Waiting, Testing, the number): the chip takes no focus,
  // so this is how a keyboard hears it. Never the pill: a control of its own.
  const linesOf = rows.map((row, i) =>
    [
      kind === "idea" && row.sub ? idOf(i, "sub") : null,
      proofs[i] ? idOf(i, "proof") : null,
      row.failed ? idOf(i, "failed") : null,
      statusWords[i] ? idOf(i, "status") : null,
    ].filter((id) => id !== null),
  );

  let footer: React.ReactNode = null;
  if (queue) {
    footer = (
      <AnswerFoot>
        <ProgressLine queue={queue} />
      </AnswerFoot>
    );
  } else if (emptyRows > 0) {
    footer = (
      <AnswerFoot>
        <AnswerPrimary
          wide
          icon={<PulseGlyph size={20} className="shrink-0" />}
          label={emptyRows === rows.length ? `Test all ${emptyRows} on your audience` : "Test the rest"}
          onClick={
            onSimulateAll
              ? () => {
                  hold(() => foot.current);
                  onSimulateAll();
                }
              : undefined
          }
        />
      </AnswerFoot>
    );
  } else if (scriptRow !== null) {
    footer = (
      <AnswerFoot>
        <AnswerPrimary
          wide
          icon={<DocIcon size={20} aria-hidden className="shrink-0" />}
          label={lead.best !== null ? "Script the best" : `Script ${kind} ${scriptRow + 1}`}
          onClick={onScript ? () => onScript(scriptRow) : undefined}
        />
      </AnswerFoot>
    );
  }

  return (
    <AnswerCard>
      <CardHeader left={<b className="block text-reading font-[640] leading-[21px] text-foreground">{packHeader(kind, rows.length)}</b>} />
      {source && <SourceStrip proof={source} className="mb-1" />}
      <ol className={cn("m-0 list-none p-0", source && "[&>li:first-child]:border-t-0")}>
        {rows.map((row, i) => {
          const waiting = row.state.kind === "waiting";
          const proof = proofs[i] ?? null;
          return (
            // Two rows can carry the same text (they share one seal), so the place is in the key.
            <li
              key={`${i}:${row.key}`}
              data-row={i}
              className={cn("land flex items-center gap-3 border-t border-border px-0.5 py-2.5", onOpen && "relative")}
              style={landStyle(rowLand(i))}
            >
              {/* The number and the text, the number on the text's first line; not positioned, so the
                  button's ::after still covers the whole row. */}
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span aria-hidden data-part="row-number" className="w-4 shrink-0 text-meta font-[560] leading-5 text-foreground-muted tabular-nums">
                  {i + 1}
                </span>
                {onOpen ? (
                  <button
                    ref={(el) => {
                      openButtons.current[i] = el;
                    }}
                    type="button"
                    aria-label={`Open: ${clipName(row.text)}`}
                    aria-haspopup="dialog"
                    aria-describedby={[idOf(i, "number"), ...linesOf[i]!].join(" ")}
                    onClick={(e) => onOpen(i, e.currentTarget)}
                    // Its ::after covers the whole row, so a tap anywhere but the pill opens the sheet.
                    className={cn("block min-w-0 flex-1 cursor-pointer rounded-xl text-left after:absolute after:inset-0", PROSE)}
                  >
                    <RowText
                      kind={kind}
                      row={row}
                      proof={proof}
                      waiting={waiting}
                      subId={idOf(i, "sub")}
                      proofId={idOf(i, "proof")}
                      failedId={idOf(i, "failed")}
                    />
                  </button>
                ) : (
                  <div className={cn("min-w-0 flex-1", PROSE)}>
                    <RowText kind={kind} row={row} proof={proof} waiting={waiting} />
                  </div>
                )}
              </div>
              {/* One fixed box in every state (the pill's 32 tall, at least its width), so the row never jumps. */}
              <span
                data-part="row-status"
                className={cn("flex h-8 min-w-14 shrink-0 items-center justify-end", onOpen && "pointer-events-none relative z-[1]")}
              >
                <TestStatus
                  state={row.state}
                  failed={!!row.failed}
                  text={row.text}
                  label="Test"
                  tag={tagRow === i ? tagWord : null}
                  onTest={
                    onSimulate
                      ? () => {
                          hold(() => openButtons.current[i] ?? null);
                          onSimulate(row.key);
                        }
                      : undefined
                  }
                />
              </span>
            </li>
          );
        })}
      </ol>
      {/* A plain block: the footer's own top margin still sits between the rows and the button. It takes
          focus when "Test all" leaves with its batch (a place that stays, so no ring). */}
      <div ref={foot} data-part="pack-foot" tabIndex={-1} className="land" style={{ ...landStyle(packLastLand(rows.length)), ...NO_RING }}>
        {footer}
      </div>
      {/* Each row's number ("Hook 2," when more follows) and its slot's words, read only as the rows'
          descriptions (a referenced node is read though hidden); here and not in the rows, so a row's text
          holds each word once. */}
      {onOpen && (
        <div hidden>
          {rows.map((_, i) => (
            <Fragment key={i}>
              <span id={idOf(i, "number")} data-part="row-number-words">
                {linesOf[i]!.length > 0 ? `${rowWordsOf(kind, i)},` : rowWordsOf(kind, i)}
              </span>
              {statusWords[i] && (
                <span id={idOf(i, "status")} data-part="row-status-words">
                  {statusWords[i]}
                </span>
              )}
            </Fragment>
          ))}
        </div>
      )}
      <p aria-live="polite" aria-atomic="true" data-part="pack-news" className="sr-only">
        {news}
      </p>
    </AnswerCard>
  );
}
