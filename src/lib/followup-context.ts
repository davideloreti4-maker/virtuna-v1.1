'use client';

/**
 * FollowupContext — the "send a follow-up chip into the thread" handler, provided once by the
 * composer and read by every skill view's <FollowupRow> (chat-followups pills).
 *
 * Mirrors HookWriteScriptContext: the standalone skill views (Ideas/Hooks/Script/Remix/Explore/
 * Account) are rendered deep under the composer, and threading an `onFollowup` prop through all of
 * them (and every /dev/cards call site) is exactly the churn a context avoids. The composer wraps
 * its view region in a Provider carrying its chat-send handler; a view with no provider (the gallery)
 * simply renders the pills inert for visual review. ChatThreadView still passes its handler EXPLICITLY
 * (an explicit prop wins over the context) because it already owns it.
 */

import { createContext, useContext } from 'react';

import type { AskAnswerProps } from '@/lib/tools/blocks';

/**
 * `skill` carries the chip's DECLARED generator (chat-followups.ts `ChatFollowup.skill`) alongside
 * its sentence. It is optional and absent on every conversational chip, so a handler that ignores it
 * behaves exactly as before — but the composer forwards it, and the chat route pins the agent's first
 * tool choice to it. Without it a chip's subject-less sentence gets re-litigated as a vague ask and
 * nothing runs.
 *
 * `opts.cards` (Stage B, B2) is the PACK a `carryCards` chip refers to — the card lines of the turn
 * the chip sits under, extracted by the renderer that can see them (`cardLinesOf`). The composer
 * forwards it as the chat body's `cards` (one-brain flag); handlers that ignore it are unaffected.
 *
 * `opts.anchor` is the ONE piece a button was pressed on that the run should develop (an idea's
 * "Write hooks" sends the idea). Not a pack: the composer forwards it as the chat body's `anchor`,
 * and a follow-up carries one or the other.
 *
 * `opts.resumeOf` is "Retry the rest" on a cut-off turn (`TurnStatusLine`, spec
 * 2026-12-07-chat-turn-durability §4.5): `prompt` is that turn's own ask, and the id names the turn to
 * continue. The composer sends it as the chat body's `resumeOf`, with no skill and no new bubble: the
 * route writes no user row for it, so its answer joins the cut-off turn.
 *
 * `opts.answer` is an ask-back panel's answer (Part 2, `AskPanel`): `prompt` is its visible text (the picked label,
 * or a line per question), and the answer names the panel and its picks. The composer sends it as the chat body's
 * `answer`; the route reads it against the STORED panel and keeps it on the question row. That send reports how it
 * ended: `"refused"` when the weekly meter refused it before anything was saved, so the panel can be answered again.
 */
export type FollowupHandler = (
  prompt: string,
  skill?: string,
  opts?: { cards?: string[]; anchor?: string; resumeOf?: string; answer?: AskAnswerProps },
) => void | Promise<FollowupOutcome>;

/** How a follow-up's send ended, when the caller has something to undo (`useChatStream`'s start outcome). */
export type FollowupOutcome = 'refused' | undefined;

export const FollowupContext = createContext<FollowupHandler | undefined>(undefined);

export function useFollowupHandler(): FollowupHandler | undefined {
  return useContext(FollowupContext);
}
