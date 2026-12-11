"use client";

import { Fragment, useId, useRef, useState } from "react";

import { useCoverSource } from "@/lib/covers/use-cover-source";
import { afterRows, landStyle, rowLand } from "@/lib/thread-next/landing";
import { leadOf } from "@/lib/thread-next/pack-lead";
import { pickIndex } from "@/lib/thread-next/pick-line";
import type { RowProof } from "@/lib/thread-next/row-proof";
import type { HookProof } from "@/lib/tools/blocks";
import { cn } from "@/lib/utils";

import { AnswerCard, AnswerFoot, AnswerPrimary, CardHeader, PROSE, keepHyphens } from "./answer-card";
import { PulseGlyph, clipName, stopWords, type GaugeState } from "./answer-gauge";
import { ChevronIcon, DocIcon } from "./field-icons";
import { SourceStrip } from "./source-strip";
import { ROW_STATUS_WIDTH, RowStatus } from "./test-status";
import { NO_RING, useFocusHold } from "./use-focus-hold";

/**
 * The hook pack and the idea pack — the overview (skills UI, spec 2026-12-07 §2.1; redesigned with the
 * owner 2026-12-10, `.scratch/sc/SPEC.md` PR A rule 4: "doesnt really live up to the standards of a billion
 * dollar company … not like a smooth ux"; the bar is Claude, ChatGPT and Perplexity).
 *
 * - The header: "3 hooks" / "4 ideas" in the ink, 15 / 560 (`packHeader`), as every skill card opens on its
 *   name. At its right, 13 in the secondary ink, the card's one progress indicator: nothing before a test,
 *   "Testing 2 of 3" while a queue runs ("Testing" for one), "would stop to watch" once a number exists, so a
 *   number in a row never stands without its meaning. The footer's progress bar is gone (two indicators
 *   said the same thing).
 * - Then the source row (`SourceStrip`, unboxed), when the run was built on one proven video (`source`,
 *   read by `runSourceOf`: every item on the same row), and the first row's hairline under it.
 * - Rows, numbered (the line under the pack and "Script hook 3" name rows by number): the number (muted),
 *   the text at the row's full width (a hook's line; an idea's title and its grey line; on an old pack a
 *   hook's own video under its line, `rowProofOf`, never under a source row), the trailing column, and
 *   with `onOpen` the chevron, so the row says it opens. The column holds no control: the per-row Test pills
 *   are gone (owner 2026-12-10, reversing the 2026-12-07 ruling "a labelled Test control per row"); a hook's
 *   own test is in its sheet.
 * - The column exists only once the pack has a test state (`columned`: any row running, waiting, tested or
 *   failed; lead's ruling 2026-12-10, after the first phone captures: an untested pack's reserved 84 left a
 *   hook 198 wide on a 390 phone and a gap before every chevron). Before that the text runs to the chevron,
 *   and only Attila's pick shows "Pick" (the row the line under the pack names, `pickIndex`) at its own
 *   width. From the first test on, every row holds the column at ONE fixed width (`ROW_STATUS_WIDTH`), so
 *   nothing moves between testing states: the one reflow is the moment a test starts. In it: "Pick" still on
 *   an untested pick, the small bar while a row runs, nothing while it waits (the row is not dimmed),
 *   "Couldn't test" after a failure (the retry is "Test the rest" here and Test in its sheet), the number
 *   as plain text once tested, the leader's in the ink with "Best" / "Ahead" (`leadOf`) to its left.
 * - With `onOpen` the text is ONE button ("Open: <text>", a dialog's opener) whose `::after` covers the row,
 *   described by its place first ("Hook 2", the words the live region and the footer use; the drawn number
 *   is hidden), then by the lines its name leaves out and by its status once it has one ("Hook 2, 41% would
 *   stop to watch": the number is not focusable, so a keyboard reaches it through the row). A row is never a
 *   link: the result is in its sheet, one tap away.
 * - The foot, one primary at the card's start, as wide as its words: "Test all 3" (every row not tested;
 *   "Test" for a pack of one) or "Test the rest"; nothing while a queue runs; once every row has a number,
 *   "Script the best" or "Script hook K" / "Script idea K". A row running or waiting outside a queue leaves
 *   the card without a primary until it lands. The card is one height shorter while a queue runs (no
 *   button, no bar in its place): a choice, so the testing card carries no empty band.
 * - One polite live region for the card says a result as it lands ("Hook 2: 41% would stop to watch") and
 *   a test that failed ("Hook 2: couldn't test"); never what was already there when the card was drawn.
 * - In a landing (thread feel §4.3): the rows come in one after another, then the foot's row, one element
 *   whatever it holds. The header and the source row come with the card, at once.
 * - "Test all" takes its button away with its batch; focus does not fall to the page with it
 *   (`useFocusHold`, final review F1): it goes to the header's "Testing 1 of 3" (no ring: a place, not a
 *   control), one element that stays as its words become "would stop to watch". A press the queue refuses
 *   keeps its button, and focus on it.
 *
 * Retired here: the gauge as a button, the done gauge as a hidden link, the pulse glyph on rows, the row
 * pills, the stacked "Best", the full-width primary and the footer's progress line.
 */

export interface PackRow {
  /** The row's seal key (a hook's line, an idea's title): its React key and what its test is filed under. */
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
 * A row's status in words, for its button's description once its column says something: "Waiting",
 * "Testing", "45% would stop to watch" ("Best: 45% would stop to watch" with the leader's tag), "Attila's
 * pick" on the pick. Null for nothing, and for a failure (its drawn "Couldn't test" describes the row).
 */
function statusWordsOf(state: GaugeState, tag: string | null, pick: boolean): string | null {
  if (state.kind === "done") return tag ? `${tag}: ${stopWords(state.value)}` : stopWords(state.value);
  if (state.kind === "running") return "Testing";
  if (state.kind === "waiting") return "Waiting";
  return pick ? "Attila's pick" : null;
}

/** The header's progress words: "Testing 2 of 5", the run in flight counted; "Testing" for one test alone. */
function progressWordsOf(queue: PackQueue): string {
  const total = Math.max(1, queue.total);
  return total > 1 ? `Testing ${Math.min(queue.done + 1, total)} of ${total}` : "Testing";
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
 *  its grey line. The ids let the row's button be described by the lines its name leaves out. Every state
 *  keeps the ink (owner 2026-12-10: a waiting row is not dimmed). */
function RowText({ kind, row, proof, subId, proofId }: { kind: "hook" | "idea"; row: PackRow; proof: RowProof | null; subId?: string; proofId?: string }) {
  if (kind === "idea") {
    return (
      <>
        <span className="block text-ui font-[620] leading-[21px] tracking-[-0.012em] text-foreground">{keepHyphens(row.text)}</span>
        {row.sub && (
          <span id={subId} className="mt-0.5 block text-pretty text-meta leading-[18px] text-foreground-secondary">
            {keepHyphens(row.sub)}
          </span>
        )}
      </>
    );
  }
  return (
    <>
      <span className="block text-pretty text-ui font-[520] leading-[21px] tracking-[-0.01em] text-foreground">{keepHyphens(row.text)}</span>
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
  );
}

export function PackAnswer({
  kind,
  rows,
  queue,
  source = null,
  onSimulateAll,
  onScript,
  onOpen,
}: {
  kind: "hook" | "idea";
  rows: PackRow[];
  /** Non-null while a queue runs: the header counts it and the foot holds no button. */
  queue: PackQueue | null;
  /** The run's one proven video (`runSourceOf`): the source row under the header, no hook's own video on a row. */
  source?: HookProof | null;
  /** "Test all 3" / "Test the rest": the thread's one queue. */
  onSimulateAll?: () => void;
  /** The row to script (0-based): the best, else the highest. */
  onScript?: (rowIndex: number) => void;
  /** Opens the row's details: the row becomes one button. */
  onOpen?: (rowIndex: number, trigger: HTMLButtonElement) => void;
}) {
  const ids = useId();
  const news = useLandedNews(kind, rows);
  // Where focus goes when "Test all" leaves with its batch: the header's progress words.
  const hold = useFocusHold();
  const progress = useRef<HTMLSpanElement>(null);
  const lead = leadOf(rows.map((r) => (r.state.kind === "done" ? r.state.value : null)));
  const emptyRows = rows.filter((r) => r.state.kind === "empty").length;
  const scriptRow = lead.allDone ? (lead.best ?? lead.top) : null;
  // The row the sentence and the primary name is marked: "Best" on a clear lead, "Ahead" on a small one, nothing on a tie.
  const tagRow = lead.best ?? (lead.allDone && lead.lead !== null && lead.lead > 0 ? lead.top : null);
  const tagWord = lead.best !== null ? "Best" : "Ahead";
  // Attila's pick, while it is not tested: the row the line under the pack names (hooks only).
  const pick =
    kind === "hook" ? pickIndex(rows.map((r) => ({ rank: r.rank, why: r.why, text: r.text, simulated: r.state.kind === "done" }))) : null;
  const picked = (i: number) => pick === i && rows[i]!.state.kind === "empty" && !rows[i]!.failed;
  // The fixed column only once the pack has a test state; before, the text runs to the chevron.
  const columned = rows.some((r) => r.state.kind !== "empty" || !!r.failed);
  // Each row's status in words, drawn once, hidden, for its button's description.
  const statusWords = rows.map((row, i) => statusWordsOf(row.state, tagRow === i ? tagWord : null, picked(i)));
  const idOf = (i: number, part: "number" | "sub" | "proof" | "failed" | "status") => `${ids}-${i}-${part}`;
  // A hook's own video, only on a pack with no run source (an old pack): the source row says it once.
  const proofs = rows.map((row) => (kind === "hook" && !source ? (row.proof ?? null) : null));
  // What describes a row's button after its number ("Hook 2", read first): the lines its name leaves out,
  // then its column's words once it says something (Waiting, Testing, the number, Couldn't test): the
  // column takes no focus, so this is how a keyboard hears it.
  const linesOf = rows.map((row, i) =>
    [
      kind === "idea" && row.sub ? idOf(i, "sub") : null,
      proofs[i] ? idOf(i, "proof") : null,
      row.failed && row.state.kind === "empty" ? idOf(i, "failed") : null,
      statusWords[i] ? idOf(i, "status") : null,
    ].filter((id) => id !== null),
  );

  // The header's one progress indicator: the queue counted while it runs, then what the numbers mean. ONE
  // element in every state (empty before a test), so focus handed to it by "Test all" stays on it as the
  // batch ends and its words become "would stop to watch" (a place, no ring).
  const anyDone = rows.some((r) => r.state.kind === "done");
  const words = queue ? progressWordsOf(queue) : anyDone ? "would stop to watch" : "";
  const status = (
    <span
      ref={progress}
      tabIndex={-1}
      data-part="pack-status"
      className="font-[430]"
      style={NO_RING}
      {...(queue
        ? {
            role: "progressbar",
            "aria-label": "Testing",
            "aria-valuemin": 0,
            "aria-valuemax": Math.max(1, queue.total),
            "aria-valuenow": queue.done,
            "aria-valuetext": words,
          }
        : {})}
    >
      {words}
    </span>
  );

  let footer: React.ReactNode = null;
  if (!queue && emptyRows > 0) {
    footer = (
      <AnswerFoot>
        <AnswerPrimary
          icon={<PulseGlyph size={18} className="shrink-0" />}
          label={emptyRows < rows.length ? "Test the rest" : rows.length === 1 ? "Test" : `Test all ${emptyRows}`}
          onClick={
            onSimulateAll
              ? () => {
                  hold(() => progress.current);
                  onSimulateAll();
                }
              : undefined
          }
        />
      </AnswerFoot>
    );
  } else if (!queue && scriptRow !== null) {
    footer = (
      <AnswerFoot>
        <AnswerPrimary
          icon={<DocIcon size={18} aria-hidden className="shrink-0" />}
          label={lead.best !== null ? "Script the best" : `Script ${kind} ${scriptRow + 1}`}
          onClick={onScript ? () => onScript(scriptRow) : undefined}
        />
      </AnswerFoot>
    );
  }

  return (
    <AnswerCard>
      <CardHeader left={<b className="block text-ui font-[560] leading-[21px] text-foreground">{packHeader(kind, rows.length)}</b>} right={status} />
      {source && <SourceStrip proof={source} className="mb-3" />}
      <ol className="m-0 list-none p-0">
        {rows.map((row, i) => {
          const proof = proofs[i] ?? null;
          return (
            // Two rows can carry the same text (they share one seal), so the place is in the key.
            <li
              key={`${i}:${row.key}`}
              data-row={i}
              className={cn("land flex items-center gap-2 border-t border-border py-3", onOpen && "relative")}
              style={landStyle(rowLand(i))}
            >
              {/* The number and the text, the number on the text's first line; not positioned, so the
                  button's ::after still covers the whole row. */}
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <span aria-hidden data-part="row-number" className="w-4 shrink-0 text-meta font-[560] leading-[21px] text-foreground-muted tabular-nums">
                  {i + 1}
                </span>
                {onOpen ? (
                  <button
                    type="button"
                    aria-label={`Open: ${clipName(row.text)}`}
                    aria-haspopup="dialog"
                    aria-describedby={[idOf(i, "number"), ...linesOf[i]!].join(" ")}
                    onClick={(e) => onOpen(i, e.currentTarget)}
                    // Its ::after covers the whole row (the column and the chevron too), so a tap anywhere opens the sheet.
                    className={cn("block min-w-0 flex-1 cursor-pointer rounded-xl text-left after:absolute after:inset-0", PROSE)}
                  >
                    <RowText kind={kind} row={row} proof={proof} subId={idOf(i, "sub")} proofId={idOf(i, "proof")} />
                  </button>
                ) : (
                  <div className={cn("min-w-0 flex-1", PROSE)}>
                    <RowText kind={kind} row={row} proof={proof} />
                  </div>
                )}
              </div>
              {/* Once the pack has a test state, one fixed width on every row, so the text never re-wraps as a
                  test moves on; before, only the pick's "Pick", at its own width. */}
              {(columned || picked(i)) && (
                <span data-part="row-status" className={cn(columned && ROW_STATUS_WIDTH, "flex shrink-0 items-center justify-end")}>
                  <RowStatus state={row.state} failed={!!row.failed} tag={tagRow === i ? tagWord : null} pick={picked(i)} failedId={idOf(i, "failed")} />
                </span>
              )}
              {/* The glyph is 3.5 wide in its 14 box: the box steps 6 toward the column and 4 into the card's edge,
                  so the glyph stands ~7 from the column and on the content's edge, as the source row's does. */}
              {onOpen && <ChevronIcon size={14} strokeWidth={2.1} aria-hidden data-part="row-chevron" className="-ml-1.5 -mr-1 shrink-0 text-foreground-muted" />}
            </li>
          );
        })}
      </ol>
      {/* A plain block: the foot's own top margin still sits between the rows and the button. One element
          whatever it holds, so a landing does not play it again. */}
      <div data-part="pack-foot" className="land" style={landStyle(packLastLand(rows.length))}>
        {footer}
      </div>
      {/* Each row's number ("Hook 2," when more follows) and its column's words, read only as the rows'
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
