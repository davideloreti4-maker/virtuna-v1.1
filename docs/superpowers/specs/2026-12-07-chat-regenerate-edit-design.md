# Chat regenerate and edit: try the last turn again, edit its question, keep every version

**Status:** design approved by the owner 2026-12-07 (five product questions, the approach and all three
design parts). Not built. Piece 3 of the chat-experience work (engine review,
`docs/HANDOFF-2026-12-07-engine-review.md` §3; blueprint Lane 6,
`git show lane/chat-parity:docs/HANDOFF-2026-08-21-chat-parity-execution.md`). Piece 1 is turn durability
(#664), piece 2 step progress (#673), both live; pieces 4–5 are a rolling thread summary and memory with a
receipt.

**Base:** `main` at `6927ba64e`, branch `claude/chat-regenerate-edit`. Line numbers are as read there;
re-read before editing.

New look only for everything drawn (`NEXT_PUBLIC_NEW_LOOK`, on in production). Flag off must render exactly
as before: it gets no buttons, and the version resolver (§4) leaves a thread without versions untouched.

## 1. Why

The bar is Claude, ChatGPT and Perplexity (owner ruling 2026-12-06). All three let you try an answer again
and edit what you asked; Claude and ChatGPT keep every version behind ‹ 1/2 › arrows. Attila today:

- **No Try again on an answer that worked.** Retry exists only on a failed run (`RunError`,
  `thread-turn-next.tsx:694-705`) and as "Retry the rest" on a cut-off turn (`turn-status-line.tsx`).
  `streamed-text.tsx:21-22` says why: "there is no way yet to replace an answer on the server".
- **No edit of a sent question.** The bubble is plain text (`user-turn.tsx:147-149`).
- **A plain re-send duplicates the question.** The route stores the ask through
  `insertUserTurnUnlessRepeat` (`route.ts:580`), which skips only when the thread's last row is that same
  question; after an answer it stores a second bubble.
- **A finished turn has no stored id.** Turns are rebuilt on reload by row order alone (`orderedTurns`,
  `rehydrate-thread.ts:121`); the client-minted `turnId` survives only in a stopped or cut-off turn's
  `turn-status` row.
- Copy exists under a word answer (`AnswerActions`, `streamed-text.tsx:110`). Thumbs do not.

## 2. Owner rulings (2026-12-07)

1. **Last turn only, versions kept.** Try again under the last answer, Edit on the last question; both re-run
   that turn. The old version stays saved and on screen behind ‹ k/n › arrows. No schema change.
2. **A paid turn re-runs and charges again.** Try again on a hooks / ideas / script turn runs the turn fresh:
   the gate and the bill apply as usual, as if the ask were typed again.
3. **Thumbs come later**, as their own piece with the outcome-loop work that will read them.
4. **The version on screen is what continues.** Flipping the last turn's arrows saves the choice; the model
   replays the version shown and the chips follow it. Once a newer question is asked the turn stays on the
   chosen version; its arrows remain for looking back only.
5. **Edit is inline in the bubble**, as in Claude and ChatGPT. Its pencil sits beside the bubble, on its start side (owner, during the build).
6. **Approach A and the three design parts approved as presented** (server, screen, errors and
   verification), including the live sample (§10.2): four turns, one paid. Added in writing, for review:
   answering a failed version in place (§5.1 step 4), the file map (§8), the out-of-scope list (§9).

## 3. Approach

**A. Append-only versions** (chosen). Nothing is deleted or rewritten. A Try again or an Edit stores a new
user row whose markdown block names the question it replaces (`replaces`), then its answer rows as any turn
does. A flip appends a small marker row naming the chosen version. One pure resolver (§4) groups linked
turns into versions and picks the current one; the server's prior turns and the client's turns both go
through it. Saves keep their `messageId:index` refs (`blockRefId`, `rehydrate-thread.ts:53`) and text-sim
seals keep their keys, because the old rows stay.

Rejected:
- **B. Mark old rows superseded in their bodies.** Rewrites rows that saves and seals point at, and cannot
  say "flipped back to version 1".
- **C. A table or columns** (`version_group`, `superseded_at`). Cleanest model, but a migration on the
  shared prod database (`supabase db push` is unsafe here); ruling 1 is no schema change.
- **D. Versions only in the browser.** Lost on reload and on another device.

## 4. Rows and the resolver

### 4.1 The version link

`MarkdownBlockSchema.props` (`blocks.ts:45-55`) gains `replaces: z.string().uuid().optional()`. Only a user
row written by the chat route's replace mode (§5.1) sets it: the `messages.id` of the user row of the version
it replaces. zod strips unknown keys on rehydration (`loadMessages` returns the parsed block), so the field
must be in the schema or it vanishes on read.

### 4.2 The choice marker

A new block `turn-choice`, `{ type: "turn-choice", props: { chosen: uuid } }`, in an assistant row: the user
row id of the version chosen. Registered like every block (`blocks.ts`, `block-registry.ts`), listed as a
non-record block in `on-screen.ts` (the reachability drift test requires every type classified), and drawn
as nothing by both renderers. Written by the choice route (§5.2) and by a chat send that carries a choice
(§5.1, step 3).

### 4.3 `resolveVersions` (new, `src/lib/threads/turn-versions.ts`)

Pure, no server imports, on the minimal row shape `{ id, role, blocks: {type, props}[] }` in stored order (the
server's `HydratedMessage[]` and the client's `RehydrateMessage[]` both fit).

1. **Segments.** A segment is a user row and the assistant rows after it up to the next user row (the
   grouping `orderedTurns` already uses). Rows before the first user row form a leading segment with no
   question. `turn-choice` blocks are removed from every segment (rows left empty are dropped).
   *Final review 2026-12-08:* a non-user row belongs to the version of its turn that was current when it
   was stored (the newest member's user row or a later marker naming a member of that turn, whichever came
   last so far), not to the newest by place; so a row stored after a flip back lands in the version shown.
2. **Groups.** A segment whose user row's markdown carries `replaces: X` joins the group of the segment whose
   user row id is X. A link to a row not in the thread, or to a non-user row, is ignored: the segment stands
   alone. A group's versions are its members in stored order (version 1 is the oldest).
3. **Current version.** Whichever came last in stored order: the newest member's user row, or a
   `turn-choice` marker naming a member. So a new version is current when made, a flip back to version 1
   makes version 1 current, and a version made after that flip is current again. A marker naming a row
   outside every group is ignored.
4. **Output.** The thread's rows on the **current path** (each group replaced, at its first member's place,
   by its current member's rows; markers gone), plus, per group, its members and the current index. A thread
   with no `replaces` link and no marker resolves to its own rows unchanged.

Groups are joined by ids, not by place, so a late row (a left turn's rows landing after a newer question,
pre-existing, handoff 2026-12-07 §2) is no worse than today.

## 5. Server

### 5.1 `/api/tools/chat`: replace mode

The body takes two new optional fields, open chat only (persona and meet requests ignore both, as they
ignore `resumeOf`, `route.ts:421`):

- `replaces: uuid`: the user row id of the version this send replaces (a Try again or an Edit).
- `chosen: uuid`: the version of the last turn shown on screen when this send was made (§6.5).

In order, after `loadMessages` (`route.ts:505`):

1. **Refusals.** `replaces` with `resumeOf` → 409. `replaces` that is not a member of the thread's **last**
   group (by `resolveVersions`): 409 "nothing to replace" (a newer question, another thread's id, a stale
   screen). With dispatch off → 409, as a resume is (`route.ts:469`).
2. **The choice.** A `chosen` that is a member of the last group and is not its current version: a
   `turn-choice` marker is written (`insertMessageOnce`, id `deriveRowId(turnId, "choice")`) and applied to
   the loaded rows before anything reads them. A `chosen` that names anything else is ignored: a stale
   choice never blocks a send. A replace-mode send ignores `chosen`: the version it makes is current anyway.
3. **Prior turns.** `openChatPriorTurns` runs on the current path (`resolveVersions`), never the raw rows.
   With `replaces`, the whole last group is left out too: the new version is answered as if its question
   were asked for the first time, and never sees its siblings.
4. **The question row.** With `replaces`:
   - the named version has no answer rows and is the thread's last row, and the ask is its own text: it is
     answered in place (no new row, no new version). This is a Try again on a version whose run failed.
   - the thread's last row is a user row with the same text and the same `replaces`: that row is reused (a
     Retry of a replacement whose run failed: Retry mints a new turnId, so the id alone cannot tell).
   - otherwise a new user row `{ type: "markdown", props: { text, replaces } }` at `deriveRowId(turnId,
     "user")`, so a request processed twice writes one row.
   - Decided by one pure function, `planReplacement` (§4.3's module), so the rules are tested apart.

   The thread's title is not touched (`setThreadTitleIfEmpty` is write-once anyway).
5. **The skill pin.** A Try again names the version's skill when its current rows hold a `run-header` for
   `hooks`, `ideas` or `script` (the last one, `stampedSkillOf`): the client sends it as `skill`, the chip's
   field, so the route pins round 1 exactly as for a chip (`route.ts:828-834`), gates and bills it. An Edit
   sends no skill. A `read` turn is re-run unpinned. The pinnable list (`TRY_AGAIN_PINS`,
   `src/lib/thread-next/turn-ops.ts`) is one constant for the client and the route. A chip's question stores
   its skill and riders (`anchor`, `cards`); a Try again in its own words takes the skill back when the body
   names none, and the riders only when the pinned skill is the chip's own (#680 follow-up): pinned to another
   skill, it runs without them.
6. **A fresh seed.** A replace-mode turn passes a random seed (0 to 2³¹−1) instead of `CHAT_SEED`, so a
   Try again at temperature 0.3 (`chat-agent-loop.ts:1347`) is not a near-copy. The live sample (§10.2)
   checks that two answers differ.

Everything after is the turn as today: durability, Stop, the soft deadline, cut-off and Retry the rest.
Retry the rest stays last-turn-only: its `askedSince` check (`route.ts:545`) already refuses a cut-off
version once a later version's question is stored.

### 5.2 `POST /api/threads/[id]/turn-choice` (new)

Body `{ chosen: uuid, newest: uuid }`, both required (400). Auth, the CSRF guard, the thread named in the
path, which must be the creator's (not the open-chat pointer: a flip saved as the creator leaves the chat must
land in that chat, and the pointer has already moved). `chosen` must be a member of that thread's last group
(`resolveVersions`), else 409. `newest` is the group's newest member as the screen held it when the flip was
made; a newer member stored since → 409 (#680 follow-up): a Try again pressed while the flip was in flight,
or one from another tab, would otherwise have its late rows filed under the flipped version for good. Already
current → 200 with nothing written.
Writes one `turn-choice` row through `insertMessageOnce` with `touchThread: false` (§5.3): a flip is not a new
message and does not move the chat up the history list.

### 5.3 `insertMessageOnce` gains `{ touchThread?: boolean }`

Default true (today's `updated_at` bump, `messages.ts:154`). The choice marker passes false.

## 6. Client

### 6.1 Turns with versions

`orderedTurns` (`rehydrate-thread.ts:121`) runs on `resolveVersions`' current path and attaches the groups.
`RehydrateTurn` gains:

- `userMessageId: string | null`: the turn's user row id.
- `versions?: RehydrateTurn[]`: every version of its group, oldest first, each a full turn (question, blocks,
  origins, `userMessageId`); absent for a turn with one version.
- `versionIndex?: number`: the current version's index in `versions`.

The turn itself is its current version, so every existing reader of `persistedChatTurns` (the chips, refine
lookups, `cardLinesOf`, the audience label, the stopped and cut-off tail checks) sees the current path and
nothing else.

### 6.2 Which turn offers Try again and Edit (pure, `src/lib/thread-next/turn-ops.ts`)

The thread's last turn, nothing live (no chat or skill run streaming, no video tail running), when:

- its question is typed text: not a video file name (`isVideoFileName`) and not a link (the `LINK` rule in
  `user-turn.tsx`, exported);
- every block of the shown version is one the chat route writes: `markdown`, `composed-card`,
  `web-sources`, `corpus-references`, `hook-card`, `idea-card`, `script-card`, `multi-audience-read`,
  `input-request`, `run-header`, `turn-status`.

Every other door (a Simulate video, Remix from a link, an Explore grid, an account read, an edit card, a
profile read, a persona turn) keeps its own Retry and gets neither. A turn reached through the refine path
("make hook 1 punchier", `composer.tsx:3003-3065`) qualifies; its Try again goes through the chat with hooks
pinned, not through the refine route (accepted, §9).

### 6.3 The action row

One row per turn, `Copy · Try again · ‹ k/n ›`, under the turn's last part (after its status line and web
Sources row) and above the chips. Muted ink, 34 px targets, no fill until hovered, no accent: today's
`AnswerActions` look (`streamed-text.tsx:110-121`).

- **Copy**: today's rule (rulings 17): the turn's whole text, none for a closing line under cards, none while
  live. It moves out of `StreamedAnswer` into this row. For a turn whose last part is its text it sits where
  it sits today; under a web answer it now sits below the Sources row.
- **Try again** (circular-arrow icon, label "Try again", the house wording and the film's second action):
  on the turn §6.2 picks. Sends `replaces` = the shown version's user row id, its own ask, and its skill
  pin (§5.1, step 5), through the thread's one send path (`sendOrHold`), so a tap while the last stream
  closes is held like a chip. A tap that lands twice sends once (`useOncePerBurst`).
- **‹ k/n ›**: on any turn with more than one version. Disabled while any run is live.
- A row with nothing in it is not drawn.

### 6.4 The edit box

On the turn §6.2 picks: a quiet pencil (label "Edit") beside the question bubble, on its start side and
aligned to its bottom, in the room the 80%-wide bubble always leaves (owner ruling 2026-12-07, after the build
showed that "under the bubble" either covers the answer's first line, since the "Attila" label is
screen-reader only, or adds ~38 px that comes and goes at every send). It takes no layout space. Shown on hover
and focus-within with a fine pointer and always with a coarse one. Pressed: the bubble becomes a text
box of the same shape (radius, sunken tint, 80% width, now growing to the column), prefilled, caret at the
end, autosized, capped at 2,000 characters (the route's `MAX_MESSAGE_LENGTH`), and under it Cancel (quiet)
and Send (the ink button). Enter sends, Shift+Enter is a new line, Esc cancels and returns focus to the
pencil. An empty box cannot send; an unchanged one sends as Try again (its skill pin included). Send passes
`replaces` = the shown version's user row id and the new text, no skill.

### 6.5 The arrows

- **On the last turn the flip is the choice.** The shown version changes at once (the composer's
  `persistedChatTurns` takes the new `versionIndex`, so the chips and the other readers follow it); the
  choice is posted to `/api/threads/[id]/turn-choice` once flips have stopped for 600 ms, and at once when the
  chat is left (thread switch, unmount). A failed post is quiet.
- **Every chat send carries the shown version** of the last turn as `chosen` whenever that turn has
  versions (§5.1, step 2; the route writes a marker only when it differs from the stored current one), so a
  lost post can never leave the screen and the model on different versions. One place
  adds it: the stream hook reads it from a ref the composer keeps current.
- **On any other turn the arrows browse.** The shown version is that turn's own state; nothing is posted;
  a reload shows the version the thread continued from.
- The turn is keyed by its shown version's user row id, so a flip remounts it: a pack's open sheets and
  landing state never carry from one version to another. A flip never plays the landing.

### 6.6 The live replacement (composer)

- Try again and Send call the chat send with `replaces` (and `skill` for Try again), set the live question
  (`setLastUserTurn`) to the version's text, and take the room as a sent turn does (`showSentTurn`).
- While the replacement is live, the persisted last turn (the group being replaced) is not drawn; the live
  turn draws in its place with its arrows at `n+1/n+1`, disabled. Its question is drawn even though history
  holds the group (unlike "Retry the rest", `liveResumesHistory`).
- **Into history**: never by the turn count or the ask's words (a replacement adds no turn, and its words
  can equal the old version's). A finished replacement folds as any chat turn does (read, then reset). A
  stopped or cut-off one is in history once a read brings its `turn-status` row, named by its own turnId,
  which every early exit writes (`historyNamesTurn`, the rule a stopped "Retry the rest" already uses,
  `composer.tsx:2378-2398`). Then the live turn resets and the group comes back with the new version
  current.
- A replacement the route refuses (409) is quiet: the run ends as done, the fold reads the thread, the stored
  turn decides what is shown (the resume's rule, `use-chat-stream.ts:441-447`).

### 6.7 `useChatStream`

`start`'s `opts` gain `replaces?: string`, kept as the hook's `replaces` (null when the run replaces nothing,
cleared by `reset`); the hook gains a `chosenRef` it reads at send time (§6.5, never on a resume). It posts
both when set. A 409 on a replacement is quiet, as on a resume. `retry` replays the last start with its
`replaces` as it was (§5.1, step 4 keeps it from storing a second row); a cut-off replacement's Retry
continues it (`resumeOf`) without `replaces`.

## 7. Errors and edge cases

- **Stopped version:** saved "Stopped" as any turn; it offers Try again (its blocks include `turn-status`).
- **Cut-off version:** offers both: Retry the rest continues it, Try again starts over. A cut-off version
  that is not the newest offers no Retry the rest (the route already refuses it).
- **A replacement that fails before its answer:** the version shows its question with nothing under it after
  a reload; its Try again answers it in place (§5.1, step 4).
- **Credit wall** on a paid Try again: the dialog as today; the version keeps the model's refusal sentence.
- **Old tabs** on the previous build draw versions as separate turns until they reload. Nothing breaks.
- **Flag off:** no buttons. A thread with versions (made under the flag) draws its current path.
- **Sealed visitors** (the anonymous /go funnel) get the buttons; the route binds them no generator, as on
  any of their sends.

## 8. What changes, by file

| File | Change |
|---|---|
| `src/lib/threads/turn-versions.ts` (new) | `resolveVersions` (§4.3) |
| `src/lib/tools/blocks.ts`, `block-registry.ts`, `on-screen.ts` | `replaces` on markdown props; the `turn-choice` block |
| `src/lib/threads/messages.ts` | `touchThread` option |
| `src/app/api/tools/chat/route.ts` | replace mode, `chosen`, current-path prior turns, fresh seed (§5.1) |
| `src/app/api/threads/open/route.ts` | each turn's versions on the wire (§6.1) |
| `src/app/api/threads/[id]/turn-choice/route.ts` (new) | the choice route (§5.2) |
| `src/components/app/home/rehydrate-thread.ts` | turns with versions (§6.1) |
| `src/lib/thread-next/turn-ops.ts` (new) | which turn offers Try again and Edit (§6.2) |
| `src/components/thread-next/turn-actions.tsx` (new) | the action row (§6.3) |
| `src/components/thread-next/user-turn.tsx` | the pencil and the edit box (§6.4) |
| `src/components/thread-next/streamed-text.tsx` | Copy leaves `StreamedAnswer` for the row |
| `src/components/thread-next/thread-turn-next.tsx`, `src/components/thread/thread-turn.tsx`, `persisted-thread-stream.tsx` | versions, the shown version, the row, the turn ops context |
| `src/hooks/queries/use-chat-stream.ts` | `replaces`, `chosenRef` (§6.7) |
| `src/components/app/home/composer.tsx` | the ops context (Try again, Edit, choose), the live replacement and its handover (§6.5, §6.6) |
| `src/lib/library/library-page.ts` | the Library row counts each turn's current version only (#680 follow-up) |

## 9. Not in scope

- Thumbs (ruling 3), thread search, the composed card's action bar, LLM thread titles (Lane 6's other items).
- Editing or retrying any turn but the last, and forking the thread (ruling 1).
- A refine turn's Try again re-running the refine route: it runs through the chat with hooks pinned.
- Retitling the thread when its first question is edited.

## 10. Verification

### 10.1 Tests (real behaviour; mocks only at the Qwen and Supabase boundary, as the route tests do)

- `resolveVersions`: a thread with no versions is unchanged; v1/v2/v3; a choice for an older version, then a
  new version after it; a choice naming a stranger; a link to a missing or non-user row; a group mid-thread
  with newer turns after it; a stopped and a cut-off version; a leading segment with no question.
- The chat route: replace accepted only for the last group, 409 otherwise and with `resumeOf`; prior turns
  on the current path and without the group; the new user row carries `replaces`; answered in place; a retry
  reuses the row; the skill pin; a non-default seed; `chosen` writes a marker only
  when it changes the current version and is ignored when stale.
- The choice route: guards, no `updated_at` bump.
- `orderedTurns` with versions; `openChatPriorTurns` on the current path.
- RTL: the action row (which turn gets which buttons, none while live); the edit box (Enter, Shift+Enter,
  Esc, empty, unchanged); the arrows (choose on the last turn, browse elsewhere, disabled while live).
- The composer handover: the old group hidden during the replacement, drawn once after the fold, also after
  Stop and a cut-off.

### 10.2 Live

tsc, the full suite, `next build`. Then a signed-in run on a local dev server (new look on,
`LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false`, `APIFY_TOKEN` unset), raw-Playwright screenshots at
desktop and phone width (one browser context per viewport). Four turns, one paid (owner approved):

1. A word question, then Try again: two answers, different words (the fresh seed).
2. Edit that question: arrows read 3/3, the edited question above its answer.
3. Flip to version 1, then ask "what did you just tell me?": the answer quotes version 1.
4. "Give me hooks for X", then Try again: a new pack (paid, about one credit).

Then a PR; merge only on the owner's word (merging deploys to production).
