'use client';

import { useFollowupHandler } from '@/lib/followup-context';
import { CUT_OFF_LINE } from '@/lib/net/run-failure';
import { useResumeSent } from '@/lib/thread-next/resumes-sent';

import { Chip } from '@/components/ui/chip';

import { RetryIcon } from './answer-icons';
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
 * just cut off (the turn's own Retry, `ThreadTurnNext`), so the two read the same. Its button is a chip with
 * the retry mark (design pass 2026-12-10): as the muted words with no fill until hovered it read as more of
 * the sentence on a touch screen, which has no hover, and this is the one way on from a cut-off answer.
 */
export function CutOffLine({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body text-foreground-muted">
      <span>{CUT_OFF_LINE}</span>
      {onRetry ? (
        <Chip surface="card" onClick={onRetry} className="gap-1.5 text-foreground">
          <RetryIcon size={15} aria-hidden className="shrink-0" />
          Retry the rest
        </Chip>
      ) : null}
    </div>
  );
}
