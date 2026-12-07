# Chat turn durability: save every turn, and a Stop that stops

**Status:** design approved by the owner 2026-12-07 (all four product rules and all three design parts).
Not built. Piece 1 of the chat-experience work (engine review step 4,
`docs/HANDOFF-2026-12-06-engine-review.md`). The other pieces, in the owner's order: 2 progress while it
works, 3 regenerate and edit, 4 a rolling thread summary, 5 memory with a receipt.

Line numbers are as read on 2026-12-07 at `origin/main` `f28895b9a`; re-read before editing.

## 1. Why

The bar is Claude, ChatGPT and Perplexity (owner ruling 2026-12-06). Today the open chat
(`/api/tools/chat`) fails it in two ways that cost money, not just polish:

- **A turn that breaks loses everything the assistant made, paid cards included.** The assistant's rows
  are written only after the agent loop returns (`src/app/api/tools/chat/route.ts:716-748`). The loop
  bills a skill run when its cards are delivered (`src/lib/tools/chat-agent-loop.ts:1782`), so a throw
  after that point (`route.ts:781-784`) leaves a billed run with no cards in the thread, and the creator
  sees the raw provider message (`route.ts:783`).
- **Stop does not stop the server.** The client aborts the fetch (`src/hooks/queries/use-chat-stream.ts:237-245`);
  the route never reads `request.signal` and swallows write errors (`route.ts:473-475`), so the loop
  keeps running and spending, and if it finishes it saves the whole answer, which a reload then shows
  though the creator stopped watching.

## 2. The four product rules (owner, 2026-12-07)

1. **Stop keeps what the creator saw.** Exactly what was on screen at Stop (prose so far, any finished
   cards) stays in the chat, marked "Stopped". The server stops too.
2. **A paid run in flight at Stop is cancelled, with no charge.** Nothing from it is delivered or saved.
3. **Leaving without Stop finishes in the background.** A closed tab, a refresh or lost signal is not a
   Stop: the turn completes server-side and is waiting in the chat on return. This is the rule a thread
   switch already follows (`src/hooks/queries/use-let-go-run.ts:7-11`: "Stop is what ends a run").
4. **An error keeps what was delivered and offers "Retry the rest".** Delivered parts (paid cards
   included) are saved with a plain note, and Retry finishes the turn without re-running or
   re-charging what already landed.

## 3. Approach: save on every exit

Chosen over "checkpoint the prose every few seconds" (more writes, needs a position column) and "turns
as background jobs" (Lane 8d: new table and worker). The end-of-turn write stays, but it runs on EVERY
exit, from the route's own record of what it streamed; paid cards are written the moment they are
delivered. Accepted gap: a hard process crash (OOM, kill) loses that turn's unsaved prose. Never paid
cards.

## 4. Design

### 4.1 Turn identity

- The client mints a `turnId` (uuid v4) per send in `use-chat-stream.ts` `start()` and posts it with the
  ask. The route validates it (uuid shape; a missing one is minted server-side, so old clients keep
  working) and echoes it in the leading `meta` frame (`route.ts:480`).
- Every assistant row of the turn gets an id derived from the turnId: a name-based uuid (RFC 4122 v5
  layout, sha-1 of `turnId + ":" + part`, built with `node:crypto`; no new dependency). Parts:
  `run:<n>` (the n-th paid run), `blocks`, `text`, `status`. Rows are written with the existing
  insert-once helper (`src/lib/threads/messages.ts:134`, `insertMessageOnce`, which treats a duplicate id
  as already written), so a double exit or a retried write never duplicates a row.

### 4.2 Stop versus leaving

- **Stop, client side:** the turn shows "Stopped" at once (optimistic; frames still arriving are
  dropped), then `POST /api/tools/chat/stop { turnId }`, then the fetch is aborted. The abort waits for
  the stop call (bounded at ~1.5 s) so the flag exists before the server sees the disconnect.
- **The flag:** the stop route (signed-in user only) sets `chat:stop:<userId>:<turnId>` in Upstash Redis
  with a 15-minute expiry. Production has `UPSTASH_REDIS_REST_URL` / `_TOKEN`; the client in
  `src/lib/http/rate-limit.ts` shows the import pattern. Local dev has no Upstash: an in-process `Map`
  stands in (one dev server, one process).
- **Server side:** the route owns a `TurnControl` (an `AbortController` plus the turn's state). The flag
  is read (2026-12-07, final review): once when `request.signal` aborts (on Vercel only because the chat
  route opts in with `supportsCancellation` in `vercel.json`); at each round boundary after round 1 (no
  read before round 1, so the first token waits on nothing); right after a skill run returns; and every
  2 s while the loop works (`TurnControl.watch`), which covers a platform or proxy that never reports
  the disconnect. A Stop, the soft deadline or an unreadable flag saves the turn at once: the route
  does not wait for a loop still in a run (only for a run row already being written).
  - Flag set → the turn is stopped: the controller aborts, the model's token stream is cut, no further
    round or run starts.
  - Disconnect with no flag → the creator left: nothing stops. The request is kept alive from its first
    line (`keepAlive`, `src/lib/server/keep-alive.ts`, `after()` / Vercel `waitUntil`; 2026-12-07, final
    review): a hold registered before auth covers the steps before the stream exists (profile, thread,
    the user row, a resume's marker), and the turn's own work is registered as the stream is built, so
    the function lives until the turn is saved even with the tab closed. The hold is released on every
    way out. `send()` already drops frames once the stream is gone (`route.ts:473-475`).
  - Flag unreadable (Upstash error) → neither guess is safe: keep what was streamed and end the turn as
    **cut off** (§4.5), so the creator can Retry the rest.

### 4.3 What is written, and when

**Paid cards, at delivery.** Inside the loop's run branch (`chat-agent-loop.ts:1771-1789`), after
`skill.run` returns and the turn is not stopped: write the run's row (run header + cards, the same row
`route.ts:719-734` writes today) → bill (`deps.billing.bill`) → stream the blocks (`onBlock`). That is
the order the dedicated skill routes use (bill after `insertMessage`). The write goes through a new
loop dependency (`deps.persistRun(run, n)`), which the route implements with the derived id; the
route's end-of-turn write no longer writes run rows at all (`route.ts:719-734` goes). A failed write
throws before billing, so an unsaved run is never charged.

**Everything else, at exit.** Composed cards, sources, input fields and the prose are written once when
the turn ends, from the route's record of what it streamed (the blocks it sent through `onBlock`, in
order, and the prose it sent through `onToken`). Every exit takes this path:

| Exit | Prose written | Status block |
|---|---|---|
| done | today's assembly unchanged: closing-line rule (F-1), `stripLeakedReasoning`, `capRunawayProse` | none |
| Stop | what was streamed, through the same strip and cap | `stopped` |
| error | what was streamed, through the same strip and cap | `cut-off` (resumable) |
| soft deadline | the loop is aborted at 270 s of the route's 300 s `maxDuration`; same as error | `cut-off` (resumable) |

- On done the loop's result (`agentResult.text`, `uiBlocks`) is used as today; on the other exits the
  loop may not return, so the route's streamed record is the source. The prose of a stopped turn is
  exactly what reached the creator's screen, since `onToken` fires after the artefact and dash guards.
- **New block type `turn-status`** in `src/lib/tools/block-registry.ts`, validated like every block:
  `{ status: "stopped" | "cut-off" | "resumed", turnId, deliveredSkills?: string[] }`.
  `deliveredSkills` (on `cut-off`) lists the skill keys whose cards were saved, for §4.5.
- **Reload order is unchanged:** run rows as delivered, then the blocks row, then the prose row, then the
  status row. A stopped turn with nothing streamed writes only the status row.
- The user turn is still written before the stream opens (`route.ts:453-461`); a resume writes none
  (§4.5).

### 4.4 A paid run at Stop

- The loop takes the turn's `AbortSignal` (`ChatAgentStreamDeps.signal`). It is checked at every round
  boundary, before each tool call (so before admitting a run, ahead of `deps.billing.gate`, and before
  any free tool), before a sources card, and when the run returns, after a flag read (before persist,
  bill and deliver; 2026-12-07, final review); it is passed to `streamComplete` so the model's stream
  stops mid-token.
- A run that returns after Stop is discarded: no row, no bill, no frame. **v1 does not cancel the run's
  own model calls mid-flight**: they finish in the background and are thrown away (about one to two
  cents on qwen4-max). Plumbing the signal into the runners' Qwen calls is a later step.
- A creator who LEAVES (no flag) gets the run finished, saved and billed, as rule 3 says.

### 4.5 Errors and "Retry the rest"

- The creator never sees a provider's raw message. The `error` frame carries one plain line, "The answer
  was cut off."; the raw message is logged with the turnId (`createLogger`, module `tools.chat`).
- A cut-off turn shows what was delivered, the note, and **Retry the rest**.
- **Last turn only (owner ruling 2026-12-07).** Retry the rest is offered only while the cut-off turn is
  the thread's last turn and no run is in flight. The marker and the continuation are appended at the
  thread's end, so after a newer question they would be read back under that question.
- Retry the rest posts the original ask with `resumeOf: <turnId>`. The route:
  - checks the turn belongs to this user's open thread, is the thread's LATEST `cut-off` turn that no
    `resumed` marker names, and that no user row follows it (anything else → 409, and the client hides
    the button);
  - writes no user row;
  - replays the thread as saved, so the model sees the cut-off turn's cards on screen and its prose so
    far (`openChatPriorTurns`, unchanged), plus one app note: "Your previous answer was cut off. Continue
    it from where it stopped. The cards on screen are already delivered; do not make them again.";
  - **Words only if cards landed (owner ruling 2026-12-07).** If any card landed anywhere in the chain
    (`deliveredSkills` non-empty), the resume binds **no paid skill at all**, not only the delivered
    ones: a live resume of a hooks turn otherwise ran ideas, charged a credit and called them "fresh
    hooks". The model is told the content tools already ran and to finish in words; a call to a paid
    skill is answered "already ran" (one that landed) or "the creator can send a new message" (any
    other). A cut-off before any card binds skills as a normal turn, like a retry;
  - appends a `resumed` marker row (id derived from the cut-off turnId, written insert-once, so a second
    resume of the same turn is a 409), then the new rows under a new turnId. The renderer hides Retry
    when a later marker names the turn.
- A resume that itself breaks is cut off again and offers its own Retry the rest. A resume chain
  inherits the delivered skills: a resume's own cut-off row lists the union of the skills it inherited
  and the ones it delivered, so no skill delivered anywhere in the chain runs again.

### 4.6 Client

- `use-chat-stream.ts`: mints the turnId; `stop()` becomes "mark Stopped, call stop, then abort"; the
  `meta` frame's turnId is kept with the run; `resumeOf` is sent by Retry the rest.
- `turn-status` renders in the new-look thread (`src/components/thread-next/`): `stopped` → a quiet
  "Stopped" line under the partial turn; `cut-off` → "The answer was cut off." and a Retry the rest
  button; `resumed` → nothing. Legacy look: the same two lines in its own components, no restyle.
- After any exit, the refetched thread matches what was on screen.

## 5. Testing

Fakes only at the I/O boundaries: the Qwen stream, Supabase, Upstash, the billing ledger. The route,
the loop, the block registry and the turn control run for real.

- Each exit (done, Stop, error, soft deadline) writes exactly the parts that were delivered, in order,
  with the right status block.
- A paid run's row is written before its bill; a failed row write means no bill.
- A run that returns after Stop: no row, no bill, no frame.
- A disconnect without a flag: the turn completes and saves (keepAlive registered).
- An unreadable flag: the turn ends cut off.
- A resume: writes no user row, binds no paid skill once cards landed (§4.5), appends a `resumed` marker and then its rows
  after the cut-off turn; a second resume of the same turn, a resume of an older or another user's turn,
  or one after a newer question → 409.
- Derived ids: writing any part twice leaves one row.

**Live, local dev, e2e user, no Apify** (`LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false`):
Stop mid-prose; Stop mid-hooks run (check: no new ledger row for that run); close the request without
Stop (the full turn is saved); Retry the rest after an injected error (a dev-only fault switch, read
only when `NODE_ENV !== "production"`, that throws after the first round). Browser check of both status
lines in the new look.

## 6. Out of scope

Progress frames while it searches, reads or composes (piece 2); regenerate and edit (piece 3); prose
lost to a hard crash; cancelling a runner's model calls mid-flight; a job table and resumable live
streams after a refresh (Lane 8d).
