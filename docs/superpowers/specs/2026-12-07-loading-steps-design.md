# Loading steps: every run waits on its real checkpoints, and a chat left mid-run shows them again

Date: 2026-12-07 · Owner-approved design (brainstorm 2026-12-07, 21:10–22:00) · Branch `claude/loading-steps`

This is PR A of the loading work. It takes over §3 of the skills spec
(`2026-12-07-skills-proven-video-and-steps-design.md`, worktree `skills-ui-ux-polish-7d9041`, whose §3.3a
and §3.3b revisions are uncommitted there) and the 18-task plan written for it
(`docs/superpowers/plans/2026-12-07-chat-process-steps.md`, untracked there). Everything this PR needs
from those two files is restated below, so this spec stands alone.

## 0. Why, and who builds it

The owner, 2026-12-07: bring back "the nice loading states with checkpoints, separate from the skill
cards, with video thumbnails, profile pictures, thinking steps, like it used to be on the old platform"
on every skill and on chat turns, to the bar of Claude, Claude Code and Perplexity
(`chat-experience-bar-claude-chatgpt-perplexity`). Loading is the top priority ("really important").

Today the new look (`NEXT_PUBLIC_NEW_LOOK=true`, live) waits on one line whose words swap
(`RunStatus`, `run-status.ts`), a row of 16 × 22 covers, and for some skills the result card drawn as an
outline (`answer-outline.tsx`). Earlier steps vanish. A creator who leaves a chat mid-run and comes back
sees "Thinking", or nothing.

### Owner rulings this design follows

From the skills session (memory `skills-one-proven-video-per-run`), all 2026-12-07:

1. Real-event steps while any run works; when the answer lands they collapse to one line ("Built on
   @handle · 4 steps ›"); a tap reopens them.
2. The wait is separate from the result: no result card, outline or skeleton while a run works.
3. No numbers in step words. The one number is the picked video's own views.
4. Remix and explore keep their full steps after a reload, like every other run.
5. A run that failed while the creator was away shows the steps it reached, with a cross where it
   stopped.
6. Plain chat turns collapse too ("Searched the web · 3 steps ›") and keep #673's web Sources row under
   the answer. This supersedes #673's ruling "step frames are live only".
7. Known bug to fix: start a run, leave the chat, come back mid-run: the wait is gone.

From this brainstorm (21:10–22:00):

8. **This session builds the loading work**, adapting the inherited plan. The skills session keeps
   PR #674 (engine) and PR 2 (skills UI). Recorded in the shared notes folder.
9. **Two PRs.** PR A (this spec): the steps UI, every run that streams today, the text test's stream,
   and the leave-and-return fix. PR B right after: predict, simulate, profile and read
   (`/api/tools/{predict,simulate,profile,read}`) stream their real phases. Until PR B they wait on
   "Thinking", as today.
10. **Pictures at the old rail's size**, not today's 16 × 22: cover chips with the handle and one stat
    (§1.2).
11. **The find step shows the videos the run compared** before it picked one (§2.2), not only the
    picked one.

Standing rules kept: monochrome, no accent on any part of the wait (CLAUDE.md "Accent dosage"); no
invented step and no count of what was scraped or pulled in loading copy (2026-08-05, 2026-12-05,
memory `no-pipeline-counts-in-loading-copy`); evidence shows input claims only (`evidence.ts` honesty
rules); a source is called proven with a number only past the 3× bar (WARRANT vs CLAIM); new-look code
only, flag off renders exactly as before; three models only, and this PR adds no model call.

## 1. What the creator sees

### 1.1 The wait is a list of steps

While a run works, the assistant's turn shows the run's steps and nothing else:

```
 ✓  Looked through proven videos
    ▌▌ ▌▌ ▌▌ ▌▌ ▌▌                         ← covers of the videos it compared
 ✓  Picked the video to build on
    ┌────┐ @foodfitmaya
    │ ▶  │ 2.1M views                      ← the picked video's chip
    └────┘
 ⁘  Writing hooks on its shape                          about 20 s
```

- **Icon column (14 wide).** The active step carries the chat's own working mark (`AudienceMark`,
  `state="working"`, at 14 as `RunStatus` draws it; owner 2026-12-04 made it the mark of a working run). A done step: a check
  (14, muted ink). A step that did not finish: a quiet cross (14, muted ink). Several steps may be active
  at once (the account read's two phases race); each carries the mark.
- **Words.** A checkpoint subheadline per step, 15 / 21 (`text-ui`). The active step's words in the
  primary ink at 520; the rest in the secondary ink. A search's question follows its words after a
  colon, in the muted ink, as #673's live line says it ("Searched the web: best time to post").
- **Evidence** under the words, 6 below them (§1.2).
- **Time.** "about 20 s" at the right of the latest active step only; "taking longer" once twice the
  usual length has passed (`USUAL_S`: hooks 20, ideas 30, script 30; other runs show none). Counted
  from the run's start, which survives a reload (§4).
- Steps arrive in order and stay. 10 between steps. A polite live region while the run works.
- **Before the first step** the wait is today's one line (`RunStatus`: "Thinking", or the run's own
  words, with the mark). It is not a step and is never stored. A run that has no steps yet (and every
  PR B run) keeps it.
- **No result card, outline or skeleton** is drawn while a run works, on any run. This retires the
  outline-under-the-status pattern (`outlineOf`) from the thread. `AnswerOutline` and `outlineOf` stay in
  the tree unused (deleting files needs the owner's word; a follow-up).

### 1.2 Evidence: chips at the old rail's size

Every picture comes off the run's own payload; a picture that fails to load becomes a plain tile in
`surface-sunken` and keeps its slot. At most 5 pictures and 4 pages per step. Pictures are hidden from
screen readers; the words carry the meaning.

| What the step touched | How it is drawn |
|---|---|
| Several videos (the compared videos; explore's found videos; an account's recent posts) | A row of 9:16 covers, 28 × 50, radius 4, 4 apart. Pictures only: no handle, no number. |
| One video (the picked source; remix's post) | A chip: cover 36 × 64 (radius 6) beside two lines: `@handle` (13 / 18, primary ink) and one measured stat ("2.1M views", muted). The chip links to the original (new tab, `rel="noopener noreferrer"`) when the payload carries a safe link. |
| One account (the creator's own profile) | A chip: round avatar 28 beside `@handle` and one stat ("48K followers"). |
| Pages (a web lookup's sources, a page read) | Chips 18 tall, `surface-sunken`, radius 6: the site's own icon (12, fetched from `https://<domain>/favicon.ico` with `referrerPolicy="no-referrer"`, never a third-party favicon service; a missing icon is a plain tile) and the domain. |
| Frames (on a step: the account read's recent post covers, built with `buildFrameEvidence`) | Drawn as covers, 28 × 50, in their order. The video test's keyframes never reach a step (its running card keeps them). |

On a 390 phone the rows wrap; nothing scrolls sideways (five covers take 156 px).

### 1.3 When the answer lands

- The list folds to **one quiet line above the answer**: 13 / 18, muted ink, and a chevron.
  - A run with a picked source: "Built on @handle · N steps".
  - Any other: the first step's words, then the count: "Searched the web · 2 steps".
  - A tap opens the list in place (not a live region); another tap folds it.
- The list stays open after the answer while a step still works, after a live error, or when a stored
  step failed (the cross shows where the run stopped).
- Chat keeps #673's web Sources row under the answer, unchanged.
- A turn with no steps draws no line. No duration is stored or shown (owner 2026-12-06 skipped a
  "Took 0:32" receipt).

## 2. Where the steps come from

### 2.1 The wire

A new SSE frame, additive on every route that streams:

```
event: run-step
data: { id, words, status: "active" | "done" | "failed", evidence?: { items?, source?, query?, pages? } }
```

Upserted by `id`; a status change re-sends the id with past-tense words ("Searching the web" →
"Searched the web"). `run-step` is a new name because `step` belongs to #673's live line.
`parseRunStep`-style total parsing: a malformed frame is dropped, never thrown.

**The server derives the steps; the client only applies frames.** One recorder wraps each route's
`send`. Every frame it already sends (`stage`, `evidence`, `source`, `dispatch`, #673's `step`, `block`,
`error`) still goes out unchanged, so the old look and #673's live line are untouched; the recorder may
derive `run-step` frames from them. All step words live in one table (`src/lib/run-steps/derive.ts`), so
a skill the chat dispatches and the skill's own route say the same thing. The chat route's recorder
sends through the turn's own gate (`fromLoop`): after Stop or the deadline nothing is sent or kept.

### 2.2 The compared videos (one engine addition)

In single-source mode (#674), `gatherCorpusForRun` retrieves several rows and `pickSource` keeps one;
today only the kept one reaches the wait. A new optional callback, `onFind({ carried, items })`, reports the
rows the pick chose from, before the pick:

- from `finalize` when `input.single`: the rows passed to it; if the run falls back to
  `nearestProven`, its wide rows instead (they are what the pick compared);
- on the carried-source path (`pinnedSourceId`) it reports `carried: true` with no covers, at once (nothing
  is compared); if the carried video can't be read, the retrieval that follows reports its rows with
  `carried: false`, and the later report wins;
- built with `buildVideoEvidence` rules (a row needs a safe cover; at most 5 kept), degrade-safe (a
  throw is logged and ignored, as `emitEvidence`).

The runners pass it to their route; **the route hands it to the recorder only**. It is never sent as an
`evidence` frame, so the old look's rail does not change. The covers say the rows were looked through,
which is true whether or not the run then fails.

### 2.3 Steps per run

Words describe what is done or read, never what the result will be. Each step comes from a server
event at its real boundary; the order below is the runners' real order (measured through the real
runners in the plan, never scripted from memory).

| Run | Steps |
|---|---|
| hooks / ideas / script | **find**: "Looking through proven videos" → "Looked through proven videos" + the compared covers (grounding stage lights it; it turns done when `source` arrives). **source**: "Picked the video to build on" + the source chip. **write**: "Writing hooks on its shape" / "Finding ideas in its format" / "Writing your script on its beats" → past tense. |
| — carried source (script or hooks reached from a card) | find: "Finding the video it was built on" → "Found the video it was built on" (no covers); source: "Building on the same video" + the chip; write as above. If the carried video can't be read, the run picks its own and the words say so. |
| — no source by the time writing starts (empty corpus, shed video) | find closes neutral: "No proven video to build on" (done, not failed; its covers dropped); write says plain "Writing hooks" / "Finding ideas" / "Writing your script". |
| — grounding off | write alone, plain words. |
| refine (one card) | "Rewriting the hook" / "Rewriting the idea". |
| remix | "Getting the video" (+ the post's chip) → "Working out why it worked" → "Reworking it for your audience". |
| explore | "Finding videos" (+ covers of what came back) → "Checking them against your audience". |
| account read | "Finding your profile" (+ the avatar chip) and "Reading your recent posts" (+ covers), racing; each phase's evidence on its own step. |
| text test (`/api/tools/react`, §5) | "Building your audience" → "Your viewers are watching" → "Counting who stops". |
| chat: web lookup | "Searching the web: {question}" → "Searched the web: {question}"; then "Read these pages" with the domains its sources name (cited and returned, #673's rule). |
| chat: page read | "Reading a page" → "Read a page" + the domain chip. |
| chat: library search | "Looking through proven videos: {query}" → past tense. |
| chat: a card | "Putting it in a card". |
| chat: a dispatched skill | that skill's own steps, in the same list. |
| chat: `read_concept` (skill `read`) | one dispatch-level step, "Reading it past your audience", until the run returns (its inner phases are PR B's). |

Never: a step the server did not report, a count of what was scraped or pulled, a step for the sort
("Ranking"), a guess at the result. "Working out why it worked" exists for remix only (single-source
hooks / ideas / script skip the adapt briefer: no event).

## 3. Stored with the turn

- The answer's row gains `body.steps` (the object body form, additive): the finished list. A reload
  draws the folded line from it.
- A chat turn that ends with no text row attaches the steps to its last row; Stop's early-end rows
  carry the list with the working steps closed as failed.
- A chat resume (`resumeOf`) writes no question row: its steps are live only.

No migration: `messages.body` is jsonb and every field is additive. `loadMessages` returns the new
fields; messages without them draw nothing.

## 4. Leaving and coming back mid-run

**Root cause (from code, 2026-12-07):** the live run's state lives only in the stream hooks inside
`Composer`. Leaving detaches the request (`use-let-go-run.ts`); the detached reader reads to the end but
drops every frame. The server stores only the question row until the answer lands, naming no skill, so
`loadPersistedBlocks` rebuilds the wait as `skill: "chat"`: "Thinking", no steps. The account read
stores its question only with the finished read (a return shows no wait at all); a video test shows
"Thinking" instead of its running card.

**(A) Same tab.** A per-tab store of left runs (module-level, like `let-go-runs.ts`), keyed by chat, one
per chat (a newer run replaces it): `{ skill, startedAt, steps }`. The seven stream hooks keep a run's
steps after it is let go and write them into the store instead of dropping frames. A returning chat
draws the live list from it.

**(B) Reload or another device.** The question's row gains `body.run = { skill, startedAt, steps,
ended?, analysisId? }`:

- written once at the start (naming the run), then on each step change, coalesced (at most one write in
  flight plus one queued): about 5–8 single-row updates per skill run, one extra per plain chat turn,
  each ~29 ms in dub1 and never on the run's critical path;
- a Retry restamps `startedAt`, so the 2-minute reopen window counts from the retry;
- read by the composer's existing 3-second reopen poll, which draws the list as stored.

Per run:

- remix and explore: their question is stored by the client (`/api/threads/user-turn`, now with
  `skill`); their routes keep the run on it through a writer that finds the chat's latest user row whose
  `run.skill` is theirs, started inside the 2-minute window, retrying the lookup until the row lands.
- account read: stores its question at the start, **new look only** (server-side `NEW_LOOK_ENABLED`;
  flag off keeps today's store-with-the-read path exactly). Every exit that delivers no read takes the
  question back out, after its error frame goes out.
- video test: its question names `test` at once; the analyze route stamps `analysisId` on it only when
  the chat's latest question is a `test` run started within 60 s, retrying once after 2 s. A return draws
  the running video card (`VideoRunning`); without an id, "Thinking" as today.
- **A failed run on return:** a question whose `run.ended` is set and has no answer draws its stored
  steps, open, with the cross; no wait.

## 5. The text test streams its phases

`/api/tools/react` answers with SSE when the request sends `Accept: text/event-stream`, else the JSON it
answers today (the old look and onboarding stay on JSON). The stream sends the three phases as
`run-step` frames and ends with a `done` frame whose body equals the JSON body, so sealing is unchanged.
`text-sim.tsx` asks for the stream; the pack sheet's running label reads its live step. (The ring and the
row's "Testing" are the skills session's PR 2.)

## 6. Out of scope

- **PR B, right after:** predict, simulate, profile and read routes stream real phases;
  `read_concept`'s inner phases.
- The video test's running screen (`running.tsx`) stays as it is.
- The skills UI (source strip, row Test control, detail sheet): the skills session's PR 2.
- Deleting `AnswerOutline` / `outlineOf` (owner's word needed).
- A dataset-size figure in loading copy: none has a source in the data we query.

## 7. Testing and verification

Real behaviour; mocks only at I/O we cannot run (Qwen, retrieval, the web, `fetch`, Supabase through the
in-memory `fakeMessagesDb` wherever a write must be read back):

- Contract: frame parsing, the reducer (upsert by id, same array when nothing changed), the folded line's
  words.
- Deriver: every row of §2.3, including the neutral close, the carried source, the compared covers, and
  the no-numbers rule (no digit in any step word except the source's views).
- `onFind`: the compared rows' covers on the single path, the fallback's rows replacing them, `carried`
  on the carried path (then the rows when the pin fails); a throw is swallowed; no `evidence` frame
  carries them.
- Routes: one behavioural test per family through the real runner (hooks, chat, explore, account read,
  react stream, analyze stamp); a guard that every streaming route wraps its `send`.
- Stored progress: question row written at the start and on change, coalesced; answer row's steps; the
  account read leaves no orphan question; flag-off tests for the account read.
- Client: the stream hooks keep steps after let-go; left runs keyed by chat; the composer redraws the
  list after a chat switch, after leaving /home, and from the poll; a failed run on return; Stop sends no
  step after it.
- Components (jsdom, real components): `RunSteps` states, chip shapes and sizes, failed-image tiles,
  favicon `no-referrer`, no accent class anywhere; `StepsLine` fold / unfold, open with a failed step.
- `/dev/answers` wait fixtures on the new steps (free visual check).
- Guards green: `design-token-drift.test.ts`, `reskin-matte.test.ts`, `thread-next-guard.test.ts`.
- Gates: `tsc`, full suite, `next build`.
- **Live, signed in, on a local dev server** (`LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false`,
  `APIFY_TOKEN` unset, `NEXT_PUBLIC_NEW_LOOK=true`): a small paid sample, **its list agreed with the owner
  before any run**. Candidate list: a hooks run (wait and folded), the same left mid-run and reopened, a
  reload mid-run, a chat web question (wait and folded), a text test. Raw-Playwright screenshots at 390 and
  1440, dark. Then read back what was stored (read-only SQL). Stop the dev server when done.

## 8. Delivery

- Branch `claude/loading-steps`, cut from #674's head `2830dca3a` with `origin/main` merged in
  (`5a7e02ebe`). PR A cannot merge before #674. When #674 lands (squashed), rebase this branch's own
  commits onto main: `git rebase --onto origin/main 5a7e02ebe`.
- Plan: the inherited 18 tasks, adapted (this spec's chip sizes, compared videos, the mark on active
  steps, the find-step words, the branch), written to `docs/superpowers/plans/2026-12-07-loading-steps.md`.
- Built by subagent-driven development: an Opus implementer per task, a review after each, a
  whole-branch review, one fix wave.
- tsc + full suite + `next build` before any push. A PR only after verification; merge only on the
  owner's word (merging deploys to production), then confirm the production build is Ready and aliased.
- PR B follows.

## 9. Revision 2026-12-08: the rail, and the proof as big as it fits

After the live sample the owner ruled the list "not 100% right" and pointed at the OLD platform's rail
(`thread/progress-checklist.tsx`: "the ones I was talking about the whole time") and at Claude's own
loading states. This section replaces §1.1's icon column and §1.2's sizes; everything else stands.
Sketched on `/dev/answers` (states w1–w7, wa, wap, wl, wc, wo, wf, wt; screens
`.superpowers/sdd/2026-12-07-loading-steps/verify/rail/`), approved by the owner 2026-12-08.

- **The rail.** One row per step on a hairline. A 7 px node per row: done = a filled grey dot; the
  step being worked on = the coral dot (`--color-accent`, breathing; the one sanctioned live-presence
  dot, so §0's "no accent on any part of the wait" now reads "coral on the live dot only"); not reached
  yet = a hollow ring; stopped = a quiet cross. The leg under a done node is filled. When two steps work
  at once (the account read), only the first wears coral and the clock; the other breathes as a ring.
- **Words.** The step being worked on in the primary ink at 520, done steps in the secondary ink,
  steps not reached yet in the muted ink. A search's question is a dim line UNDER its words (no colon).
- **The clock (owner: "OK, clock counts").** The step being worked on carries the run's elapsed time
  beside its words ("42s", then "4m 38s"), counted from the run's start (`startedAt`), so it survives a
  reload. It replaces "about 20 s" / "taking longer".
- **Before the first step:** a "Thinking" row on the rail (coral dot + clock), not the old
  `RunStatus` line. With nothing working between steps, a wordless working row (coral dot + clock).
- **Upcoming steps (owner: "yes, show the plan").** On a fixed pipeline (hooks, ideas, script, remix,
  explore; the video test's in PR B) the steps not reached yet show dim from the moment the run is named,
  projected client-side from the steps the server reported (`plannedSteps`, derive.ts): never sent,
  never stored. A skipped step is removed, never left hollow (the find closing with no video drops the
  pick; grounding off drops find and pick). Plain chat adds steps as they happen. A failed run plans
  nothing.
- **The proof, as big as it fits (owner: "the user sees as much of that proof as possible").**
  - Several videos (the compared covers, an account's posts, a test's frames): one strip of 9:16
    tiles, a sixth of the column each, at most 96 wide (50 on a 390 phone); more than six (frames)
    share the row. Every slot the producer knows of is drawn up front (`evidence.slots`, new optional
    wire field, ≤ 12) and filled as the pictures land; the rest are outlined.
  - **All 6 compared covers (owner: "all 6").** `MAX_FIND_COVERS` 5 → 6 (gather-for-run.ts and
    derive.ts); the find step goes out with `slots: 6` while it looks, replaced by the real covers.
  - One video (the picked one, a remix's post): a cover 72 × 128 on a phone, 96 × 171 from `md`,
    beside `@handle` (15/21, 520) and its one stat.
  - One account: a 48 round avatar beside `@handle` and its stat.
  - Pages: chips 32 tall; the site's own icon on a light 20 px tile (a dark icon stays visible), its
    initial when the icon fails to load (live sample D5). A site whose `/favicon.ico` is blank (digiday)
    still shows an empty tile: nothing on the client can tell a blank icon from a pale one.
- **Folded and reopened (from Claude).** Folded: "Built on @handle · 4 steps ›" (unchanged). Open:
  the line reads "Hide earlier steps ⌄", and the last step's node is a check disc (the only check on
  the list). A failed list opens with the cross where it stopped.
- **The fold waits for the run's real end** (live sample D3): a live list stays open until the
  stream closes, never folding while a step can still come.
