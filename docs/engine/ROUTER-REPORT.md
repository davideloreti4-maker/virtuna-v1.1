# Router, ask-back panel and live chat tools: report (engine program Part 2, 2026-12-11)

Spec: `docs/superpowers/specs/2026-12-10-router-askback-tools-design.md`. Plan:
`docs/superpowers/plans/2026-12-10-part2-router-askback-tools.md`. Branch `claude/engine-part2`.

**Rollout: both flags stay unset in production until the owner says otherwise.** With `CHAT_ROUTER` and
`CHAT_APIFY_TOOLS` unset, every request is byte-identical to today's (checked in 10 configurations in Task 4).

## 1. What shipped

Everything below is behind two flags (`docs/ENV.md`).

`CHAT_ROUTER=on`:
- **A router** (`src/lib/tools/router/`): one strict `qwen3.8-flash` call (thinking off, fixed prefix, 2.5 s timeout)
  decides each typed, signed-in turn. The code applies the spec's rules (`decideRoute`):
  - an armed skill wins;
  - a skill route at 0.8 or more with nothing missing runs directly;
  - from 0.5 up to 0.8, or with something missing, it opens the ask-back panel;
  - below that, chat.

  The `predispatch` frame now carries the router's decision (`certain: true` for a run). The regex guess is used
  only when the router fails.
- **The chat model loses its generator tools** under the router. Only the app starts a hooks, ideas or script run;
  a model call to a generator, or an `emit_card` of a hook set, idea set or script, is refused.
- **`ask_user`**: the chat model's own question panel. It has 1 to 3 questions, each with 2 to 4 options and a header
  of at most 12 characters; the app adds "Other" with a text field. The panel is stored on the turn and survives a
  reload. The answer comes back as a structured reply, and the call plus the answer are replayed to the model while
  `ask_user` is offered (under the router).
- **The ask-back panel UI** (`src/components/thread-next/ask-panel.tsx`) follows Claude's own panel: a phone and a
  desktop layout, number keys, Skip, and a one-line record once answered.

`CHAT_APIFY_TOOLS=on`:
- **`read_video`**: a TikTok or Instagram link gives what is said, the timed beats and why it worked. A video the
  library already holds is answered from its row for free; any other video goes live (resolve, omni read, decode).
- **`find_videos`**: live search for proven videos on a subject. TikTok uses the measured gather pipeline; Instagram
  uses a hashtag actor that passed its probe, with a follower-based multiplier. Only videos at 3x or more come back,
  and rows are written to the library.
- **`read_creator`**: a handle's recent posts, their usual and their outliers.
- **Limits on all three:** one live call a turn, never on an anonymous turn, and at most 20 calls a UTC day across
  the platform. The cap is a Postgres table with an atomic function that fails closed (migration
  `20261211090000_chat_live_tool_cap.sql`, applied to production).
- **Deadline and Stop:** a 120 s deadline and Stop reach the Apify runs of `read_video` and `read_creator`. They do
  **not** reach `find_videos`: its gather pipeline takes no signal on either platform (TikTok is the default), so
  Stop is checked only before the pipeline starts and its runs end at their own waits (41 s measured). See open item
  4.
- **Spend:** an ok answer is marked delivered, so its spend counts on the creator's usage meter; a failed answer's
  spend never does. Apify's own share most likely reaches that meter as $0 today (open item 5).

## 2. The router check (Task 3)

The labelled set holds real asks from production messages (the e2e account excluded) plus hand-written edge cases.
The real asks stay in `.scratch/` and are not in this repository.

These are the final run (run 8) numbers. The bars are: skill asks routed right 95% or more, questions sent to a paid
run 0, ask-back panel 15% or less, median router call under 1.2 s.

| set | skill asks routed right | questions sent to a paid run | ask-back panel | median router call |
|---|---|---|---|---|
| combined (edge + real) | 98.5% | 0 | 4.3% | 955 ms |
| real asks only | 96.8% | 0 | 2.2% | 930 ms |

There were 0 errors. About 2 of 93 calls can reach the 2.5 s timeout; the fallback is the regex guess, then the panel.
The eval made its calls one after another from a script, so most of them likely reused an open connection (not
measured). Section 4 and open item 2 show what the call costs inside the app.

## 3. The walk (Task 12, 2026-12-11)

**Setup:**
- A local dev server with `CHAT_ROUTER=on CHAT_APIFY_TOOLS=on LIVE_SCRAPE_DEFAULT=false` on its command line, the new
  look on, bound to 127.0.0.1 and opened at `http://localhost`.
- Signed in as the e2e test account. Chromium, phone 390x844 and desktop 1440x900, each step in a new chat.
- The script that drives it and the captures are in `.scratch/part2/walk/` (gitignored). The captures are named here
  and are not committed.

| # | Ask | Result | Captures |
|---|---|---|---|
| 1 | "5 hooks about meal prep for students" | **Pass.** The router ran hooks (0.97). `predispatch` arrived with `certain: true`, then 5 hook cards and the pick line under them. The model's own closing line streamed and was saved; the new look does not draw it under a pack, by design. | `s1-hooks-390.png`, `s1-hooks-1440.png` |
| 2 | "what makes a hook work in the first second?" | **Pass.** The router said chat (0.95). The answer came with a library Sources row, a teardown card and the chips "Give me ideas" and "Write hooks". No run. | `s2-question-1440.png`, `s2-question-reshoot-390.png` |
| 3 | "maybe something about morning routines?" | **Pass.** The router said ideas at 0.6, so the panel opened. It asked whether to make ideas about "morning routines" or just answer, with Make ideas, Just answer and Other. Tapping Make ideas ran ideas on "morning routines" with no router call (4 idea cards). | `s3-panel-390.png`, `s3-panel-1440.png`, `s3-ideas-390.png`, `s3-ideas-1440.png` |
| 4 | after 3: "turn the second one into a script" | **Pass.** The router ran script (0.94), grounded on idea 2's exact line; the script's hook beat is that line. | `s4-script-390.png`, `s4-script-1440.png` |
| 5 | "ideas for my bakery, and how often should I post?" | **Fail (UI).** The router ran ideas (0.9) and the closing round answered the question first, in two sentences, then three sentences about the ideas. That text is saved, but the new look never draws it (section 6, item 1). The creator sees 4 idea cards and no answer. | `s5-mixed-1440.png`, `s5-mixed-390.png` |
| 6 | "help me plan my content for next week. Ask me what you need to know first." | **Pass.** The chat model called `ask_user` with three questions (niche, volume, goal). The panel was answered with the first option each, and the next answer used all three picks: a 4-video tech plan aimed at reach. | `s6-panel-1440.png`, `s6-panel-390.png`, `s6-answer-1440.png`, `s6-answer-390.png` |
| 7 | a public TikTok video's link + "why did this work?" | **Pass (library path).** The chat model said it was reading the video and called `read_video`. The step line "Read the video" showed; the video was in the library, so the call took about 1 s and spent nothing. The answer quotes the video's opening rule, its fake-out and its reveal, with its views and multiplier. | `s7-read-1440.png`, `s7-read-390.png` |
| 8 | reload after 3 and after 6 | **Pass.** After a reload, both viewports show each answered panel as its one-line record ("Next step: Make ideas"; the three picks of step 6) and no open panel. | `s8a-reload-390.png`, `s8a-reload-1440.png`, `s8b-reload-1440.png`, `s8b-reload-390.png` |

Notes on the walk:
- **The first ask for step 6 got no panel.** "help me plan my content for next week" was answered straight away with a
  5-post plan built from web pages and the library (2 min 18 s to the first word). The model did not call `ask_user`:
  it took the niche from the account's setup instead. The tool's description allows that: use it only when "nothing
  you have (their profile, the chat summary, earlier turns) already answers it". The run in the table used the ask
  with "Ask me what you need to know first".
- **The panel mounts twice** (the Task 7 deferred item, now seen in a real thread). The live turn folds into history
  0.35 s after the router panel first draws, and 1.5 s after the model's panel. The panel is drawn anew, its 150 ms
  entry animation plays a second time, and a draft typed in Other during that window is lost: one was typed 63 ms
  after the first draw and was gone after the second. A creator rarely types inside that window, but the second
  entry is visible.
- **After a reload, the answer shows twice.** The panel's one-line record sits right above the creator's own bubble,
  and both hold the same words.
- **Three of the walk's 11 router calls hit the 2.5 s timeout.** They were step 7's link ask and two tries at a vague
  desktop ask. All three fell back to chat, which suited those asks; in step 7 the chat model then called
  `read_video` itself. See open item 2.
- **Step 5's ideas were about tech, not bakeries.** The router passed the topic "my bakery" and the run was grounded
  on a bakery video. But the e2e account's setup is about tech, and the ideas writer followed it. This
  is the writer's behaviour, not the router's.
- **One network drop** (a failed DNS lookup of the database host) during step 3 showed the phone's offline line and
  sent the desktop page to sign-in once. The desktop panel capture was retaken in a later run on the same ask, then
  skipped. Skip left the line "... · Skipped".

**Checks on the branch at `d08ab2641`:**
- `pnpm tsc --noEmit`: clean.
- Whole suite: 23,347 passed, 1 failed, 19 skipped (1,400 files). The one failure is `type-scale.test.ts`: two shell
  files use `text-[17px]`. It fails the same way on main and comes from main's phone UI work, not this branch.
- The vision test alone: 6 passed, 1 skipped.
- `pnpm build`: succeeded.

## 4. Timings

**Setup:**
- Same machine and dev server, desktop viewport, three asks of each kind, each in a new chat.
- Each run opened with one unmeasured warm-up question.
- Flags off means `CHAT_ROUTER` and `CHAT_APIFY_TOOLS` set to empty strings on the server's command line.
- Times run from the tap on send to the frame in the browser, read from the page's own SSE stream.
- The round trip to DashScope's endpoint was 176 to 185 ms during both runs below.

**Skill asks: send to the `dispatch` frame** (the run is named and its wait starts).

| Ask | Flags off | Flags on |
|---|---|---|
| "5 hooks about meal prep for students" | 3,946 ms | 2,902 ms |
| "5 hooks about morning runs" | 5,439 ms | 2,423 ms |
| "5 hooks about saving money at uni" | 4,984 ms | 2,773 ms |
| **median** | **4,984 ms** | **2,773 ms** |

**Questions: send to the first token.**

| Ask | Flags off | Flags on |
|---|---|---|
| "what makes a hook work in the first second?" | 18,480 ms | 17,778 ms |
| "how long should a cooking video be?" | 13,348 ms | 8,080 ms |
| "is posting daily worth it?" | 15,754 ms | 14,790 ms |
| **median** | **15,754 ms** | **14,790 ms** |

**Questions: send to the chat model's first step** (its first library search shows).

| Ask | Flags off | Flags on |
|---|---|---|
| "what makes a hook work in the first second?" | 2,935 ms | 4,781 ms |
| "how long should a cooking video be?" | 3,637 ms | 4,951 ms |
| "is posting daily worth it?" | 2,453 ms | 3,886 ms |
| **median** | **2,935 ms** | **4,781 ms** |

The router call inside the route, from its log line (flags on): 1,998, 1,527 and 1,379 ms for the three questions,
and 2,105, 1,456 and 2,020 ms for the three skill asks.

**Against the bars:**
- **A skill ask is no slower than today: met.** The run is named 2.2 s sooner (median 2.8 s against 5.0 s). The
  router replaces the chat model's own round that called the generator.
- **A question is at most about 1.2 s slower: not met on this machine.** The chat model starts 1.8 s later (median),
  because the router call took 1.4 to 2.0 s inside the route.
  - Time to the first word did not get slower (14.8 s against 15.8 s). But most of these answers searched the library
    and composed a card before their first word, so that number moves by several seconds from ask to ask and cannot
    show a 1 to 2 s difference.
  - A bare router call from the same machine took 1.0 to 1.3 s on a reused connection and 1.5 s on a new one. Where
    the rest goes inside the route was not measured: a new connection on every turn is the likely part.
  - See open item 2.

**An earlier flags-off run** was made on a worse network (round trip 182 to 662 ms, average 409 ms, saved before
that run). It is not used
above. Skill asks took 14.9, 9.6 and 6.5 s to `dispatch`; questions took 34.4, 85.4 and 18.3 s to the first token.

## 5. Live tools and Apify spend

All numbers below are live calls during Tasks 9 to 11.

| Tool | What ran | Result |
|---|---|---|
| `read_video` | library hit | about 1 s, no slot, no spend |
| `read_video` | live path | 5 beats, 35.5 s |
| `find_videos` | TikTok | 4 found, 3 written to the library, 41 s |
| `find_videos` | Instagram | 4 rows written, about 46 s, about $0.066 |
| `find_videos` | Instagram probe | 14 of 20 reels with plays and a shortcode, 26 s, $0.052 |
| `read_creator` | Instagram | 20 posts, 25 s |
| `read_creator` | TikTok | 20 posts, 22 s |

**Apify month spend:**
- $2.05 of the $5 free plan after Task 11.
- **$2.06 of $5 after this walk**, read from Apify's own usage endpoint on 2026-12-11.

The walk made no live Apify call. Its one `read_video` was a library hit, and the daily cap table holds no row for
2026-12-11.

## 6. Open items

**Found in this walk:**

1. **A question asked beside a skill ask gets no visible answer in the new look.** Spec section 3, rule 2's
   `also_answer`. The router flags it, the closing round answers it in at most three sentences, and the text is
   saved. But the new-look thread draws no prose in a turn that holds a hook, idea or script card
   (`answer-parts.ts`, owner rule of 2026-12-06: under a pack, the closing paragraph is narration). Live and after a
   reload, the answer is not shown.

   A fix needs a design call: where the answer sits next to the pack, and how the turn marks that text as an answer
   rather than narration. That means a flag on the saved block, a live signal in the stream, and a change in the
   thread renderer. It was not fixed here.
2. **The router call is slower in the app than in the eval.** Across the walk and the flags-on timing run there were
   18 router calls. 15 completed, in 1.36 to 2.27 s (median 2.02 s), against the eval's 955 ms. 3 hit the 2.5 s
   timeout and fell back to chat, which suited those asks. This is also why a question starts 1.8 s later with the
   flag on (section 4).

   Two causes, measured in part:
   - **The network.** From this machine, the round trip to DashScope's international endpoint was 182 to 662 ms
     (average 409 ms) in the one ping saved during the walk period; unsaved pings at other times read up to 824 ms.
     During the timing runs it was 176 to 185 ms. On the slow network a bare router call took 3.6 s on a new
     connection and about 1.0 s on a reused one. At 177 ms it took 1.5 s on a new connection and 1.0 to 1.3 s on a
     reused one.
   - **The route.** Inside the route the call took about 0.4 to 0.8 s more than bare. Where that time goes was not
     measured; a new connection on every turn is the likely part.

   A call cut at 2.5 s is aborted, which most likely drops its connection, so the next call starts cold too
   (inferred, not traced). On the slow network, six bare calls in a row with the 2.5 s cut all timed out. The same
   calls without the cut took about 1 s after the first.

   Before the flag goes on in production, read the `chat route` log line's `ms` there, or on a preview. Then decide
   whether to keep a connection warm, raise the timeout, or both.
3. In step 7, two composed-card attempts ended without a card. They took about 35 s of the 90 s turn, and the prose
   answer still came. The log does not say why the card was refused. It may be the Task 4 deferred item:
   `emit_card` still lists the hook set, idea set and script recipes in router mode, and refuses them when called.

4. **`find_videos` has no deadline or Stop of its own** (build ledger, Task 10 deferred). Its gather pipeline takes no
   signal, so once it starts neither the 120 s live-tool deadline nor Stop reaches its Apify runs, on TikTok or
   Instagram. Runs end at their own waits: 41 s measured on TikTok; on Instagram the profile runs inside are cut at
   their own 25 s budget.
5. **Apify spend most likely reaches the meter as $0.** This is pre-existing: the cost ledger reads a run's cost the
   moment it ends, before Apify fills it in for pay-per-event actors. In Task 11 the `usage_costs` rows for the
   Instagram hashtag actor were $0 on 3 of 3 runs and the profile actor $0 on 6 of 7, while Apify itself billed
   $0.052 and $0.0026. So `find_videos` (and most likely the other Apify tools) counts on the creator's meter at
   less than it cost.

**Carried from the build (deferred minors marked "fix before merge" in the build ledger):**

6. The one-card rewrite panel says "Rewrite these 1 script lines" (`decide.ts` `confirmPanel`): plural copy for one
   card, and a script card is not "script lines".
7. `argsFor` should cap a rewrite pack at 6 cards, so the panel never offers to rewrite more cards than will run.
8. Stop during the router wait is not seen without a reported disconnect. Fix: a checkpoint right after the router
   call returns in the chat route.
9. A `read_video` library hit should need at least one beat sentence; a row with none should take the live path.

**From the plan:**

10. Instagram search: wired. The probe passed and the second live check wrote 4 rows. It runs on the free plan's
   first page only.
11. TikTok profiles: `read_creator` read 20 TikTok posts live in Task 10. The 60 s cut for a hung or empty profile run
   was not measured against a missing account.
12. `source` in the router's schema stays unused until Part 4 builds the evidence map (`v1` to `v6`).

## 7. Deviations from the spec

The plan's decisions, each with its reason (plan, "Decisions made while planning"):

1. **Sealed (anonymous) visitors skip the router.** They bind no generator, and today's guarded loop already answers a
   skill ask with "making it needs a plan" (rule 5's outcome) without a router call.
2. **`also_answer` is answered in the closing round, after the cards**, not while the run starts. The loop keeps only
   post-card text, so an answer written before the cards would vanish on reload. Its text cap is 900 characters on
   those turns (600 otherwise). See open item 1: the new look does not draw it.
3. **Router routes to remix, test, account and explore give the existing prefilled field** (one tap) and never
   auto-spend. Ideas, hooks and script run directly.
4. **`Route` gains `rewrite`**, so a routed "punch these up" keeps the pack on screen.
5. **No nullable types in the strict schema**: an empty string or 0 stands for none.
6. **`source` is in the schema but unused until Part 4.**
7. **An answer to the chat model's own panel skips the router** and goes back to the model as the tool result. An
   answer to a router panel resolves to the option's stored intent, read from the stored block, never from the
   request body.
8. **`read_video` sits under `CHAT_APIFY_TOOLS` and the daily cap**, because it spends Apify unless the video is in
   the library. The spec listed only `find_videos` and `read_creator` under that flag.
9. **`find_videos` live search was TikTok first.** Instagram was wired only after its probe passed (Task 11).
10. **The cap is a Postgres table and an atomic function that fails closed**, not a Redis counter: Upstash is empty in
    production, so a Redis counter would fail open.
11. **The router call starts before the creator's question is written**, so it overlaps the route's own writes. The
    spec's "in parallel with the evidence fetch" waits for Part 4.
12. **The regex `predispatch` guess retires under the router.** The frame carries the router's decision, and there is
    no frame for a chat turn. The regex is kept only as the fallback when the router fails.

Rulings made during the build:
- An ask with no subject, no cards on screen and no niche goes to chat, not to a panel. The chat model then has
  `ask_user`, and the spec's panel needs options to offer.
- A link anywhere in the message counts as a video link (matched word by word).
- Model-initiated generator calls under the router are refused.
- The cap function refuses a cap below 1.
- Inputs and library preflights are checked before a cap slot is claimed.
- The TikTok profile refusal is narrowed to a run that hangs or comes back empty after 60 s.
- The router prompt tells the model to score an unclear skill ask 0.5 to 0.75, so it stays clear of the 0.8 run
  threshold.
