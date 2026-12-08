/**
 * tell-chat-stop.ts — tell the chat route a turn was stopped (`/api/tools/chat/stop`, turn durability
 * spec §4.2). The route sets a flag by the turn's id, which the streaming turn reads at its next check,
 * whether or not this tab holds its request.
 *
 * Two callers: the live chat stream's Stop (`use-chat-stream.ts`, before it aborts its request) and a
 * chat reopened mid-run (composer.tsx, the reopened wait: no request of its own, only the turn's id kept
 * on its question). Never rejects: a lost call leaves the turn to run on, as a lost Stop always did.
 */
export function tellChatStop(turnId: string): Promise<unknown> {
  return fetch('/api/tools/chat/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ turnId }),
  }).catch(() => undefined);
}
