# Skills built on one proven video, the skills UI reworked, and Claude-style steps in chat

Date: 2026-12-07 · Owner-approved design (brainstorm 2026-12-07) · Worktree `skills-ui-ux-polish-7d9041`

## 0. Why

The owner, on the hooks / ideas / script screens: "not up to standard of a billion dollar company".
The bar is Claude, ChatGPT and Perplexity (owner ruling 2026-12-06). Three named
defects and one product rule:

- Clicking simulate "is weird"; a text simulation's loading lives in a 46 px ring and its result is
  two clicks away.
- Buttons and copy across the loading wait, the overview card, the detail sheet and the simulation
  page.
- "When generating something I always want it to work off of a proven video — this is the whole
  point of the platform. The proven video which got copied / remixed needs to be shown on the
  overview and detail."
- (mid-session) "In all the loading states users need to see more process steps happening, same as
  on Claude — applied to all of chat, show as much as we can."

### Measured before designing (2026-12-07)

| What | Found |
|---|---|
| Grounding flags in prod | ON: every hook/idea/script card of the last 30 days has `grounded: true` |
| Cards that carry a proven video (30 days) | hooks 256/335 (76 %), ideas 41/96 (43 %), scripts 16/18 |
| The owner's two packs of 12-07 15:15 and 15:17 | 0 of 5 hooks with a proven video |
| Why | the writer contract allows `"sourceIndex": 0` — "adapts no specific example" (`hooks-runner.ts` contract; ideas and script mirror it) |
| Plain chat progress | the agent loop's own tools (`web_search`, `read_page`, `search_corpus`) emit no `stage` event; only a dispatched skill does |
| Text simulation progress | `/api/tools/react` answers one JSON at the end; nothing streams |
| Generation wait (new look) | one line whose words swap (`run-status.ts`), "about 20 s", a row of 16 × 22 covers; earlier steps vanish |

### Owner rulings (2026-12-07)

1. **One proven video per run.** Every hook, idea, or the script of a run is a remix of that one
   video. Chosen over "its own video per item" and "the creator picks the video first".
2. **A test's result lives in the detail sheet.** Chosen over "Test opens the result page" and
   "auto-test every run".
3. **Process steps collapse to one line** once the answer lands; a tap reopens them. Chosen over
   "disappear" and "stay open".
4. The design below was approved as a whole, including the word **Test** for Simulate on these
   surfaces.

Standing rules this design keeps: a remix keeps the machine and swaps the subject (owner 2026-08-12);
only a row clearing the 3× bar (`MIN_OUTLIER_MULTIPLIER`) may be called proven with a number
(WARRANT vs CLAIM); curated teardown prose is never shown, the public video is (decision C);
no invented loading step and no scrape or pipeline count in loading copy (2026-08-05, 2026-12-05);
monochrome, no accent on buttons; new-look code only, flag off renders exactly as before.

## 1. Engine — one proven video per run (PR 1)

### 1.1 The pick

After `gatherCorpusForRun` returns its rows, a new pure step `pickSource(examples)` chooses **one**:

1. Candidates: rows with a `handle` and a `videoUrl` (a source the creator can open).
2. Prefer rows whose `multiplier >= MIN_OUTLIER_MULTIPLIER` (callable proven, with a number).
3. Among those, the highest `similarity`; a null similarity (provenance rows) ranks after a
   measured one and then by multiplier.
4. No candidate among the run's own rows → **nearest-proven fallback**: retrieve again with no
   similarity floor (hooks' retrieval is already structural, floor 0) and apply the same rule; the
   row is warranted structurally. The corpus is structural by design — niche shapes the adaptation,
   never the pick — so a run is never left without a source while the corpus has rows.

No LLM call: the pick adds no wait. The step emits the run's **source** event (see §3) the moment it
has chosen.

Script reached from a hook or an idea ("Script this one", "Script the best"), and hooks reached from
an idea ("Write hooks"), keep that item's source: the route finds the carried line among the thread's
own cards and reads its `proof.teardownId` (new, see §1.3) — the client sends only the line, never an
id — and the pick takes it as given. The chain stays on one original.

### 1.2 The writer

The writer is shown that one video's full anatomy (the existing per-skill slice, or the adapt
briefer where `GROUNDING_<SKILL>_ADAPT` is on) and told every item remixes it: keep its cadence,
sentence shapes and turn; swap the subject for the creator's.

- hooks: N openings on its shape · ideas: N new subjects in its format · script: its beats, re-voiced.
- `sourceIndex` leaves the contract. The proof is attached **server-side** from the pick to every
  item, so attribution is 100 % by construction, not by the model's choice.
- The citation-honesty guard (`templateInstantiated`) stops gating the receipt: the receipt no longer
  claims the model instantiated a madlib, it states which video the run was built on — which is true
  by construction. The guard's measurement may stay as a logged fidelity readout (high is good).
- `NoSourceNote` (old look) simply stops firing — every item has a proof now. No old-look code
  changes: the flag-off look renders exactly as before, with a receipt on every card.
- Ideas: this reverses the 2026-07-15 lock "ideas stays subject-bound (no structural axis)" — by
  ruling 1, a run's ideas are new subjects in the one source's format.

### 1.3 Data

`HookProof` (`proof-schema.ts`) gains two nullable fields, additive:

- `teardownId` — the corpus row, so a script can reuse the source.
- `spokenHook` — the source's own spoken opening (public words of a public video; Discover already
  shows it), for "their opening". Never the curated teardown prose.

Every item of a pack carries the same `proof`. The overview draws the run-level source strip only
when **every** item carries a proof with the same `teardownId` (or, before that field, the same
`videoUrl`); otherwise — an old pack with per-row sources or gaps — it keeps today's per-row proof
line and draws no strip.

### 1.4 Degrade

- Corpus unreachable (DB error) → the run proceeds ungrounded exactly as today, and says so in its
  steps ("Couldn't reach the proven videos"); no source strip is drawn.
- The scrape path ("Find new outliers", `allowScrape`) is unchanged; its rows feed the same pick.

## 2. Skills UI (PR 2)

All in new-look code (`src/components/thread-next/`, `src/components/result/` behind the flag). No
accent anywhere below; primaries are the neutral cream `AnswerPrimary`.

### 2.1 Overview card (hooks and ideas pack)

```
┌──────────────────────────────────────────────┐
│ [cover 40×56]  @handle                    ›  │  ← source strip: tap = in-app preview
│                2.1M views · 14× followers    │    (the Home carousel's preview sheet,
│                "their opening line…"         │     "Open on TikTok" inside)
├──────────────────────────────────────────────┤
│ 5 hooks on its shape                          │
│ 1  Your hook line one…              [ Test ] │
│ 2  Your hook line two…          Testing ▂▂░  │
│ 3  Your hook line three…   Best       45%    │
├──────────────────────────────────────────────┤
│ [ Test all 5 on your audience ]  (full width)│
└──────────────────────────────────────────────┘
```

- **Source strip** first: cover 40 × 56, `@handle`, the proof line (`proofStats`: views, and the
  multiplier only past the 3× bar), their opening in quotes on one line. One button: opens the
  preview sheet. Old packs without a run-level source show no strip.
- Header: "5 hooks on its shape" / "4 ideas in its format". No header swap to "Would stop to
  watch"; no "out of 100".
- Rows are numbered (the sentence under the pack and "Script hook 3" already name rows by number).
  The row's text is ONE button that opens the detail, its `::after` covering the row (as today); the
  status slot at its right sits above that layer as a sibling, never nested inside the button:
  - not tested: a labelled **Test** pill (its own button), named "Test: <line>";
  - queued: "Waiting"; running: "Testing" with a thin indeterminate bar;
  - done: the number as a chip "45%"; "Best" beside the leader (same `leadOf` rules as today);
  - failed: "Couldn't test" and the Test pill again.
- Footer, full width: **Test all 5 on your audience** → while the queue runs "Testing 2 of 5" with the
  progress bar → **Script the best** / **Script hook 3** once every row has a number.
- Retired here: the gauge as a button, the done gauge as a hidden link, the pulse glyph as the
  Simulate icon on rows.

### 2.2 Detail sheet

Order, top to bottom:

1. The line, large (the sheet's heading). Copy and Save as quiet icon buttons beside the heading.
2. **Built on**: the source's cover, handle, proof line, "Their opening: "…"". Opens the video
   (in-app preview on phone, new tab on desk as today).
3. **Your audience**:
   - not tested: a full-width secondary button **Test on your audience**;
   - running: the audience ring (the result page's `AudienceRing`, ~140 px) lighting as it runs, with
     the text simulation's live steps under it (§3.4);
   - done: the number ("29% would stop to watch"), the small ring lit by group, the two groups that
     stop most and the one that stops least, and **Full breakdown ›** to the result page.
4. Visual · Why it works (as today; ideas: Topic, The take, Why it works, Why it fits, Format).
5. **Script this one** (primary); an idea's sheet keeps the quiet "Write hooks".

The result is one tap from the overview: open the row.

### 2.3 Result page (`/simulation/hook|idea/...`)

- First card: the line, **Built on @handle** (one quiet line, a link), the number.
- The ring and the groups directly under it (the picture before the actions).
- Then **Script this one**, then **Posted it?**.
- The ring's caption ("Each dot is a viewer…") moves under the ring's title, not the card's foot.

### 2.4 Script card

- The header's "Built on …" line becomes the same source strip as the pack's (compact: cover 32 × 44).
- "Simulate the opening" → **Test the opening**, same status slot rules as a pack row.

### 2.5 Copy

| Was | Now |
|---|---|
| Simulate all 5 / Simulate the rest | Test all 5 on your audience / Test the rest |
| Simulate (sheet) | Test on your audience |
| Simulating / 2 of 3 | Testing / Testing 2 of 3 |
| Couldn't simulate | Couldn't test |
| Simulate the opening | Test the opening |
| 5 hooks · Would stop to watch · out of 100 | 5 hooks on its shape |

"would stop to watch" stays as the number's meaning. The result page's route and title stay.

## 3. Process steps across chat (PR 3)

### 3.1 The list

`RunSteps` replaces the single swapping line (`RunStatus`) wherever a run waits in the new look:

```
 ✓ Found a proven video on this
 ✓ Picked @handle · 2.1M views     [cover]
 ◌ Writing 5 hooks on its shape            about 20 s
```

- A step: an icon (a small spinner while active, a check when done, a quiet cross on failure), its
  words as a **checkpoint subheadline**, and its evidence inline, as much real material as the run
  holds: video thumbnails, creator profile pictures, the picked source video (cover, handle, views),
  the creator's own avatar when their account is read, a search query in quotes, page domains with
  favicons.
- Steps arrive in order and stay; "about N s" sits on the active step only, "taking longer" past
  twice the usual. Progress is visible: the step count so far and which one is active.
- **The wait is separate from the result (owner, 2026-12-07 later the same day):** no result card,
  outline or skeleton is drawn while a run works — "we don't want to show the user the results panel
  30 s loading". The step list alone is the wait, as on Claude and Perplexity; the result card
  appears only when the result exists. This replaces the outline-under-the-status pattern
  (`outlineOf`) on every new-look wait.
- Numbers: counts of what WE scraped or pulled stay banned (2026-08-05). Asset numbers such as a
  dataset size are allowed by the owner but only when sourced: the searchable proven-video library
  measured 670 rows on 2026-12-07; "10M videos" has no source in the data we query, so it is not
  shown unless the owner names one.

### 3.2 When the answer lands

The list folds to one quiet line above the answer: skills **"Built on @handle · 4 steps ›"**, chat
**"Searched the web · 3 steps ›"** (the first step that names the work, then the count of steps).
A tap reopens the list in place. Steps are stored on the assistant message (`body.steps`, the object
body form, additive) so a reloaded thread draws the line; messages without steps draw nothing. No
durations are stored or shown (the owner skipped a "Took 0:32" receipt on 2026-12-06).

### 3.3 Where steps come from — real events only

| Run | Steps (each from a server event at its real boundary) |
|---|---|
| hooks / ideas / script | Finding a proven video on this → Picked @handle · views (the new `source` event, cover) → Working out why it worked (only when the adapt briefer's call runs) → Writing 5 hooks on its shape / Finding 4 ideas in its format / Writing your script on its beats |
| chat: `web_search` | Searching the web · "query" → Read 4 pages (the domains) |
| chat: `read_page` | Reading domain.com |
| chat: `search_corpus` | Looking through proven videos (covers of what came back) |
| chat: dispatched skill | the skill's own steps, in the same list |
| remix, explore, account read | their existing stages, as steps (`STAGE_WORDS` names) |
| text simulation (`/api/tools/react`) | streams its phases: Building your audience → Your viewers are watching → Counting who stops |

New wire: a `step` SSE frame `{ id, words, status: "active" | "done" | "failed", evidence? }` from the
chat route and the three skill routes, derived from the existing `stage` and `evidence` frames plus
the new ones; `parseRunEvidence`-style total parsing (a malformed frame is dropped, never thrown).
The existing `stage` frame keeps flowing for the old look.

Never: a count of what was scraped or pulled, a step the server did not report, a step for the sort
("Ranking"), a guess at what the result will be.

### 3.3a Owner rulings on the steps (2026-12-07 evening)

1. **No numbers in step words:** "Writing hooks on its shape", "Read these pages" (domains as chips).
   The only number is the picked video's own views. (Supersedes "Writing 5 hooks" / "Read 4 pages"
   above.)
2. **Remix and explore keep their full steps after a reload**, like every other skill.
3. **Runs that don't stream yet** (predict, simulate, profile, read, and the chat's read-it-past-your-
   audience) get real steps in the **next PR, right after** this one; "Thinking" until then.
4. **Coming back to a run that failed** shows the steps it reached with the cross where it stopped.
5. **Plain chat turns collapse like skills (supersedes #673's ruling 1 for chat):** after the answer
   lands, the one line ("Searched the web · 3 steps ›", tap to reopen) stays above it, stored with the
   turn, AND #673's web-sources row stays under the answer. #673's live `step` frame and web-sources
   block are reused, not replaced.

### 3.3b Leaving and coming back mid-run (owner bug report, 2026-12-07)

"When I start a skill, it's loading, I leave the chat and come back during loading — the panel
skeleton disappears." A returning creator must see the run's live steps again, at the step it has
reached, on every kind of run (chat, every skill, remix, account read, simulations).

**Root cause (read from code 2026-12-07, not yet reproduced in a browser):** the live run's state
(stages, evidence, skill, streaming flag) lives only in the seven stream hooks inside `Composer`
(`composer.tsx:929-976`). Leaving detaches the request (`detach()`, `use-let-go-run.ts`); the
detached reader keeps reading to the end but **drops every frame** (`use-hooks-stream.ts:382`,
`use-chat-stream.ts:322`). The server stores only the question row until the answer lands, with
nothing naming the skill. On return, `loadPersistedBlocks` rebuilds the wait with a hard-coded
`skill: "chat"` (`composer.tsx:1062-1066`, `:1689-1691`) → "Thinking", no stages, no evidence (PR #579
did this on purpose; `composer-stop-retry.flag-on.test.tsx:822-869` pins it). Worse cases: the
account read stores its question only with the finished read, so a return shows no wait at all; a
video simulation shows "Thinking" instead of its running card; a same-text retry stores no new
question, so the 2-minute reopen window can already be over.

**Fix shape (PR 3):** (A) a per-tab store of left runs (module-level, like `let-go-runs.ts`), keyed by
thread + question, holding `{ skill, startedAt, steps, evidence }`; the detached reader keeps
writing frames into it instead of dropping them; a returning thread draws the live step list from
it. (B) for a reload or another device: the routes persist the run's steps on the server as they
happen (the question row names the skill at once; each step is appended), and the existing 3-second
reopen poll reads them. The account read and the video simulation store their question at the start
like the rest. The "Thinking" test is updated to expect the steps.

### 3.4 The text simulation's wait

`/api/tools/react` answers with an SSE stream when the request asks for it (`Accept:
text/event-stream`), else the JSON it answers today (the old look and the onboarding callers stay on
JSON). The text-sim queue (`text-sim.tsx`) reads the stream, exposes the live steps of the run in
flight, and the detail sheet's ring and the row's "Testing" read them. The stream's final frame is
the same body the JSON carries, so sealing is unchanged.

## 4. Testing and verification

Real behaviour, mocks only at I/O we cannot run:

- `pickSource`: proven beats unproven, measured similarity beats null, a source always comes back
  when the corpus has rows, structural fallback when no topical candidate, script's passed source wins.
- Runners: every item of a pack carries the run's proof (hooks, ideas, script), on a real corpus
  fixture through the real build step; no item without one.
- Steps reducer: `stage` + `evidence` + `step` frames → the list; reload from `body.steps`.
- Components: pack row states (Test / Waiting / Testing / number / failed), the sheet's three audience
  states, the collapsed steps line, in jsdom with the real components.
- `/api/tools/react` stream: the final frame equals the JSON body.
- Browser, signed in, dev server: **one live run per skill** (owner wants small paid samples), a
  test from the sheet, a chat question that searches the web. Screenshots at 390 and 1440, dark.
- Guards stay green: `design-token-drift.test.ts`, `reskin-matte.test.ts`; `tsc`; `next build`.

## 5. Delivery

Three PRs in order, each with tsc + build + tests before the push (merging deploys):

1. **Engine** — pick, contract, proof fields, script passes its source, `source` event.
2. **Skills UI** — overview, sheet, result page, script card, copy.
3. **Steps** — `RunSteps`, `step` frames on the skill and chat routes, react's stream, collapse +
   stored steps.

Order changed by the owner's priority (2026-12-07, loading is "really important"): PR 1 (already in
flight) → **PR 3 steps + the rejoin fix** → PR 2 skills UI. PR 3's "Picked @handle" step reads PR 1's
`source` event.

## 6. Out of scope

- Re-measuring whether grounded hooks are better hooks (the 2026-07-15 "honest gate") — this design
  makes attribution total; quality measurement is a separate run.
- Auto-testing every run (a pricing decision, not chosen).
- The video simulation's running screen (`running.tsx`) — it already shows its own stages.
- Picking a different source after the fact ("try another video") — a possible follow-up.
