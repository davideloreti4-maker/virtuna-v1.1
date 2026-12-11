/**
 * chat-prior-turns.ts — the open-chat context anchor, with each past skill run attached to the turn
 * that announced it.
 *
 * THE DEFECT THIS EXISTS TO FIX. A dispatching chat turn persists as two-or-three message rows: the
 * cards, then the model's closing line stamped `origin:"chat-agent"`. Only `markdown` crossed into
 * the anchor, so what the model saw of its own best turn was the bare sentence "Five hooks are on
 * screen." — a claim with no visible cause anywhere in the transcript. Asked for hooks again in that
 * same thread, it did the only thing that transcript supports: reproduced the sentence and called
 * nothing. Zero cards, under a UI insisting five were on screen (confirmed live 2026-08-04).
 *
 * The sentence was the only precedent the model had, and precedent beats instruction — a prompt
 * clause was tried and failed (1/3 on the target, and it destabilised sibling chips). So the runs
 * travel with the turn instead, and `chat-agent-loop.ts` replays them as the tool-call exchange they
 * actually were.
 *
 * THE SECOND SHAPE (2026-11-25). A run the creator starts from a skill button goes through the
 * direct hooks / ideas / script route, which stores the cards and then a closing line WITHOUT the
 * stamp, or no closing line at all when the follow-up comes back empty. Only a stamped line ever
 * picked cards up, so those runs never reached the model: asked "which of these would you post
 * first", it asked the creator to paste the options. Those cards now ride as context records, the
 * channel for work the creator ran themselves, never as a tool call the agent did not make.
 *
 * Lives here rather than in the route because a Next.js `route.ts` may only export HTTP methods —
 * and because this is the piece worth testing directly.
 */

import type { HydratedMessage } from "@/lib/threads/messages";
import type { ChatAgentPriorTurn } from "@/lib/tools/chat-agent-loop";
import { AskUserBlockSchema, type AskUserBlock } from "@/lib/tools/blocks";
import { parseAskAnswer, resolveAskAnswer } from "@/lib/tools/ask-user";
import {
  cardLineOf,
  recordLineOf,
  isRecordedBlock,
  MAX_LINES_PER_RUN,
  MAX_RECORDS,
} from "@/lib/tools/on-screen";

/**
 * Re-exported so the reachability drift test keeps its import path. The maps themselves live in
 * `on-screen.ts` because the LIVE tool result needs the identical describers — the live path being
 * blind while this one could see is the exact split that let the model narrate a pack, and then a
 * verdict, it had never read.
 */
export { RECORDED_BLOCKS, NON_RECORD_BLOCKS } from "@/lib/tools/on-screen";

/**
 * Max prior turns to carry as context anchor.
 * D-01a soft context cap: full running context is the default; this bounds the anchor size to avoid
 * excessive token spend on very long threads.
 */
export const MAX_PRIOR_TURNS = 20;

/**
 * Which tool produced a given card — the inverse of the skill registry, used to reconstruct a past
 * turn's tool calls from the cards it left behind. Deliberately limited to what a GENERATOR emits: a
 * `corpus-references` citation or an `input-request` field is not a skill run and must never replay
 * as one. Names match `SkillTool.name` (skill-dispatch.ts); the loop ignores any that is not bound.
 */
const CARD_BLOCK_TOOL: Record<string, string> = {
  "idea-card": "generate_ideas",
  "hook-card": "generate_hooks",
  "script-card": "write_script",
};

/**
 * The name a generator goes by on the creator's side (the skill buttons, the run header's `skill`),
 * used when its run reaches the model as a record. A tool name in a record would read as a door
 * the agent opened, which is the one thing a record must never claim.
 */
export const RUN_RECORD_NAME: Record<string, string> = {
  generate_ideas: "ideas",
  generate_hooks: "hooks",
  write_script: "script",
};

/** One generator run collected from the rows since the last text row. */
interface PendingRun {
  name: string;
  cards: number;
  lines: string[];
  /** How many records were already pending when the run began: where its own record line goes. */
  at: number;
}

/**
 * One record line for a run nobody announced, in the records' own style: what it is, how many are
 * on screen, then the cards' lines quoted and joined by " · ".
 *
 * Both counts are printed when fewer lines are quoted than there are cards (the cap, or cards whose
 * line was unreadable), for the reason the Explore record prints both: "8 on screen" over six quotes
 * invites the model to describe two cards it was never shown.
 */
function runRecordLine(run: PendingRun): string {
  const head = `${RUN_RECORD_NAME[run.name] ?? run.name}, ${run.cards} on screen`;
  if (run.lines.length === 0) return head;
  const quoting = run.lines.length < run.cards ? `, quoting ${run.lines.length}` : "";
  // Whitespace collapsed inside each quote: the record is one "· " line of the app's note, and a
  // newline in a card's text would open what reads as a new line of that note.
  const quoted = run.lines.map((l) => `"${l.replace(/\s+/g, " ").trim()}"`);
  return `${head}${quoting}: ${quoted.join(" · ")}`;
}

/**
 * The identifying line per card, the caps, and the reason both exist now live in `card-lines.ts`
 * (imported at the top of this file as `cardLineOf` / `MAX_LINES_PER_RUN`).
 *
 * Moved there 2026-08-11 because the LIVE tool result (`chat-agent-loop.ts`) needed the identical
 * extraction and had been shipping without it — so the model could discuss a pack it made last
 * turn but not the one it had just made. Two copies of this map is exactly how that happens again.
 */

/**
 * Hydrated thread messages → the prior turns the chat agent replays, oldest→newest.
 *
 * Cards land in their own assistant row(s) immediately BEFORE the text row that announces them, so
 * walking in order and holding the cards seen since the last text/user row attributes them without a
 * join. `origin:"chat-agent"` is the confirmation, not the signal — the stamp exists for thread
 * rehydration, and is only trusted here alongside cards actually found in the rows just passed.
 *
 * Cards that NO stamped line picks up (an unstamped line, the creator's next message, or the end of
 * the thread comes first) were not the agent's run. Each such run becomes one record line, slotted
 * among the other pending records at the place it was stored, and flushes with them.
 *
 * WR-05 INVARIANT (unchanged): exactly ONE `markdown` block per message row, role attributed from
 * `msg.role`, so a conversational "turn" === a message and every cap on what this returns counts turns.
 * This builder is unsliced; the caps live on its callers: `openChatPriorTurns` below
 * (`.slice(-MAX_PRIOR_TURNS)`) and the rolling summary's window and fold (thread-summary.ts:
 * KEEP_ENTRIES, FOLD_AT_ENTRIES, CAP_ENTRIES). If multi-block markdown messages are ever introduced,
 * carry the role on the BLOCK before relying on this anchor.
 */
export function openChatPriorTurnsAll(hydratedMessages: HydratedMessage[]): ChatAgentPriorTurn[] {
  const turns: ChatAgentPriorTurn[] = [];
  // Cards seen since the last text turn — the runs the NEXT assistant text turn is announcing, if
  // it is the agent's stamped line; otherwise they become records (see `recordRuns`).
  let pendingRuns: PendingRun[] = [];
  // Non-generator skill results seen since the last text turn (see SKILL_BLOCK_RECORD). They are
  // flushed as their OWN turn immediately before the next conversational turn, which puts them in
  // the transcript at the moment they actually happened — and, crucially, still emits them when no
  // text turn ever follows (a skill run from the pill persists only its card).
  let pendingRecords: string[] = [];
  // Addresses of remix sheets recorded alongside `pendingRecords` in the SAME loop below — the
  // model's only channel to `blueprintId` + `variant` (phase 5's `revise_remix` tool). Flushed onto
  // the identical turn as the record lines, never as a turn of its own.
  let pendingSheets: Array<{ blueprintId: string; variant: number; hook: string }> = [];
  // The creator's last ask, replayed as the reconstructed tool arguments (the real args were never
  // persisted; this is what the run was actually about).
  let lastUserText = "";
  // Part 2: the chat model's question panel (an `ask-user` block, origin "model") seen since the last text turn. It
  // rides the next assistant text turn (the panel's own turn), or becomes a turn of its own when the creator's
  // message comes first. A router panel is not replayed: the creator's next message carries what they picked.
  let pendingAsk: NonNullable<ChatAgentPriorTurn["askUser"]> | null = null;
  // Every model panel by its askId, so the user row that answers it (`answer.askId`) fills in its answer.
  const asks = new Map<string, { block: AskUserBlock; askUser: NonNullable<ChatAgentPriorTurn["askUser"]> }>();

  const flushAsk = () => {
    if (!pendingAsk) return;
    turns.push({ role: "assistant", text: "", askUser: pendingAsk });
    pendingAsk = null;
  };

  const flushRecords = () => {
    if (pendingRecords.length === 0) return;
    turns.push({
      role: "assistant",
      text: "",
      skillRecords: pendingRecords.slice(0, MAX_RECORDS),
      ...(pendingSheets.length > 0 ? { remixSheets: pendingSheets } : {}),
    });
    pendingRecords = [];
    pendingSheets = [];
  };

  // The pending runs no stamped line announced, turned into record lines and merged into
  // `pendingRecords` in stored order: a Test and a hooks run before the same line read back in the
  // order the creator made them.
  const recordRuns = () => {
    if (pendingRuns.length === 0) return;
    const ordered: string[] = [];
    let from = 0;
    for (const run of pendingRuns) {
      ordered.push(...pendingRecords.slice(from, run.at), runRecordLine(run));
      from = run.at;
    }
    ordered.push(...pendingRecords.slice(from));
    pendingRecords = ordered;
    pendingRuns = [];
  };

  for (const msg of hydratedMessages) {
    for (const block of msg.blocks) {
      if (isRecordedBlock(block.type) && msg.role === "assistant") {
        // A skill the creator ran in this thread. Not a tool call — a record of what is on screen.
        // `recordLineOf` owns the clip AND the try/catch (a thread predating a field must never
        // take the anchor down with it), so both this path and the live tool result degrade alike.
        const line = recordLineOf(block.type, block.props);
        if (line) pendingRecords.push(line);
        // A remix card ALSO carries an address, when its blueprint row actually persisted. A card
        // whose write failed had its `blueprintId`/`blueprintVariant` stripped by the run route
        // (api/tools/remix/run/route.ts:259-262) — that is a normal card, not an error, and simply
        // contributes no address here.
        if (block.type === "remix-card") {
          const props = (block.props ?? {}) as {
            blueprintId?: unknown;
            blueprintVariant?: unknown;
            adaptedHook?: unknown;
          };
          const blueprintId =
            typeof props.blueprintId === "string" && props.blueprintId.trim() ? props.blueprintId : null;
          const variant =
            typeof props.blueprintVariant === "number" &&
            Number.isInteger(props.blueprintVariant) &&
            props.blueprintVariant >= 0
              ? props.blueprintVariant
              : null;
          if (blueprintId !== null && variant !== null) {
            const hook =
              typeof props.adaptedHook === "string" && props.adaptedHook.trim()
                ? props.adaptedHook.trim().slice(0, 120)
                : "";
            pendingSheets.push({ blueprintId, variant, hook });
          }
        }
        continue;
      }
      const tool = CARD_BLOCK_TOOL[block.type];
      if (tool && msg.role === "assistant") {
        // Cards persist one block per card, in run order — collapse a consecutive same-tool run.
        const open = pendingRuns[pendingRuns.length - 1];
        const run = open && open.name === tool ? open : null;
        if (run) run.cards++;
        else pendingRuns.push({ name: tool, cards: 1, lines: [], at: pendingRecords.length });
        const current = run ?? pendingRuns[pendingRuns.length - 1]!;
        // The identifying line, capped in count and length. A card whose line is missing or not a
        // string is simply counted and not quoted — never a placeholder, which would read to the
        // model as a card whose text is literally "undefined". `cardLineOf` owns that rule for
        // both this path and the live one.
        const line =
          current.lines.length < MAX_LINES_PER_RUN ? cardLineOf(block.type, block.props) : null;
        if (line) current.lines.push(line);
        continue;
      }
      if (block.type === "ask-user" && msg.role === "assistant") {
        const parsed = AskUserBlockSchema.safeParse(block);
        if (parsed.success && parsed.data.props.origin === "model" && parsed.data.props.toolCallId) {
          // A second panel before any text: the first keeps its own turn.
          flushAsk();
          const askUser = { toolCallId: parsed.data.props.toolCallId, questions: parsed.data.props.questions, answer: null };
          pendingAsk = askUser;
          asks.set(parsed.data.props.askId, { block: parsed.data, askUser });
        }
        continue;
      }
      if (block.type !== "markdown") continue;
      const props = block.props as { text?: unknown; origin?: unknown; answer?: unknown };
      if (typeof props.text !== "string") continue;
      const role = msg.role === "assistant" ? "assistant" : "user";
      const dispatched = role === "assistant" && props.origin === "chat-agent" && pendingRuns.length > 0;
      // Not the agent's announcement: the cards since the last text row are the creator's own runs.
      if (!dispatched) recordRuns();
      // Records belong BEFORE the turn that follows them — they describe work already on screen.
      flushRecords();
      // A panel no line announced is the assistant's last act before the creator's message.
      if (role === "user") flushAsk();
      // The creator's answer to a model panel: the labels they picked, filled into the turn that asked.
      if (role === "user" && props.answer) {
        const answer = parseAskAnswer(props.answer);
        const asked = answer ? asks.get(answer.askId) : undefined;
        const resolved = asked && answer ? resolveAskAnswer(asked.block, answer) : null;
        if (asked && resolved?.kind === "model") asked.askUser.answer = resolved.summary;
      }
      // An assistant line after a panel is the panel's own turn: the line is the message that carries the call.
      // (Before a user line the panel was flushed above, so this is null there.)
      const askUser = pendingAsk;
      pendingAsk = null;
      turns.push({
        role,
        text: props.text,
        // `lines` is OMITTED when nothing was extractable, rather than sent as an empty array: the
        // loop then replays the byte-identical tool result it always did, so a card type with no
        // identifying line (or a pre-existing thread whose props differ) degrades to the old shape
        // instead of announcing an empty card list.
        ...(dispatched
          ? {
              toolRuns: pendingRuns.map(({ name, cards, lines }) => ({
                name,
                cards,
                topic: lastUserText,
                ...(lines.length > 0 ? { lines } : {}),
              })),
            }
          : {}),
        ...(askUser ? { askUser } : {}),
      });
      pendingRuns = [];
      if (role === "user") lastUserText = props.text;
    }
  }
  // A skill run at the very END of the thread — the commonest shape of all, because the creator
  // taps a skill and then asks about it. Without this flush that run is the one the model cannot see.
  // Cards at the end with no line after them (a skill-button run whose follow-up came back empty)
  // are records too: nothing announced them.
  recordRuns();
  flushRecords();
  // A panel at the very end: the creator's answer is the message being sent now (the route fills it in).
  flushAsk();

  return turns;
}

/**
 * The prior turns as the agent path replayed them before the rolling summary (and still does with
 * CHAT_THREAD_SUMMARY off, and for every caller that is not the chat route's window): the last
 * MAX_PRIOR_TURNS entries, older ones silently dropped. With the summary on, the route builds its window
 * from `openChatPriorTurnsAll` instead (thread-summary.ts `windowFor`).
 */
export function openChatPriorTurns(hydratedMessages: HydratedMessage[]): ChatAgentPriorTurn[] {
  return openChatPriorTurnsAll(hydratedMessages).slice(-MAX_PRIOR_TURNS);
}
