/**
 * ask-answers.ts — which ask-back panels in a thread are answered, and which one is open (Part 2; spec
 * 2026-12-10-router-askback-tools §4). The server's rule, read on the client: a panel is answered by a later
 * user row whose markdown carries `answer.askId` (ask-user.ts `findOpenAsk`), and only the thread's NEWEST panel
 * can be open, while no user row follows it. A typed message after a panel leaves it not answered.
 *
 * The thread provides both through `AskAnswersContext` (`PersistedThreadStream`, from the turns it holds and the
 * live one), and `AskPanel` reads them. The words a panel answer is sent with, and the record an answered panel
 * shows, are built here too, so the panel and its tests read one rule.
 *
 * Client-safe: types from blocks.ts only (ask-user.ts is server-only).
 */

import { createContext } from "react";

import type { AskAnswerProps, AskPickProps, AskUserBlock } from "@/lib/tools/blocks";

/** A row as the thread holds it: its role and its blocks (the shape `findOpenAsk` reads on the server). */
export interface AskRow {
  role: string;
  blocks: ReadonlyArray<{ type: string; props: unknown }>;
}

/** An answered panel: the answer row's visible text and its picks. */
export interface AskRecord {
  text: string;
  picks: AskPickProps[];
}

export interface AskAnswers {
  /** Every answered panel, by its askId. */
  answered: ReadonlyMap<string, AskRecord>;
  /** The one panel still open: the thread's newest, with no user row after it. */
  openAskId: string | null;
  /**
   * The panel's answer was just sent: the thread shows it answered from now on, before its reload brings the
   * stored row (and across the live turn folding into history, which mounts the panel again).
   */
  markSent?: (askId: string, record: AskRecord) => void;
  /** The send was refused before anything was saved (the weekly meter): the panel can be answered again. */
  unmarkSent?: (askId: string) => void;
}

export const AskAnswersContext = createContext<AskAnswers | null>(null);

function answerOf(props: unknown): AskRecord & { askId: string } | null {
  const p = props as { text?: unknown; answer?: { askId?: unknown; picks?: unknown } } | null;
  const answer = p?.answer;
  if (!answer || typeof answer.askId !== "string" || !Array.isArray(answer.picks)) return null;
  return { askId: answer.askId, text: typeof p?.text === "string" ? p.text : "", picks: answer.picks as AskPickProps[] };
}

function askIdOf(block: { type: string; props: unknown }): string | null {
  if (block.type !== "ask-user") return null;
  const id = (block.props as { askId?: unknown } | null)?.askId;
  return typeof id === "string" ? id : null;
}

/** Every answered panel in the thread: the answer row's askId → its text and picks (the first answer counts). */
export function answeredAsks(messages: ReadonlyArray<AskRow>): Map<string, AskRecord> {
  const answered = new Map<string, AskRecord>();
  for (const m of messages) {
    if (m.role !== "user") continue;
    for (const b of m.blocks) {
      if (b.type !== "markdown") continue;
      const a = answerOf(b.props);
      if (a && !answered.has(a.askId)) answered.set(a.askId, { text: a.text, picks: a.picks });
    }
  }
  return answered;
}

/** The newest ask-user block with no answer and no user row after it, else null. */
export function latestOpenAskId(messages: ReadonlyArray<AskRow>): string | null {
  let userAfter = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === "user") {
      userAfter = true;
      continue;
    }
    for (let j = m.blocks.length - 1; j >= 0; j--) {
      const id = askIdOf(m.blocks[j]!);
      // The newest panel decides: an older one under it is never open.
      if (id !== null) return userAfter ? null : id;
    }
  }
  return null;
}

/** A turn as the thread stream holds it (`RehydrateTurn`, the live turn): its question, that question's answer, its blocks. */
export interface AskTurn {
  userTurn: string | null;
  answer?: AskAnswerProps;
  blocks: readonly unknown[];
}

const asBlocks = (blocks: readonly unknown[]): AskRow["blocks"] =>
  blocks.filter((b): b is { type: string; props: unknown } => !!b && typeof (b as { type?: unknown }).type === "string");

/**
 * The thread's turns as rows: each question (with the answer it carries), then its blocks; the live turn last.
 * `after`: a turn the thread draws after these (the video run): a question after every panel.
 */
export function askRowsOf(turns: readonly AskTurn[], live: AskTurn | null, after = false): AskRow[] {
  const rows: AskRow[] = [];
  for (const t of live ? [...turns, live] : turns) {
    if (t.userTurn !== null) {
      rows.push({ role: "user", blocks: [{ type: "markdown", props: t.answer ? { text: t.userTurn, answer: t.answer } : { text: t.userTurn } }] });
    }
    rows.push({ role: "assistant", blocks: asBlocks(t.blocks) });
  }
  if (after) rows.push({ role: "user", blocks: [] });
  return rows;
}

/** Does this turn hold the panel? */
export function holdsAsk(blocks: readonly unknown[], askId: string | null): boolean {
  return askId !== null && asBlocks(blocks).some((b) => askIdOf(b) === askId);
}

/** One question's answer in words: the picked labels in the panel's order, then the typed text as typed. */
function wordsOf(block: AskUserBlock, pick: AskPickProps): string | null {
  const q = block.props.questions[pick.q];
  if (!q) return null;
  const labels = [...pick.options].sort((a, b) => a - b).map((o) => q.options[o]?.label);
  if (labels.some((l) => l === undefined)) return null;
  const other = pick.other?.trim();
  const words = [...(labels as string[]), ...(other ? [other] : [])];
  return words.length > 0 ? words.join(", ") : null;
}

/** `Header: words` per pick, in the panel's question order; null for a pick that does not fit the panel. */
function headedLines(block: AskUserBlock, picks: readonly AskPickProps[]): (string | null)[] {
  return [...picks]
    .sort((a, b) => a.q - b.q)
    .map((p) => {
      const words = wordsOf(block, p);
      return words === null ? null : `${block.props.questions[p.q]!.header}: ${words}`;
    });
}

/**
 * The visible text a panel answer is sent with: one question, its answer as is ("Instagram", or the typed
 * text); several, one line per question, `Header: label, label`.
 */
export function visibleText(block: AskUserBlock, picks: readonly AskPickProps[]): string {
  if (block.props.questions.length === 1) return picks[0] ? (wordsOf(block, picks[0]) ?? "") : "";
  return headedLines(block, picks)
    .filter((line): line is string => line !== null)
    .join("\n");
}

/** An answered panel's record: `<header>: <answer>` per question; the row's text when a pick does not fit the panel. */
export function answerLines(block: AskUserBlock, record: AskRecord): string[] {
  const lines = headedLines(block, record.picks);
  if (lines.length > 0 && lines.every((l) => l !== null)) return lines as string[];
  return [`${block.props.questions[0]!.header}: ${record.text.replace(/\s+/g, " ").trim()}`];
}
