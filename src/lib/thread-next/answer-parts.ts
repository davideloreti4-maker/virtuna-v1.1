/**
 * answer-parts.ts — a thread turn's raw blocks as the ordered PARTS the new renderer draws
 * (spec 2026-11-21-thread-answers-design.md §3, §4, §4.6).
 *
 * - Each block is validated by the registry first (the same guard `MessageBlocks` runs); a block
 *   that fails becomes a fallback part of type "unknown".
 * - A run of consecutive `hook-card` blocks is ONE hooks part; the same for `idea-card` (ideas)
 *   and `remix-card` (remix). Any other block in between closes the run, including blocks that
 *   draw nothing (a `run-header`, dropped narration), so a turn with two runs shows two cards.
 * - `markdown` is shown only in a turn with no result card (a plain chat answer). In a turn with a
 *   result card it is narration (the live preamble, the closing line, persisted chat-agent prose)
 *   and is dropped. A `corpus-references`, `persona-chat-turn` or `input-request` is not a result
 *   card, so the prose beside it stays.
 * - The one exception: a turn whose only result cards are composed cards keeps its prose, as a
 *   `closing` text part (owner 2026-12-06). The chat writes that card itself, and its line under the
 *   card is the turn's answer in words, not a run's narration; a pack's or a script's stays hidden.
 *   The turn still holds a result card (`hasResultCard`), so its wait and its landing are a card's.
 * - The second exception: the side question's answer (Part 2 follow-up, owner 2026-12-11). A routed run whose
 *   message also asked a question answers it in its closing round, and that text is marked `sideAnswer`; it is a
 *   `closing` text part too, at its block's place, which is after the cards both live (the stream's text follows
 *   its blocks) and stored (the text row is written last). Unmarked prose beside it stays hidden. No Copy, as for
 *   any line under cards: the cards carry their own, and the turn's Copy would take the answer without them.
 *   In a turn with no result card a marked text is a plain answer, as any text there is.
 * - `input-request` and `outlier-grid` keep their legacy renderers (they are interactive).
 * - `turn-status` (how a chat turn ended when it did not simply finish, spec 2026-12-07 turn
 *   durability §4.3) is a `status` part: "Stopped", or "cut off" with Retry the rest while it is the
 *   turn's last cut-off that no `resumed` marker names. The `resumed` marker itself draws nothing. It
 *   is not a result card, so a stopped plain answer keeps its prose.
 * - `web-sources` (the links a web answer came from, spec 2026-12-07 step progress §4.4): one part per turn, every
 *   such block merged (in order, each page once, at most five), placed right after the last text part, else before
 *   how the turn ended, else last. Not a result card.
 * - A `corpus-references` marked `under` (the library prefetch's Sources, Task 15: the rows the answer names, sent
 *   when its words end) is drawn right after the last text part, whatever order the blocks come in (live the turn's
 *   blocks precede its text), so the words a creator is reading never move; before a `web-sources` row there. An
 *   unmarked one keeps its place.
 * - `ask-user` (the ask-back panel, Part 2): one `ask` part, the turn's last. The route stores the panel's row
 *   before the text's, but the panel ends the turn: after the words, right above the field. A turn holds one
 *   panel (the loop's rule); were there two, the newer is drawn. Not a result card, so the prose beside it stays.
 * - Every index is the block's position in the ORIGINAL array, so a part can reach back to it.
 *
 * Pure: no React, no fetch.
 */

import { validateBlock } from "@/lib/tools/block-registry";
import type {
  AccountReadBlock,
  AskUserBlock,
  CorpusReferencesBlock,
  HookCardBlock,
  IdeaCardBlock,
  MarkdownBlock,
  ScriptCardBlock,
  RemixCardBlock,
  TurnStatusBlock,
  WebSourcesBlock,
} from "@/lib/tools/blocks";
import type { EditBlock, VideoTestCardBlock } from "@/lib/tools/profile-blocks";
import type { ComposedCardBlock } from "@/lib/tools/composed-card-schema";
import { mergeWebSources, type WebSource } from "@/lib/tools/web-sources";

export interface Indexed<B> {
  /** Position of the block in the ORIGINAL blocks array. */
  index: number;
  block: B;
}

export type AnswerPart =
  | { kind: "hooks"; items: Indexed<HookCardBlock>[] }
  | { kind: "ideas"; items: Indexed<IdeaCardBlock>[] }
  | { kind: "remix"; items: Indexed<RemixCardBlock>[] }
  | { kind: "script"; item: Indexed<ScriptCardBlock> }
  | { kind: "video"; item: Indexed<VideoTestCardBlock> }
  | { kind: "edit"; item: Indexed<EditBlock> }
  /** The account read's own card (thread depth, second part §3). */
  | { kind: "account"; item: Indexed<AccountReadBlock> }
  /** The chat's composed card (`emit_card`). */
  | { kind: "composed"; item: Indexed<ComposedCardBlock> }
  /** Markdown, in a turn with no result card; `closing`, the line under a composed card or a side answer under cards. */
  | { kind: "text"; index: number; text: string; closing?: true }
  /**
   * How the turn ended, when it did not simply finish: "Stopped", or cut off. `resumable`: the turn's
   * last cut-off that no later `resumed` marker names (Retry the rest continues it).
   */
  | { kind: "status"; index: number; status: "stopped" | "cut-off"; turnId: string; resumable: boolean }
  /** The links a web answer came from: every `web-sources` block in the turn, merged, under its words. */
  | { kind: "web-sources"; index: number; sources: WebSource[] }
  /** The ask-back panel (Part 2): open, answered or not answered, as the thread's answers say. */
  | { kind: "ask"; index: number; block: AskUserBlock }
  /** `input-request`, `outlier-grid`: the validated block, for its legacy renderer. */
  | { kind: "legacy"; index: number; block: unknown }
  | { kind: "fallback"; index: number; block: { type: string; props: unknown } };

/** The block types that make a turn an answer with a card, so its markdown is narration. */
export const RESULT_TYPES: ReadonlySet<string> = new Set([
  "hook-card",
  "idea-card",
  "script-card",
  "remix-card",
  "video-test-card",
  "edit",
  "composed-card",
  "outlier-grid",
  "account-read",
  "profile-read",
  "multi-audience-read",
  "brought-card",
  "reaction-distribution",
  "prediction-gauge",
  "band",
  "personas",
]);

const LEGACY_TYPES: ReadonlySet<string> = new Set(["input-request", "outlier-grid"]);

const UNKNOWN: { type: string; props: unknown } = { type: "unknown", props: {} };

function typeOf(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const t = (raw as { type?: unknown }).type;
  return typeof t === "string" ? t : null;
}

/**
 * Does the turn hold a result card? Read off the raw `type`, not the validated block: prose in a
 * turn that produced a card is narration whether or not that card still validates.
 */
export function hasResultCard(blocks: readonly unknown[]): boolean {
  return blocks.some((b) => {
    const t = typeOf(b);
    return t !== null && RESULT_TYPES.has(t);
  });
}

/** Is every result card in the turn a composed card (and is there one)? Then its prose is its closing line. */
export function isComposedOnly(blocks: readonly unknown[]): boolean {
  const types = blocks.map(typeOf).filter((t): t is string => t !== null && RESULT_TYPES.has(t));
  return types.length > 0 && types.every((t) => t === "composed-card");
}

export function partsOf(blocks: readonly unknown[]): AnswerPart[] {
  const showText = !hasResultCard(blocks);
  const closingText = !showText && isComposedOnly(blocks);
  const parts: AnswerPart[] = [];
  // The pack the previous block extended, if any. Every block that does not extend it closes it.
  let run: Extract<AnswerPart, { kind: "hooks" | "ideas" | "remix" }> | null = null;
  // The cut-off turns a `resumed` marker names, and the last one still open: the only one that
  // offers Retry the rest (the route continues only the latest cut-off turn).
  const statusProps = (raw: unknown) => {
    if (typeOf(raw) !== "turn-status") return null;
    const v = validateBlock(raw);
    return v.ok ? (v.block.props as TurnStatusBlock["props"]) : null;
  };
  const statuses = blocks.map(statusProps);
  const resumed = new Set(statuses.filter((p) => p?.status === "resumed").map((p) => p!.turnId));
  const lastOpenCut =
    [...statuses].reverse().find((p) => p?.status === "cut-off" && !resumed.has(p.turnId))?.turnId ?? null;
  // Every web-sources block in the turn, drawn as ONE row under the words (step progress §4.4).
  const webLists: WebSourcesBlock["props"]["sources"][] = [];
  let webIndex: number | null = null;
  // The turn's ask-back panel, drawn last.
  let ask: Extract<AnswerPart, { kind: "ask" }> | null = null;
  // The Sources drawn under the words (`under`), placed once every part is known.
  let under: Extract<AnswerPart, { kind: "fallback" }> | null = null;

  blocks.forEach((raw, index) => {
    const v = validateBlock(raw);
    if (!v.ok) {
      run = null;
      parts.push({ kind: "fallback", index, block: UNKNOWN });
      return;
    }
    const block = v.block;
    switch (block.type) {
      case "hook-card": {
        const item = { index, block: block as HookCardBlock };
        if (run?.kind === "hooks") run.items.push(item);
        else parts.push((run = { kind: "hooks", items: [item] }));
        return;
      }
      case "idea-card": {
        const item = { index, block: block as IdeaCardBlock };
        if (run?.kind === "ideas") run.items.push(item);
        else parts.push((run = { kind: "ideas", items: [item] }));
        return;
      }
      case "remix-card": {
        const item = { index, block: block as RemixCardBlock };
        if (run?.kind === "remix") run.items.push(item);
        else parts.push((run = { kind: "remix", items: [item] }));
        return;
      }
    }
    run = null;
    switch (block.type) {
      case "run-header":
        return;
      case "turn-choice":
        // Which version of a turn the creator chose (chat regenerate and edit §4.2): read by the version
        // resolver and stripped before a turn is built; never drawn.
        return;
      case "turn-status": {
        const p = block.props as TurnStatusBlock["props"];
        if (p.status === "resumed") return;
        parts.push({
          kind: "status",
          index,
          status: p.status,
          turnId: p.turnId,
          resumable: p.status === "cut-off" && p.turnId === lastOpenCut,
        });
        return;
      }
      case "web-sources": {
        webLists.push((block as WebSourcesBlock).props.sources);
        if (webIndex === null) webIndex = index;
        return;
      }
      case "ask-user":
        ask = { kind: "ask", index, block: block as AskUserBlock };
        return;
      case "script-card":
        parts.push({ kind: "script", item: { index, block: block as ScriptCardBlock } });
        return;
      case "video-test-card":
        parts.push({ kind: "video", item: { index, block: block as VideoTestCardBlock } });
        return;
      case "edit":
        parts.push({ kind: "edit", item: { index, block: block as EditBlock } });
        return;
      case "account-read":
        parts.push({ kind: "account", item: { index, block: block as AccountReadBlock } });
        return;
      case "composed-card":
        parts.push({ kind: "composed", item: { index, block: block as ComposedCardBlock } });
        return;
      case "markdown": {
        const { text, sideAnswer } = block.props as MarkdownBlock["props"];
        if (showText) parts.push({ kind: "text", index, text });
        else if (closingText || sideAnswer) parts.push({ kind: "text", index, text, closing: true });
        return;
      }
      case "corpus-references": {
        // Sources in a row (only hidden narration between) are ONE Sources card, without repeats
        // (Task 7 critic: two stacked Sources cards above one answer).
        const last = parts[parts.length - 1];
        const cur = block as CorpusReferencesBlock;
        if (cur.props.under) {
          under ??= { kind: "fallback", index, block: cur };
          return;
        }
        if (last?.kind === "fallback" && last.block.type === "corpus-references") {
          const prev = last.block as CorpusReferencesBlock;
          const seen = new Set(prev.props.sources.map(sourceKey));
          const added = cur.props.sources.filter((s) => !seen.has(sourceKey(s)));
          last.block = { ...prev, props: { ...prev.props, sources: [...prev.props.sources, ...added] } };
        } else parts.push({ kind: "fallback", index, block: cur });
        return;
      }
      default:
        if (LEGACY_TYPES.has(block.type)) parts.push({ kind: "legacy", index, block });
        else parts.push({ kind: "fallback", index, block });
    }
  });

  if (webIndex !== null) {
    const sources = mergeWebSources(webLists);
    if (sources.length > 0) {
      const lastText = parts.map((p) => p.kind).lastIndexOf("text");
      const firstStatus = parts.findIndex((p) => p.kind === "status");
      const at = lastText >= 0 ? lastText + 1 : firstStatus >= 0 ? firstStatus : parts.length;
      parts.splice(at, 0, { kind: "web-sources", index: webIndex, sources });
    }
  }
  if (under) {
    // Right after the words, so before a web-sources row placed there; with no words, above how the turn ended.
    const lastText = parts.map((p) => p.kind).lastIndexOf("text");
    const firstStatus = parts.findIndex((p) => p.kind === "status");
    const at = lastText >= 0 ? lastText + 1 : firstStatus >= 0 ? firstStatus : parts.length;
    parts.splice(at, 0, under);
  }
  if (ask) parts.push(ask);

  return parts;
}

/** One source, for spotting a repeat across Sources blocks: its video, else its creator and views. */
function sourceKey(s: CorpusReferencesBlock["props"]["sources"][number]): string {
  if (s.videoUrl) return s.videoUrl;
  return `${s.handle.trim().replace(/^@+/, "").toLowerCase()}|${s.views ?? ""}`;
}
