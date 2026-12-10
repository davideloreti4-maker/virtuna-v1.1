# Proven-video engine: every output copied from a real video

Date: 2026-12-10 · Status: approved by the owner 2026-12-10 (after review 1) · Scope: engine only (other sessions own UI)

Parts 3–4 of the engine program. Part 1: `2026-12-10-three-models-design.md` (every call on
`qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash`; registry, guard, price). Part 2:
`2026-12-10-router-askback-tools-design.md` (router owns skill choice, the ask-back panel, Apify tools).

**Program order:** 1a (measure, registry, guard, group A moves) → 2 (router + ask-back) → 3 (this
spec: lock maps, pick, writing, checks) → 4 (chat proof + CHAT v2, which is shorter because the router
owns skills) → 1b (scoring moves, one owner-approved sample per group) → Apify tools (free plan,
testing only) → 5 (memory across chats, own spec) → the supply project. At most two workers at a time; 1b can
run beside 3 (different files).

## 1. Goal

Every hook, idea and script Attila makes is a close copy of one real proven video, with only the
subject swapped, and every claim the chat makes points at a real video. Today the outputs read
generic and the chat often argues from nothing. The bar: clearly better than template libraries
(Sandcastles-style), plain ChatGPT/Claude, and creator AI tools, on the same ask.

Success, checked on 10 asks before anything ships (section 9):

- 100% of skill items carry a real proven video (handle, link, its number).
- 90% or more of locked lines pass the copy rule (4.4) on Qwen's first write; 100% of the lines
  shipped pass it (after one repair, or the item is dropped).
- 90% or more of chat turns that say what works or what to do cite a real video.
- The new engine scores higher than today's engine in my blind read on 8 of 10 asks, and higher than
  plain `qwen4-max` on every skill ask (read defined in section 9).
- Median wait the same as today or shorter; cost per run no more than 20% above today.

## 2. What is wrong today (measured 2026-12-10, main `a084df35e`)

1. **The instructions fight the copy.** The script slice forces every script into a fixed 60 s
   shape (Hook 0–3 s, Setup 3–20, Turn 20–45, Payoff 45–55, CTA 55–60) and the script contract says
   "Hook → Setup → Turn → Payoff → CTA", so a source's own beats and timings are overwritten. The
   hooks slice (4,341 words) teaches six home-made archetypes plus its own example lines; the ideas
   slice teaches four more. The model writes from those, not from the source. The BASE (3,096 words,
   June 2026) is built around five modes including TEST scoring and is mostly mechanism lectures.
   Chat carries about 27K characters of this, plus four rule blocks written as strings in
   `chat-agent-loop.ts`, `chat-voice.ts`, `compare-hint.ts`, `count-hint.ts`.
2. **The copy is asked for, never checked.** The one-source header says "keep its cadence, its
   sentence shapes"; nothing measures it, and the model is never told which words matter. July's
   blind read (`docs/AB-GROUNDING-BLIND-2026-07-14.md`) found grounded hooks drifting into generic
   viral phrasing and "shape-copied nonsense".
3. **The pick is by topic, with a no-floor fallback.** `pickSource` takes the closest proven row by
   cosine to the ask; when nothing clears 0.58 it takes the nearest proven row at any distance. A
   template that cannot carry the subject still gets picked.
4. **The stored templates are uneven.** `hook_template` exists on all 524 curated rows but some are
   over-abstract ("[Number] [Product Type/Category]") or not templates at all ("[No spoken audio;
   relies on visual text overlay…]"). Slot names are vague; nothing records which words must stay.
5. **Chat proof is optional.** `search_corpus` is called "when a real example would make a strategy
   answer stronger"; there is no citation rule for claims.
6. **Nothing measures the cache.** No call reads `cached_tokens`; the meter prices every input token
   at the full rate. No call uses explicit caching or strict JSON schemas (65 use `json_object`).

The library (prod, `outlier_teardowns`): 524 curated rows extracted (328 Instagram, 174 TikTok, 22
YouTube), 285 proven at 3x followers or more, every one with timed beats and the sentences spoken in
each beat; last curated row added 2026-07-14. 149 scraped TikTok rows (95 proven) have a hook template
but no beats or per-beat sentences. About 38 curated rows have no spoken hook (visual-led).

## 3. Decisions

From the owner (2026-12-10):

- D1. The source does not need to match the topic; it must be able to carry it (transferability).
- D2. Copy close: hooks keep the template's exact words with only slot words changed. Scripts lock
  per line: lines whose exact words matter stay word for word with slots swapped; beat order, beat
  count and timing stay the same.
- D3. Chat: proof on every claim about what works or what to do; small talk and app questions exempt;
  no proof found means the answer says so and is labelled general.
- D4. One proven video per hooks run (12-07 ruling kept); each hook fills the slots with a different
  angle so they differ in substance.
- D5. Quality first. The weekly scrape pipeline, live fallback and a bulk scrape of a few thousand
  videos are the next project (section 11).
- D6. Same wait or faster.
- D7. Claude runs 10 asks and judges; old engine, new engine and plain `qwen4-max` side by side.
- D8 (revised after review 1, owner: "only qwen has the intelligence to tell if it makes sense").
  **Qwen does every step that needs judgement**: it decodes the library into lock maps, picks the
  source, writes every word of the output, and checks that it makes sense. **Code never writes
  words.** It copies the data that must not drift (beat names, beat times, the source attached to the
  output) and measures the copy against the lock map, sending Qwen one repair note when it drifted.
  Code assembly was dropped: Qwen filling slots never sees the finished sentence, code cannot make
  the small grammar changes a swap needs, and a script glued from fragments reads badly. The repo
  already shows Qwen copies close when told exactly what to keep: remix copies 1:1 and measured 0
  subject leaks over 5 live runs (project memory, remix-is-a-1to1-copy).

Mine, made while designing (owner may overrule any):

- D9. Re-decode every curated row into a lock map (4.1) instead of trusting the stored
  `hook_template`. The stored one is too uneven to measure a copy against.
- D10. Lock-map v1 is built from the transcript we already hold (no video download, no Apify).
  Visual-led rows (no speech, or the hook lives in on-screen text) are marked and kept out of the
  generators until the omni decode in the next project.
- D11. Scraped rows stay out of the generators until they have a lock map (they have no beats).
  They remain in chat evidence.
- D12. Each row gets a template strength grade (1–5, how distinctive the device is) at decode time;
  the pick prefers 3 and up. This answers July's "generic viral phrasing" finding: a faithful copy
  of a generic template is still generic.
- D13. The pick records its fit score on every run. That number sizes the live-fallback need in the
  next project with real data instead of a guess.
- D14. Remix (link → copy) keeps its own pipeline in this project. It moves onto the same lock map
  and copy rule afterwards; its omni blueprint already carries per-beat words, on-screen text and pace.
- D15. Scoring calls (the audience, Test, Apollo, the projection fields' meaning) are not touched.
- D16. Everything ships behind flags, default off. Merging deploys, so nothing changes for creators
  until the 10-ask check passes and the owner flips the flags.
- D17. The judging calls (pick, sense check) run on `qwen4-max` with thinking off, not on flash: a
  weaker model should not judge the stronger one's work, and these two calls decide the run.
- D18. Ideas, hooks and script chained from one another stay on the same source video through the
  existing `anchor-source` plumbing (an idea's hooks are built on the idea's video).

## 4. Design

### 4.1 Lock map (offline, once per library row)

A new nullable `lock_map jsonb` column and a `lock_embedding vector(768)` column on
`outlier_teardowns`, written by a one-off script. The lock map tells Qwen exactly which words carry
the video and tells code what to measure. Shape:

```ts
interface LockMap {
  version: 1;
  status: "ok" | "failed";           // failed = never given to a generator
  basis: "transcript";               // "omni" in the next project
  duration_s: number;
  words_per_second: number;          // from beat timings and sentence word counts
  transfer: {
    kind: "universal" | "category" | "creator_bound" | "visual_led";
    needs: string[];                 // e.g. "person on camera", "a result over time", "a product"
    fits: string;                    // one line: what kinds of subject can carry it
    strength: 1 | 2 | 3 | 4 | 5;     // 1 could open any video, 5 a precise device
  };
  idea: {
    premise: Template;               // "I [did something hard] for [time span] and [result]"
    belief: string;                  // what the audience believed
    reality: string;                 // what the video showed instead
    format: string;                  // copied from the row
  };
  hook_lines: number;                // the first N lines of beat 1 are the spoken hook
  beats: Array<{ name: string; start_s: number; end_s: number; lines: Line[] }>;
  film: {                            // copied from row columns, never invented
    setting: string | null; technique: string[]; editing: string | null; flavor: string | null;
  };
}

type Line =
  | { kind: "locked"; source: string; template: Template }
  | { kind: "shaped"; source: string; role: string; form: "question" | "statement" | "list" | "number";
      words: number; keep: string[] };   // keep: connectors that carry the turn ("But", "Here's why")

interface Template {
  text: string;                      // "I [action] for [time span] and you won't believe what happened"
  slots: Array<{ name: string; original: string; role: string; words: [number, number] }>;
}
```

Decode: `qwen4-max`, thinking on, strict `json_schema` (4.7), one call per row, input = the row's
beats, per-beat sentences, spoken hook, idea facet, why it works, format and film columns. The hook
lines are always locked; so is any line the decoder judges carries the device (the reveal, the turn
line, the payoff line, a sign-off). Everything else is shaped.

Code validates each map before it is stored (a ruler on Qwen's decode, nothing more):

- **Round trip.** Each template, filled with its own `original` slot values, reproduces its
  `source` line (case, punctuation and contractions normalised). This proves the lock describes what
  was actually said.
- Beat count and order equal the row's beats; times match; every source sentence appears once.
- Slot word ranges contain the original's word count.

A row that fails is re-decoded once with the failure named; if it still fails it is stored with
`status: "failed"` and never given to a generator. `lock_embedding` embeds `fits + premise + format`
with `text-embedding-v3` (the model retrieval already uses): it searches by what a template can carry,
not by the source's topic.

### 4.2 Pick by transferability (every hooks, ideas and script run)

1. Pool: lock maps with `status: "ok"`, proven (3x or more), `kind` not `creator_bound` or
   `visual_led`, strength 3 or more.
2. Shortlist by `lock_embedding` cosine to the ask plus the creator's niche, boosted for the
   creator's platform and for posts from the last 18 months; drop rows this creator was given in
   their last 10 runs (read from the stored run blocks; if a run does not store its source row id
   today, the plan adds it). Take the top 12, at most 2 per hook archetype.
3. One `qwen4-max` call (thinking off, strict schema) reads the 12 templates with their `fits` and
   `needs`, and scores each: fit 0–3 ("can this template carry this subject for this creator without
   breaking its promise?") with a one-line reason.
4. Best fit wins; ties go to the larger multiplier. If the best fit is below 2, one more pass judges
   the next 12 (strength 2 allowed, any platform); still below 2, the best is used and the miss is
   recorded. Every run records `fit` and the candidates (D13).
5. A chat hand-off (4.5) or a chained run (D18) skips the pick and uses that row.

The existing `onFind` covers stay: they show the compared rows. Target: under 5 s.

### 4.3 Writing (one `qwen4-max` call per run)

Qwen writes the whole output. Its user message carries the lock map, written for reading: each source
line in order, marked LOCKED (with its template, the words outside the brackets to keep word for
word, and each slot's role and original length) or SHAPED (its role, form and word count), the beat
names and times, the film note, the creator's context, the ask, and for hooks the people to write
for. Strict `json_schema`; thinking capped at 800 for hooks and ideas and 1,500 for script (env per
skill; lowered only if the check misses the time bar).

- **Hooks.** N hooks (the creator's count, default as today), one per audience person when the
  creator is calibrated (the `targetArchetype` binding stays), each a different angle in the slots.
  Per hook Qwen returns `hookLine`, `angle` and `why`; the card keeps `seedHook`, `channel`,
  `targetArchetype`, the projection fields and `mechanism` (from `why`). Code attaches the source and
  its `film` note and adds `parts: Array<{text, kept: boolean}>` from the measurement, so the UI can
  show kept and swapped words later.
- **Ideas.** Up to 4 per run (owner cap 12-08). Each puts a different subject into `idea.premise`
  and states this subject's belief and reality; Qwen writes `title` (the premise filled), `seedHook`
  (the hook template filled for that subject), `angle`, `take`. `format` comes from the row.
- **Script.** One script. Qwen writes every line of every beat: locked lines keep their words with
  the slots filled, shaped lines are new text in their role, form and length. Code builds the beat
  frame from the lock map, never from Qwen: `label` is the source beat name, `timing` the source
  times; `content` is Qwen's lines for that beat. `retentionMarker` comes from the source beat's
  description, filming fields from `film`. `openingBeatSeed` equals the first beat's content, as today
  (no pace notes inside `content`: the audience reads it verbatim).

### 4.4 Checks (after writing, before the audience steps)

Code measures; it never edits a word.

- **Copy rule, per locked line.** Every template word outside the brackets appears in Qwen's line, in
  order, with at most one small grammar change (articles, forms of be/do/have, pronouns,
  contractions: "a" → "an", "I took" → "I didn't take"). The words between them are read as the
  slot values. This is the remix fidelity readout from `echo-guard.ts`, made strict for locked
  lines only.
- Slot values inside their word range (±1); shaped lines within ±30% of their word count and the
  same form (a question stays a question); beat count and line count per beat equal the source's.
- **No subject leak:** no slot's original value and none of the source's named people, brands or
  places (`survivingSubjectTokens` in `echo-guard.ts`). Shared wording is never penalised.
- Hooks differ: no two hooks with the same slot values.

**Sense check, Qwen** (`qwen4-max`, thinking off, one call, strict schema, a separate call so it reads
the output fresh): per item `natural` (a person would say it), `promise_true` (the template's promise
is real for this subject), `specific` (would not fit any topic), each with a one-line reason.

An item failing either check goes back to Qwen once, in one repair call for all failing items, with
the exact failure named ("line 1 changed 'you won't believe what happened' to 'the results shocked
me'; keep the locked words"). Items that still fail are dropped, never shown unchecked. A run ships
at least one item; if none pass, it ends through the existing failed-run path (error copy and billing
handling unchanged).

### 4.5 Chat proof

- **Evidence before writing.** For every turn except small talk, the route pulls up to 6 proven rows
  in parallel with the thread and profile loads: 3 by the existing topical `embedding` and 3 by
  `lock_embedding` (so "why do 30-day videos work" finds 30-day formats as well as the subject),
  deduplicated, under a similarity floor. Curated and scraped rows both count. They go into the
  turn's user message as an EVIDENCE block: `[v1]`…`[v6]`, handle, platform, multiplier with its
  baseline, the hook line, format, why it worked in one line. The system prompt stays byte-stable.
  Small talk is decided by a new pure, unit-tested heuristic in the style of `pre-router.ts`: fewer
  than 4 words, a greeting or thanks, or a question about the app itself (account, plan, billing,
  how to use it).
- **Rules (in the chat prompt).** Any claim about what works or what to do cites the `[vN]` that
  shows it; cite only given rows, and only where they actually show the claim; numbers only from
  them; when the evidence is off target, call `search_corpus` with its filters; when nothing supports
  a claim, say so and label it general.
- **Showing it.** The route turns cited `[vN]` markers into the reference cards chat already renders
  (the `search_corpus` citation block, at most 4) and strips the markers from the streamed prose with
  a stream filter of the same kind as `plain-dashes.ts` (a marker split across chunks is held until
  it closes). No UI change.
- **Composed cards** (`emit_card` teardowns and comparisons) carry the cited rows in their proof slot.
- **Hand-off.** Each turn's evidence map (`vN` → row id) is stored on the turn record. The router
  (Part 2) reads the last two turns' maps and returns `source: "v2"`, so "make hooks like that one"
  runs on the video the chat just cited, through the existing `sourceId` plumbing.
- **Measured.** Each turn logs whether it cited, how many rows it was given, and whether it said
  "general". No blocking post-check: the 10-ask check decides whether one is needed.

### 4.6 Instructions v2

Same compile pipeline (`.planning/corpus/*.md` → `scripts/regen-kc.ts` → byte-stable constants),
new files under `.planning/corpus/v2/`:

- **BASE v2**, about 700 words: what Attila is now (copy a proven video's machine, swap the subject,
  test it on the creator's audience); the one rule (every output comes from a real video; numbers
  only from data); the voice (plain, short, peer); how to use the creator's context. No modes
  lecture, no TEST mode, no mechanism essays, no example lines (exemplars get copied verbatim:
  #482).
- **HOOKS, IDEAS, SCRIPT v2**, about 300–500 words each: the job; what LOCKED and SHAPED mean; the
  copy rule exactly as code measures it (so Qwen is told the same thing it is checked against);
  slots as specific as the original fill and about as long; the promise must be true for the new
  subject; one angle per person. Nothing about structure: the lock map carries it.
- **CHAT v2**: the chat slice plus every rule now written as code strings (compose, ground, web,
  voice, the ask-back panel, the Apify tools), in one file with the conditional variants (paid,
  anonymous, resume) as named sections the loop picks from. One place to read and review what the chat
  is told. With the router owning skill choice (Part 2), the dispatch rules ("DISPATCH EAGERLY", the
  card-claim rules, the cards-slot rule) leave the chat prompt; the anonymous free-content limit stays.

The old KC constants stay until the flags have been on for a week, then are deleted.
`KNOWLEDGE_CORE` (remix, scoring) is not touched in this project.

### 4.7 Qwen setup

| Call | Model | Thinking | Output |
|---|---|---|---|
| Lock-map decode (offline) | `qwen4-max` | on | strict schema |
| Pick (fit of 12) | `qwen4-max` | off | strict schema |
| Hooks / ideas writing | `qwen4-max` | 800 | strict schema |
| Script writing | `qwen4-max` | 1,500 | strict schema |
| Sense check, repair | `qwen4-max` | off | strict schema |
| Chat | `qwen4-max` | off (as today) | stream + tools |
| Router (Part 2) | `qwen3.8-flash` | off | strict schema |
| Evidence and pick embeddings | `text-embedding-v3` | n/a | n/a |

- **Prompt order for the cache:** fixed system prompt first, then fixed tool definitions, then
  everything per run (profile, evidence, lock map, ask). Writing prompts shrink from ~10K tokens to
  under 4K.
- **Measure first:** the meter reads `prompt_tokens_details.cached_tokens` on every call, logs it,
  and prices cached tokens at the discounted rate (rate confirmed from DashScope's price page in
  the plan, not assumed).
- **Explicit cache, measured:** the chat loop resends the same prefix on each of up to 6 tool rounds
  per turn. Add a `cache_control: {type: "ephemeral"}` marker on the system message and the last
  prior turn, on `qwen4-max` chat completions (5-minute life per the DashScope context-cache page;
  the 1-hour life is documented for the Responses API only, which we do not switch to here). Keep
  it only if the 10-ask run shows a lower time to first text or cost. The format and the 5-minute
  life are confirmed against the docs in the plan before the markers are written.
- `tool_choice: "required"` is not allowed with thinking on (DashScope docs); chat keeps thinking off
  and does not depend on it.
- **Strict schemas, proved first:** `src/lib/engine/wave3/fold-prompts.ts:375` records that DashScope
  did not honour strict `json_schema` on omni-flash. Step 1 of the build sends one strict-schema call
  to `qwen4-max` with thinking on and one with it off and checks the output obeys the schema. Where
  it does not, that call uses `json_object` with the same schema checked by zod, as today.

### 4.8 Flags and rollout

- `ENGINE_COPY_SKILLS` (comma list: `hooks,ideas,script`; unset = none) switches each skill to pick +
  write + checks + v2 prompt. Off = today's runner byte for byte.
- `CHAT_PROOF` (`on`/unset) switches chat to evidence-before-writing + CHAT v2.
- `QWEN_CACHE_MARKERS` (`on`/unset) adds the explicit cache markers.
- Database: the two new columns are additive and nullable; the backfill writes only them. Run
  through the SQL editor (never `supabase db push`, see project memory).

## 5. Wait budget

Today (measured 2026-11-30): hooks and script runs 54–79 s on `qwen4-max` with thinking 1,500 and a
~10K-token prompt.

New, per run (estimates until measured): evidence and shortlist under 1 s, pick 3–5 s, writing 15–35 s
(prompt under 4K tokens, thinking 800 to 1,500), checks 3–5 s, a repair when needed up to 10 s,
audience steps unchanged. The 10-ask run measures it; if the median is over today's, thinking budgets
drop first, then the sense check runs beside the projection step.

## 6. Cost

- Lock-map decode, once: about 524 × (3K input + 2.5K output incl. thinking) on `qwen4-max` ≈ $8 live,
  about half through DashScope's batch API (50% of live, Part 1); with retries and embeddings under $12.
- Per run: a smaller writing call, plus a pick and a check of about 2K input and 300 output tokens
  each (under half a cent each at $1.50 / $4.50 per million). Expected equal or lower than today;
  measured in the check.
- The 10-ask check: 10 asks × 3 arms, under $5. No Apify spend anywhere in this project.

## 7. What stays the same

Audience targets and the projection fields, Test and every scoring call, the usage meter, the card
shapes the UI reads (one field added), loading steps and their frames, the ideas cap of 4, the
hooks count rule, remix, Discover.

## 8. Risks

- **A close copy reads stiff for a far subject.** The pick keeps poor carriers out (fit below 2
  triggers a second shortlist); Qwen writes whole sentences, so grammar at the slot edges is its
  call; the sense check drops what does not read naturally.
- **Generic templates stay generic.** Strength grade at decode, pick prefers 3+; the sense check's
  `specific` flag catches generic fills.
- **The transcript is not what was said.** The lock locks the transcript's words; if Sandcastles'
  transcripts were cleaned up, we lock their version. The report shows every source line next to the
  output, and the omni decode (next project) re-checks against the audio.
- **The pool gets thin after the filters.** Measured right after the backfill: rows per `kind` and
  strength. If fewer than about 150 proven rows survive, the supply project moves up.
- **CHAT v2 moves the card rate.** The compare cue is pinned by test because rewording it changed the
  rate before. The existing composed-card probe (6 asks, new thread) runs on CHAT v2 as part of the
  check; the card rate may not drop.
- **Claude judging its own engine.** Blind order in the report, automatic metrics beside the read,
  every output shown in full so the owner can spot-check.
- **Visual-led hooks are out for now.** About 38 curated rows; they come back with the omni decode.

## 9. The 10-ask check

Arms: OLD (main, flags off), NEW (flags on), RAW (`qwen4-max`, no system prompt, the ask plus the
creator profile in one plain paragraph). Each ask runs once per arm on a new thread with its own
test profile. Skill asks call the runners directly with real Qwen calls and no billing, as the #674
live probe did; chat asks go through the chat route on local dev on a new thread. The exact recipe
(env loading without reading the env file by hand, per project memory) is fixed in the plan.

| # | Skill | Ask | Creator |
|---|---|---|---|
| 1 | hooks | why most people quit the gym by February | fitness coach, TikTok |
| 2 | hooks | paying off 20k of debt on a normal salary | personal finance, Instagram |
| 3 | hooks | 3 hooks: we cut onboarding from 2 weeks to 2 days | B2B SaaS founder, TikTok |
| 4 | hooks | the sourdough mistake every beginner makes | home baker, Instagram |
| 5 | ideas | skincare for people who hate 10-step routines | skincare, TikTok |
| 6 | ideas | screen time, from a dad's side | parenting, Instagram |
| 7 | script | why your phone battery dies faster in winter | tech explainer, TikTok |
| 8 | script | a cheap weekend in Lisbon | travel, Instagram |
| 9 | chat | why do "I tried X for 30 days" videos work, and should I do one for my cooking channel? | home cook, TikTok |
| 10 | chat | talking head or greenscreen for tax tips, which holds people better? | accountant, Instagram |

If the owner sends the asks from his own tests, they replace asks 1–8 one for one. The composed-card
probe (8) runs beside it on CHAT v2.

Measured per output: proof attached; the copy rule on locked lines (each arm against the source it
was built on, OLD included, so the gap is a number); subject leak; beats, lines and word counts
against the source; the sense check's `natural`/`promise_true`/`specific` run blind to arm on all
three arms; wall time; cost from the meter; chat citations per claim turn. Then my read, blind order,
1–5 "would a creator film this as it is", with a one-line reason. The report is a page with all three
arms side by side, each source line beside its copy, the numbers, and a verdict against section 1.

## 10. Build order

1. **Measure.** The 10-ask harness; OLD and RAW arms run and stored. (The meter's cache reading and
   the strict-schema proof calls are Part 1a and land first.)
2. **Lock maps.** Columns (owner OK), decode script, round-trip validator, backfill, pool counts.
3. **Pick + writing + checks** for hooks, then ideas, then script, behind `ENGINE_COPY_SKILLS`, with
   their v2 prompts and BASE v2.
4. **Chat proof** + CHAT v2 behind `CHAT_PROOF`; cache markers behind `QWEN_CACHE_MARKERS`.
5. **NEW arm**, report, verdict. Owner decides the flags.

Likely PRs: (1), (2), (3), (4); each tested with real calls, not mocks of our own code.

## 11. Next project (not this one)

Supply: a weekly job scraping fresh outliers on TikTok and Instagram (paid Apify plan), an omni
decode of each into a full lock map (with on-screen text and visual events), a bulk scrape of a few
thousand videos to widen the pool, and a live scrape inside a run when the best fit is below 2
(sized by D13's numbers). Remix moves onto the lock map and copy rule (D14).

## 12. Owner calls before build

- Decided 2026-12-10: add the two columns to prod `outlier_teardowns` and backfill them (writes only
  those columns).
- Optional, still open: the asks from the owner's own tests, to replace asks 1–8.
