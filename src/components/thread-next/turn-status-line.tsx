'use client';

import { useFollowupHandler } from '@/lib/followup-context';
import { CUT_OFF_LINE } from '@/lib/net/run-failure';
import { useResumeSent } from '@/lib/thread-next/resumes-sent';

import { useOncePerBurst } from './use-once-per-burst';

/**
 * How a chat turn ended, when it did not simply finish (spec 2026-12-07-chat-turn-durability §4.6):
 * one quiet line under what the turn delivered, in the muted ink, with no accent.
 *
 * - `stopped`: "Stopped". The turn keeps what was on screen at Stop; there is nothing to retry.
 * - `cut-off`: "The answer was cut off." and, while the turn is resumable, "Retry the rest": the
 *   turn's own ask sent again through the thread's one way to send a follow-up
 *   (`useFollowupHandler`), naming the turn (`resumeOf`), so the route continues it without running
 *   or charging again what already landed. A resume costs a run: a tap that lands twice sends one
 *   (`useOncePerBurst`), and once this tab has sent it the button goes (`useResumeSent`), as it does
 *   when the route refuses it. Outside the composer (a dev page) and for a turn with no ask, no button.
 */
export function TurnStatusLine({
  status,
  turnId,
  resumable,
  ask,
}: {
  status: 'stopped' | 'cut-off';
  turnId: string;
  resumable: boolean;
  ask: string;
}) {
  const send = useOncePerBurst(useFollowupHandler());
  const sent = useResumeSent(turnId);
  if (status === 'stopped') return <p className="text-body text-foreground-muted">Stopped</p>;
  const onRetry =
    resumable && !sent && send && ask.trim() ? () => send(ask, undefined, { resumeOf: turnId }) : undefined;
  return <CutOffLine onRetry={onRetry} />;
}

/**
 * The cut-off line itself, shared by the saved turn (`TurnStatusLine`) and the live run the route has
 * just cut off (the turn's own Retry, `ThreadTurnNext`), so the two read the same. Its button is the
 * turn's quiet action, as Copy under an answer is (`AnswerActions`): the muted ink, no fill until
 * hovered.
 */
export function CutOffLine({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="flex items-center gap-3 text-body text-foreground-muted">
      <span>{CUT_OFF_LINE}</span>
      {onRetry ? (
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-foreground-muted transition-colors duration-150 hover:bg-hover hover:text-foreground"
          onClick={onRetry}
        >
          Retry the rest
        </button>
      ) : null}
    </div>
  );
}
