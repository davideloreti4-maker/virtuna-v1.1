# HANDOFF 2026-12-06 — engine review: what Attila sends to Qwen, what was fixed, what is next

Branch `claude/attila-engine-review-53dd97` (worktree of the same name), cut from `origin/main`
`d495154e7`. Written mid-session so the audit does not live only in a conversation. Line numbers are
as read on 2026-12-06; re-check before editing.

How to read the labels: **[checked]** = the session lead read the code or queried the database
itself. **[audit]** = reported by one of eight read-only audits, not re-read. **[measured]** = from
the 30-call live comparison in §3 (single samples).

## 0. Start the next session with this

```text
Continue the Attila engine review. Read docs/HANDOFF-2026-12-06-engine-review.md first: it holds the
owner's rulings, what batch 1 shipped, the three-model comparison and the open findings.

Rulings that stand: the engine runs on three models only (qwen4-max, qwen3.8-flash,
qwen3.8-omni-flash); the bar for the chat experience and the other pages is Claude, ChatGPT and
Perplexity; use Opus for subagents; small paid samples, agreed first.

Do next, in this order, each as its own PR:
1. Chat speed: thinking off on plain chat replies (measured 6.3 s -> 1.9 s to first text on
   qwen4-max). First run the 6-call check that composed cards still fire without it
   (scripts/probe-composed-card-rate.ts), then make the change in src/lib/tools/chat-agent-loop.ts.
2. Model move, non-scoring calls: audience synthesis to qwen4-max; text panel, characterize,
   distill, pillars, closing lines, edit agent, remix decode to qwen3.8-flash; the audio leg and the
   audience watch step to qwen3.8-omni-flash. Send enable_thinking:false explicitly at every call
   site that sends no switch today (section 3, migration hazards).
3. Prompt rewrite: the chat slice and base in .planning/corpus (regenerate with scripts/regen-kc.ts),
   remix adapt and decode for the 1:1 ruling with the transcript, platform-neutral wording, the
   [PLACEHOLDER] persona text. Small live sample per skill.
4. Then design, before building: the chat experience to the Claude/ChatGPT/Perplexity bar (progress
   while it searches, reads or composes; saving partial turns; a rolling thread summary; memory
   extracted from chats with a receipt; regenerate / edit / copy). Blueprint:
   git show lane/chat-parity:docs/HANDOFF-2026-08-21-chat-parity-execution.md

Ask me before: moving any call that changes a score creators see (ten viewers, the judge, the
transcript-to-viewers and per-group-weight fixes), any Apify-backed live run, and the SQL cleanup of
below-average rows in outlier_teardowns.

Local traps: start dev with LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false (the trunk .env.local
sets both true; production sets neither). The probe scripts are in .scratch/model-probe-2026-12-06/
of the engine-review worktree, gitignored.
```

## 1. Owner rulings this session

1. **Three models only:** `qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash`. `qwen3.7-flash` and
   `qwen3.5-omni-flash` retire. Embeddings (`text-embedding-v3`) and the edit worker's transcription
   stay as they are.
2. **The bar for the chat experience and the other pages is Claude, ChatGPT and Perplexity**
   ("feel like a billion-dollar company"): loading states, memory, instructions, context, general
   feel. The August gap audit is the blueprint: `git show
   lane/chat-parity:docs/HANDOFF-2026-08-21-chat-parity-execution.md` (nine lanes; web search and
   qwen4-max landed since, re-verify each lane).
3. Batch 1 (safe fixes) and the model side-by-side were approved ("Yes, start both").
4. His seven to-dos are the headings of §4: chat smoothness · chat consistency · skills (Edit, Apify
   …) · toolbelt/skills/connectors · skills and auto routing · engine learning loop · options,
   follow-ups, memory, context.

## 2. Batch 1 — done in this worktree, NOT committed

Four parallel lanes, each fix with a test seen failing first. No visible score changes.

**Chat and writing skills**
- "Write hooks" on an idea sends the idea as `anchor`, not `cards` (it returned ONE rewritten line:
  `hooks-runner` counted the pack; regression from #636). `thread-turn-next.tsx`, `composer.tsx`.
- Refine passes the original card as `cards: [line]` (+ `count: 1` for hooks), resolves the thread's
  audience with the user id, no longer emits three stages that never ran, and its closing note no
  longer cites a simulation score. `api/tools/refine/route.ts`, `lib/tools/refine.ts`.
- `emit_card`: the `stat_row` JSON schema now matches the zod validator (`{metric,label,receiptRef}`);
  the slot documentation is sent once. `lib/tools/emit-card-tool.ts`.
- The chat's own bundle now carries the selected audience and the creator steer ("Answer for this
  audience — …"); General is byte-identical. `api/tools/chat/route.ts`.
- `ideas/develop`: uses the thread audience; zero blocks → 502, no bill, no assistant message.
- `qwen4-max` priced at $1.50 / $4.50 per M in `engine/qwen/cost.ts`.

**Niche, platform, runners**
- `creatorNiche(row)` in `kc/profile-role-map.ts`: `niche_primary`, else the `/start` answer `niche`.
  Used by the role map, thin-profile check, the three writers' library read, remix, the text panel.
  Before this the niche typed at onboarding reached no prompt. `GET /api/profile/creator-profile`
  returns `niche` under the new look so the You page shows it.
- `lib/run-platform.ts`: the audience's platform, else the creator's first `target_platforms` (read
  from the guide query the shell already holds), else TikTok. Wired in `composer.tsx` (the
  non-`CONCEPT_V8` branch, which is what production runs).
- Script per-persona targeting applies only when `targetArchetype` is passed (it was measured at
  6.7% vs a 20% chance floor and marked DORMANT, yet ran for every calibrated audience).
- Hooks contract asks for the bare target slug (was "bracketed", contradicting target-assignment).
- NOT done on purpose: dropping the count-only wins/flops lines. It breaks
  `kc/__tests__/you-facts.unchanged.test.ts` ("never update with -u") and no production profile has
  wins or flops. Belongs to the prompt rewrite.

**Explore and remix**
- Explore distills a typed sentence into a search phrase (more than 3 words → `distillSearchQuery`
  with a caller gate); blank search uses the creator's niche; tiles below 1× their author's norm are
  dropped, unknown baselines last; the fit label is hidden when the audience's name gives too few
  words for anything but "Weak"; zero tiles → no bill, nothing saved, frame `cause: "no_results"`;
  cache hits keep `coverUrl`.
- Remix refuses a non-TikTok link with a 400 before any Apify run (`isTikTokHost`: tiktok.com and any
  subdomain, so `vt.`/`m.` short links still pass). Chat is no longer told remix takes any link.

**Apify**
- SECURITY: `audience/enrich-signature.ts` appended the full-access `APIFY_TOKEN` to the media URL it
  handed DashScope on every audience build. Now downloads with the token in a header, re-hosts at
  `videos/calibrate-temp/<uuid>.mp4`, signs for 300 s and deletes in `finally`. **Rotate the Apify token after this ships.**
- Typed failure kinds in `scraping/apify-provider.ts` (not found/private · provider unavailable ·
  timed out · quota) and honest copy in calibrate, account-read, connect, outcomes, `run-failure.ts`.
- Shared library: a live write never overwrites a `curated` row; rows need known followers, 3× and a
  view floor to be written. `grounding/corpus.ts`, `grounding/orchestrator.ts`.
- Following a creator no longer downloads twelve unused videos.

**Verified (2026-12-07, tree = main `648067e60` + this batch, uncommitted)**
- `tsc --noEmit` exit 0 · full suite 1185 files / 19,998 tests passed, 0 failed · `next build` ok.
- Live on a local server, e2e account, 9 paid chat turns, no Apify: remix refuses an Instagram link
  (400, nothing written); hooks from an idea in the real flow (ideas → button) gives 5 hooks about
  that idea and a closing line that owns them; chat on a pinned calibrated audience describes that
  audience; two typed hook asks dispatch with the audience line present and the guess pin off; a
  comparison ask cards; refine returns one rewrite of the given line with only real stages.
- NOT verified: nothing was looked at in a browser (API-level and component tests only); Explore and
  the audience build's download-and-re-host path (both need an Apify run); a composed card with a
  `stat_row` slot.

**Wired after the lanes:** `use-explore-stream.ts` (`noResults`), `use-remix-stream.ts` (reads the
frame field the route sends; the TikTok-only refusal reaches the turn via an `unsupportedLink`
cause), `FollowupHandler` gained `anchor`, `scraping/types.ts` widened.

**Local-env traps found:** the trunk `.env.local` sets `LIVE_SCRAPE_DEFAULT="true"` and
`ENGINE_GUESS_PIN="true"`; production sets neither. A local chat hooks run therefore calls Apify
first and pins dispatch. For a production-like run start dev with `LIVE_SCRAPE_DEFAULT=false
ENGINE_GUESS_PIN=false` (and unset `APIFY_TOKEN` to be sure nothing is spent).

**Follow-ups this batch surfaced**
- A pinned run's forced anchor replaces the tool args after the model writes its call
  (`chat-agent-loop.ts:1702`), so the chat model never sees the anchor: on an empty thread the
  closing line disowned its own correct cards. Fine in the real flow (the ideas are on screen).
- Refine's library search runs on the instruction text ("make it shorter and punchier"), and its
  score frame still carries a self-estimate as `band` / "7/10 stop" / `model: "sim1-flash"`.
- A typed hooks ask shows its first text after 54–60 s (the run happens before any prose).
- Chat still offers "Simulate", for which it has no tool.
- `/api/discover` shows below-norm tiles; ideas has no `count` (refine-an-idea writes four, keeps
  one); runner failures of remix still show generic copy in the composer turn; four client screens
  fall back to "check the handle" on their own (`calibration-flow.tsx`, `audience-create.tsx`,
  `use-you.ts:216`, `discover-grid.tsx:118`); an actor that reports success with an empty dataset
  still reads as not-found.
- Existing below-1× rows in `outlier_teardowns` (24 scraped rows, 12 under 1,000 views) and pre-fix
  "vs niche" rows need an owner-approved SQL cleanup. Three scripts still put the Apify token in a
  query string to Apify itself (`scripts/spike-free-subtitles.ts`,
  `probe-author-baseline-coverage.ts`, `verify-apify-first.ts`).

## 3. Model side-by-side [measured], 30 calls, about $0.10

Scripts and raw results: `.scratch/model-probe-2026-12-06/` in this worktree (gitignored — copy
before removing the worktree).

| Probe | Result |
|---|---|
| Thinking default | ON for all three. Leaving the switch out made a small JSON call 2–3× slower and ignored `max_tokens: 400` on the 3.8 models. |
| Off switch | `enable_thinking: false` is honoured on all three, omni included (docs only name `reasoning_effort: "none"` for omni; both work). |
| Chat first text (27K-char system, no tools) | qwen4-max thinking+1500 budget: 6.3 s / 5.0 s · qwen4-max thinking off: 1.9 s / 1.8 s · 3.8-flash off: 1.05 s. qwen4-max answers were right in both arms; 3.8-flash called a weak hook "it works" and used markdown emphasis. |
| Forced tool + thinking (qwen4-max) | Worked (docs say unsupported). One sample. |
| Small strict JSON on qwen4-max, thinking off | Returned a top-level array → would throw in `characterizeContent`. Keep small JSON calls on 3.8-flash. |
| One call sees + hears (3.8-omni-flash, existing unified prompt) | Schema pass 3/3; first transcript line identical to the stored read; 59 s clip took 20 s; but 4 scenes where the stored read has 7 (one 29 s cell); a tone-only clip came back with `emotion_arc: []` and scores `0` not `null` (trips `audioMixViolation`). |
| Ten viewers (`FOLD_MODEL`) | 3.8-flash: 10/10 viewers, avgCurveRange 0.33 / 0.28, completion 0.459 / 0.681 vs stored 0.362 / 0.659, 24–28 s (3.7-flash was recorded at ~14 s). 3.8-omni-flash: fine on the real clip (0.35, completion 0.318); on a colour-bars test clip all ten left by 5 s identically — and avgCurveRange scored that 0.77, so the metric does not catch a ten-way collapse. |
| Text panel (`FLASH_MODEL`) | 3.8-flash 8 / 3 / 1 stops vs 3.7-flash 6 / 2 / 1 on strong / generic / weak; ~1 s slower. |
| Audience synthesis (`QWEN_CALIBRATE_MODEL`) | qwen4-max and 3.8-flash both pass, 42 s vs 43 s. qwen4-max personas are creator-specific ("Frame-stepping VFX detectives"); 3.8-flash generic ("Passive Watchers") and echoed the prompt's example sentence. |

**Assignment that follows (not applied):**

| Call | Model | Thinking |
|---|---|---|
| Chat replies | qwen4-max | off by default (saves ~4 s to first text); keep on for composing turns until a 6-call card-rate check on qwen4-max says otherwise |
| Hooks, ideas, script, remix adapt/revise | qwen4-max | on, budget 1500 (unchanged) |
| Audience synthesis | qwen4-max | off, as measured |
| Text panel, characterize, distill, pillars, closing lines, judge, edit agent, remix decode, coherence | qwen3.8-flash | off, sent explicitly |
| Ten viewers | qwen3.8-flash for now; omni needs real clips | off |
| Audio leg of the video read; audience "watch" step | qwen3.8-omni-flash | off |
| Video leg | qwen3.8-flash | off |

**Migration hazards:** every call site that does not send a thinking switch will start thinking
(bake watch `enrich-signature.ts:373` with `max_tokens: 600`, unified read `omni-analysis.ts:382`,
`profile-bake.ts:449`, legacy `lib/ai/*`). In thinking mode 3.8 raises temperature below 0.6 to 0.6,
so scoring calls stay thinking-off (the Apollo judge is today's only thinking-on scorer). Moving any
simulation call shifts numbers creators see: bump `ENGINE_VERSION`, re-check the Strong / Mixed /
Weak cuts. Docs facts (relayed from Alibaba's international docs 2026-12-06): all three take image
and video, only omni takes audio (7 tokens/s, hears a video's own track); `max_tokens` covers
thinking + answer on qwen4-max only; explicit cache (`cache_control`) on qwen4-max (1 h option) and
3.8-flash; no batch discount for any of the three; `web_search` costs $10 per 1,000 calls; omni
30,000 RPM vs 60 RPM for qwen3.5-omni-flash.

## 4. Findings still open, under the owner's seven to-dos

**1. Chat smoothness**
- Every signed-in turn thinks (`composing` is default-on) and the reasoning is never shown;
  `chat-agent-loop.ts:1294` [checked]. First text 5–6 s vs 1.9 s with thinking off [measured].
- No SSE frame for a library search in flight, a web lookup (up to 45 s) or a card being composed
  [audit]. No per-round timeout or retry; a throw after a billed skill run loses the cards on reload;
  the raw provider message is shown (`chat/route.ts:758`) [audit].
- The writing calls do not stream (54–79 s silent). The Apollo judge gates the video result though
  the new result page shows nothing from it [audit].

**2. Chat consistency**
- `kc/compiled.ts` has two commits ever (2026-06-21 "Numen Studio", 2026-08-04). The chat slice says
  "not a content generator", lists four modes with no Script, says "Full authoring deferred to P5"
  five times and sends 3,400 chars of planning comments to the model; the tool directive bolted on
  after it says "DISPATCH EAGERLY" [checked]. Source: `.planning/corpus/*.md` + `scripts/regen-kc.ts`.
- Base prompt demands mechanisms; `CHAT_VOICE_RULE` forbids writing them [audit].
- count-hint writes "5 ideas" / "5 scripts" (ideas always returns 4, script 1) [audit].

**3. Skills**
- Remix adapt prompt is from June and contradicts the 1:1 ruling ("Adapt the FORMAT… not the
  content", "All 3 concepts must be meaningfully different", "share no topic words"), prefixed with
  the 30 KB scoring rubric; `engine/remix/adapt.ts:41-90` [checked]. Decode sees no transcript or
  on-screen text (`decode-prompts.ts:138`) [checked]. No reuse of perception/decode across users;
  adapt 2×180 s inside a 300 s route [audit].
- Video: the ten viewers get scene descriptions and the first ~3 s of speech only
  (`wave3/fold-prompts.ts:209`) [checked]; group weights are applied per viewer
  (`wave3/weighted-aggregator.ts:83`) [checked mechanism]; "Content:\nundefined" in the judge prompt
  (`deepseek.ts:399`) [checked]; platform never reaches a call; a failed link resolve is scored and
  billed; cache key omits the audience [audit]. **Fixing the first two moves the headline.**
- Simulation prompts: `[PLACEHOLDER …]` text sent for five niches
  (`wave3/persona-registry.ts:325`) [checked]; "TEN TikTok viewer archetypes" for every platform.
- Audience build: flash, thinking off, speech for at most 5 of 12 posts; thin gate passes a 2-post
  account; described audiences store strangers' captions as the creator's persona; nothing refreshes
  an audience (both crons unscheduled) [audit].
- Edit: flash, no turn history (`edit_turns` exists and is not passed), no creator context, sound
  and B-roll offered with nothing to add, failed analysis forces a re-upload; nothing of
  `2026-11-30-full-edit-design.md` is built [audit].
- Dead or orphaned model routes: `/api/intelligence`, `/api/analyze/[id]/chat` ("You are Apollo…"),
  `/api/surfaces/ideas|outliers`, `/api/remix/adapt` (the last three with no credit gate) [audit].

**4. Toolbelt and connectors**
- Chat tools: generate_ideas, generate_hooks, write_script, read_concept, request_input,
  revise_remix, search_corpus, emit_card, web_search, read_page. Missing: watch a video link, look at
  an image (unlock spec U7), search the creator's own saved work, save a fact, simulate (the voice
  rule tells it to offer "Simulate").
- Every Apify pull is TikTok-only; Instagram and YouTube can only be connected.

**5. Skills and auto routing**
- Routing is `tool_choice: auto`; guess-pin, repeat-ask pin and prose-call pin are off by default.
- A skill receives the model's `topic` string + at most 6 creator turns × 160 chars; chat's advice,
  library rows and web facts do not travel; skill buttons outside chat get no conversation.

**6. Learning loop**
- `reconciliations` 0 rows, `piece_posts` 0, the outcome screen is unmounted, `audience-drift` and
  `refresh-account-snapshots` are not in `vercel.json`; `engine/learning` is offline weight fitting.

**7. Options, follow-ups, memory, context**
- No cross-thread memory; nothing extracts what a creator says. In-thread: last 20 entries, no
  summary (`threads/chat-prior-turns.ts:266`); scripts replayed as a title, composed cards as 140
  chars, library rows and web answers gone next turn, simulation numbers (`threads.sim_seals`)
  invisible to chat [audit].
- Production data [checked]: 19 profiles, all five You facts empty on every one; 0 came through
  /start; 3 active accounts in 45 days (owner + e2e); `content_pillars` 24 rows and `account_posts`
  117 rows are read by no prompt; library 678 rows (532 curated), thin outside a few niches
  (finance 5, career 7, sports 7, travel 9).

**Stale text still shipped:** "Numen" label in persona chat (`runners/chat-runner.ts:170`);
`model: "sim1-flash"` stamped on every card; `docs/MODEL-POLICY.md` ("exactly two models", "Numen");
comments claiming Apollo is on qwen3.7-plus and that generation is thinking-off.

## 5. Order of the remaining work

1. Finish batch 1 (§2 "still owed"), commit, PR.
2. Prompt rewrite: chat slice + base (`.planning/corpus`), remix adapt/decode for 1:1 with the
   transcript, platform-neutral wording. Small live samples per skill. Re-record the bundle snapshot
   once, deliberately.
3. Model move (§3), simulation calls as their own change with a version bump.
4. Chat experience to the Claude / ChatGPT / Perplexity bar: thinking off on plain replies, progress
   frames for search / web / compose, partial-turn persistence, rolling thread summary, memory
   extraction with a receipt, regenerate / edit / copy, sources. Design first.
5. Simulation correctness (transcript to viewers, per-group weights) — owner decision, moves scores.
6. Learning loop, edit redesign, Instagram / YouTube sourcing: separate projects.
