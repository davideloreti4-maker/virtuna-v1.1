# Chat step progress: say what it is doing while it searches, reads or composes

**Status:** design approved by the owner 2026-12-07 (three product questions, the approach, both design
parts, and a small paid sample). Not built. Piece 2 of the chat-experience work (engine review step 4,
`docs/HANDOFF-2026-12-07-engine-review.md` §3). Piece 1 is chat turn durability (PR #664,
`2026-12-07-chat-turn-durability-design.md`); pieces 3–5 are regenerate / edit, a rolling thread summary,
memory with a receipt.

**Base:** built on #664's branch (`claude/turn-durability-spec`, `90a1dc2b8`): both rewrite
`src/lib/tools/chat-agent-loop.ts` and `src/hooks/queries/use-chat-stream.ts`. Branch
`claude/chat-step-progress`; its PR goes up once #664 is on `main`. Line numbers are as read on that
commit; re-read before editing.

New look only (`NEXT_PUBLIC_NEW_LOOK`, on in production). Flag off must render exactly as before.

## 1. Why

The bar is Claude, ChatGPT and Perplexity (owner ruling 2026-12-06). Each shows a live line while it
works ("Searching the web…", "Reading example.com") and shows where a web answer came from. Attila today:

- **No frame marks a library search, a web lookup, a page read or a card being composed.** The frames are
  `meta`, `predispatch`, `dispatch`, `stage`/`evidence` (skill runners only), `token`, `block`,
  `credit-wall`, `revised`, `warning`, `done`, `error` (handoff 2026-12-07 §3; all go out through `send`,
  `src/app/api/tools/chat/route.ts:588`).
- **So the screen says "Thinking" or nothing.** Before the first word the new look shows "Thinking"
  (`thread-turn-next.tsx:575-580`); once words have streamed, a tool round (a web lookup measured 9–20 s, with
  a 45 s ceiling, `web-tool.ts:23-27`) leaves the words sitting still under the working mark.
- **A composed card hides until the whole turn ends.** When a `composed-card` block arrives,
  `hasResultCard` turns true, the turn leaves the plain-answer branch (`thread-turn-next.tsx:566`) and,
  since the turn has no stages, `answerIsIn` stays false until the stream closes: the card, and the
  closing line under it, sit behind "Thinking" (measured 52–78 s to first text on some asks).
- **A web answer shows no sources.** `runWebTool` keeps only the answer's text (`web-tool.ts:103-112`);
  the creator cannot see where a price or a date came from.

## 2. Owner rulings (2026-12-07)

1. **After the answer lands, only web sources stay.** The live line goes when the answer lands. A web
   search or a page read leaves a row of its sources, as links. A library search keeps its existing
   Sources card; a composed card is its own receipt.
2. **The line is specific.** It quotes what the model asked for: the web question, the page's site, the
   library query. That is an input claim (the floor in `src/lib/tools/evidence.ts:14-25`), so it is true
   even when the step finds nothing.
3. **Approach: a new `step` frame** from the chat loop (§3).
4. **Part 1 (what the creator sees) and part 2 (how it is built) approved as below.** The words written
   before a composed card disappear when the card lands, as a reload already shows it (F-1).
5. **Paid sample approved:** one web lookup to read the reply's shape (done, §4.4), and about three chat
   turns for the browser check (§6.2).

## 3. Approach

A new `step` SSE frame, sent by the chat loop through a new `onStep` callback (the shape of `onDispatch`),
held by the stream hook, drawn by the new look's existing status line.

Rejected:
- **Reuse `stage` frames.** Stages decide when a run's cards count as "in" (`answer-in.ts:28-31`) and seed
  a skill's plan; a plain answer with a stage would flip into the skill-run wait and hide its text unless
  every reader special-cased it.
- **Guess on the client** ("Still working" when words stop). Cannot tell the web from the library or
  quote the question: fails ruling 2.

## 4. Design

### 4.1 The `step` frame

```
event: step
data: { id: string, kind: "library" | "web" | "page" | "card", detail?: string, status: "active" | "done" }
```

- `id` is stable for one tool call in one turn (round + the call's stream index, e.g. `"2:0"`).
- `detail` is the model's own argument, trimmed, single line (newlines → spaces), cut at 120 characters
  on the server. Absent until the arguments are complete, and for `card`.
- Sent through `fromLoop` (`route.ts:633`), so nothing goes out after the turn ended early.
- Live only: never saved, never replayed (ruling 1).

### 4.2 When the loop sends it (`chat-agent-loop.ts`)

| Tool | Kind | `active` (no detail) | `active` with detail | `done` |
|---|---|---|---|---|
| `search_corpus` | library | its name streams in | its search starts: `query` | its search returns, or the governor refuses it |
| `web_search` | web | its name streams in | its lookup starts: `question` | the lookup returns (ok or not), or the web limit refuses it |
| `read_page` | page | its name streams in | its lookup starts: the URL's host without `www.` (no detail if the URL does not parse) | as `web_search` |
| `emit_card` | card | its name streams in | never | after `handleEmitCard` returns (after its blocks went out) |

- **At the name, not after the arguments.** The name arrives in the call's first stream fragment
  (`chat-agent-loop.ts:1404-1412` accumulates by index). For `emit_card` this is the whole point: the
  card's content IS the arguments, and streaming them is the slow part.
- **Only tools bound this round.** A name the round did not offer (a withdrawn search on the last round,
  web tools for an unbound turn, `emit_card` with composed cards off) starts no step.
- **Every started step ends.** A call that never executes (refused, malformed, the round stopped) gets
  its `done` when the round's calls have been handled. Stop ends the turn; the client clears all steps
  on Stop, `done` and `error` anyway (§4.6).
- **Parallel library searches** (`Promise.all`, `chat-agent-loop.ts:1493`) each send their own frames.
- No step for skills (`dispatch` and their stages already speak), `request_input` or `revise_remix`.

### 4.3 The words (`src/lib/thread-next/step-words.ts`, pure)

| Kind | No detail | With detail |
|---|---|---|
| library | Looking through proven videos | Looking through proven videos: {query} |
| web | Searching the web | Searching the web: {question} (owner 2026-12-07: colon form) |
| page | Reading a page | Reading {host} |
| card | Putting it in a card | — |

A question that ends in "?" keeps it. The line truncates with … at one line (`RunStatus` already does,
`run-status.tsx:42`). No counts, no durations (no pipeline counts in loading copy).

### 4.4 Web sources

**Measured 2026-12-07** (one `web_search` lookup, the body `webRequest` builds plus `enable_thinking:false`
as #652 sends it; 14.2 s, 5,452 tokens): the reply's `output` holds two `web_search_call` items, each with
`action.sources` = every URL the search returned (16 each, many irrelevant, one a spam search URL), then
one `message` whose text ends in the "Sources:" lines the instruction asks for (one source, title, link,
date) and whose `annotations` is **empty**. So no structured citation exists, and the searched list is
not what the answer used.

**The rule:** a link is shown only if the answer's "Sources:" lines cite it **and** a `web_search_call`
(or, for `read_page`, an extractor call or the page the creator gave) returned it. Cited-but-not-returned
links are dropped (an invented link never shows); returned-but-not-cited are not sources. Compared after
normalising (lowercase host, no `www.`, no trailing slash, no fragment), query kept; a cited link with no
query also matches a returned address that differs only by its query (a tracking tag the model dropped).
Owner ruling 2026-12-07. `read_page`'s reply shape is not measured: the first live `read_page` in §6.2
checks it; until then the page the creator gave counts as returned.

**Wire and storage:**
- `WebResult` gains `sources: { url: string; title?: string }[]` (`web-tool.ts:72`), extracted by a pure
  `sourcesOf(reply)`. The tool result the model reads stays the answer alone (same payload as today).
- After a lookup with at least one source, the loop sends a `web-sources` block,
  `{ type: "web-sources", props: { sources: [{ url, title? }] } }` (max 5), through `onBlock` and
  `uiBlocks`: saved at done and on every early exit like the library's Sources card. No block when the
  lookup failed or kept no link.
- Registered in `blocks.ts` / `block-registry.ts` with a zod schema (http/https URLs only), the same way
  #664 added `turn-status`.

**Drawn (new look):** one row under the answer's last text part, above the chips: "Sources" in the muted
ink, then each source's host without `www.` as a link (new tab, `rel="noopener noreferrer"`, the title as
its accessible name when there is one), separated by " · ", wrapping. A turn with two lookups draws one
row: sources merged in order, duplicates dropped, max 5. Monochrome, no accent. Live, it appears with the
rest of the answer when the turn ends (a plain answer shows only its text while live). Legacy look: the
registered renderer draws nothing.

### 4.5 A composed card shows when it lands

- **`ThreadTurnNext`:** a turn whose every result card is a composed card (`composedOnly`,
  `answer-parts.ts:111`) draws its cards and its streaming closing line while live, with the working
  mark under them, instead of falling into the "Thinking" wait. `answerIsIn` is unchanged, so the field
  keeps Stop until the stream closes and the chips still wait for the end (the card's own Copy shows with
  the card, which lands whole). Turns with skill cards keep today's wait.
- **The words before the card go when it lands** (ruling 4). Flag on, once a `block` frame of a result
  type (`RESULT_TYPES`) has arrived, `toBlocks()` (`use-chat-stream.ts:619`) returns only the text that
  arrived after it: the loop's F-1 rule (`postCardText`, `chat-agent-loop.ts:1224`) on the client, so
  live and reload match.
- **The early-exit save matches too.** `TurnRecord` (`turn-record.ts`) saves all prose today, so a Stop
  after a card landed would reload with the pre-card words the screen had dropped. It applies the same
  rule: once a card is recorded (a composed-card block, or a run's cards via `runPersisted`), the saved
  prose is what came after.

### 4.6 Client

- **`use-chat-stream.ts`:** handles `step`: keeps the active steps in start order (an `active` with the
  same id updates its detail; `done` removes it); exposes `step`, the latest active one, or null. Cleared
  on `reset`, `done`, `error` and Stop.
- **Composer:** passes `step: chat.step` on the live turn's `LiveRun` when the chat owns it, beside
  `preGuess` (`composer.tsx:4209`); `LiveRun` gains `step` (`thread-turn.tsx:106`).
- **`ThreadTurnNext`:** a step speaks only while no skill run is named (`skill === "chat"`):
  - no text shown yet → the wait line says the step's words instead of "Thinking";
  - text shown → a `RunStatus` line with the step's words under the text, in place of the working mark;
  - no step → as today ("Thinking" before the first word, the working mark under streaming words).
  A named run (a dispatched skill) keeps its stage words; a step never overrides them.

### 4.7 Legacy look (flag off)

Ignores `step` frames, keeps `toBlocks()` unsliced, draws nothing for `web-sources`. The only shared
change is §4.5's `TurnRecord` rule, which matches what the done-path save already stores.

## 5. Edge cases

- A refused or malformed call shows its generic words for the time its arguments stream, then ends.
- An `emit_card` that fails validation ends its step; the model's one retry starts a new one.
- Stop mid-step: the client clears steps and shows "Stopped" (#664); the loop sends nothing after.
- A step with no `done` (a dropped frame) clears when the stream ends.
- A words-only resume ("Retry the rest") binds no web tools (#664): no web steps there.
- A sealed (unpaid) visitor: `detail` is the model's search query or question, not an artefact; the
  artefact guard governs prose and is unchanged.
- Two lookups that both cite the same page: one link.

## 6. Testing

### 6.1 Tests (vitest)

- **Loop** (`chat-agent-loop` with a mock chunk stream, network-free): `active` fires at the name
  fragment before the arguments finish; `active` with `query` / `question` / host at execution; `done` on
  every path (returned, governor refusal, web limit, malformed, emit_card failure, Stop); no step for an
  unbound name; parallel searches each end; a `web-sources` block only for a lookup that kept a source;
  the model's tool result unchanged.
- **`sourcesOf`** against a trimmed copy of the measured reply (fixture under `__tests__/fixtures`):
  keeps the cited-and-returned link; drops a cited link the search did not return; drops returned links
  the answer did not cite; normalisation; max 5.
- **`TurnRecord`:** prose before the first card is not saved; prose of a card-less turn is.
- **`use-chat-stream`:** step state from frames, latest active wins, cleared on done / error / Stop;
  flag on, `toBlocks()` drops pre-card text.
- **`ThreadTurnNext`** flag-on: the words per kind in both places; a composed card and its closing line
  draw while streaming; the sources row under the last text, merged and capped; nothing for a step in a
  named run.
- tsc, the full suite, `next build`.

### 6.2 Live proof (paid, owner-approved: about three chat turns)

Signed-in local dev (`LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false`, `APIFY_TOKEN` unset; session
minted with the handoff §5 script; web tools and composed cards are on by default, `creative.ts:40-44`,
`route.ts:253`). Three asks: one that searches the web, one that searches the library, one comparison
ask that composes a card. For each, raw Playwright screenshots (the CLAUDE.md recipe) of the line mid-step
and of the landed answer, then a reload: the web row and the card with its closing line come back as they
were drawn. Check `read_page`'s reply shape the first time one runs (§4.4).

**Run 2026-12-07** (branch head `b2a350beb`, local dev on port 3008, e2e user, three paid turns; screenshots in the
worktree's gitignored `.scratch/step-progress/shots/`):

| Ask | Live line, ms from send | Answer in | After reload |
|---|---|---|---|
| Longest TikTok upload, "look it up" | Searching the web 5,406 → with the question 5,864 → Thinking 16,714 | 21,640 | same text; Sources row with 3 links (blog.lunabloomai.com · layerproof.app · tubefilter.com) |
| Library examples of gym transformations | Looking through proven videos 3,716 → with the query 4,217 → Thinking 5,245 → Putting it in a card 7,726 | not timed (script) | Sources card, two composed cards, closing line |
| Confession vs question opening | two library searches 6,077–8,938 → Putting it in a card 11,642 | card on screen while streaming at 17,957; stream ended 21,720 | Sources card + comparison card, as landed |

| Read support.tiktok.com's camera-tools page (owner OK'd a fourth turn) | Reading a page 10,557 → Reading support.tiktok.com 11,071 → Thinking 35,817 | 41,621 | same text; Sources row: support.tiktok.com · sociality.io · serastudio.app |

No server errors.

**`read_page` reply, measured on that turn** (a temporary server log, not committed): `output` = `reasoning`,
`web_extractor_call` (keys `goal`, `id`, `output`, `status`, `type`, `urls`; no `action`, no `sources`),
`reasoning`, `web_search_call` (`action.sources`, 18 addresses: the extraction failed and the model searched
instead), `reasoning`, `message` (`annotations` empty; a "Sources:" line citing three links). So the extractor
item carries no `action.sources`, as feared, and the rule in §4.4 holds as written: the page the creator gave
counts as returned, the search's addresses count, and the row showed the given page plus the two cited search
results. The answer itself said the page would not load and named where its figures came from.

Seen in passing (not this feature, already on the base): the first ask after a cold server start drew the
previous question in the live turn's bubble until the turn folded. `composer.tsx:1644` sets `lastUserTurn` from
the thread's saved history when `/api/threads/open` answers, with no check for a send made meanwhile.

## 7. Out of scope

- Inline citations in the answer text, source previews, favicons (Perplexity has them; a later step).
- A step for `revise_remix` (it calls a model and can take seconds): a follow-up if it measures slow.
- Streaming the writing skills' own output (54–79 s silent, handoff 2026-12-06 §4.1).
- Saving step receipts or showing them on reload (ruling 1).
- The pre-card words in skill-card turns: already hidden by the named-run wait.
