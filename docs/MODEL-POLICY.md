# Engine Model & Latency Policy

> **Which model a call runs is named in one place: `src/lib/engine/qwen/roles.ts`** (`roleModel(role)`,
> since 2026-12-10). When this doc and `roles.ts` disagree, `roles.ts` is right. This doc keeps the
> why: thinking mode, token budget, the rollback lever, and the measured history.
> Thinking re-measured **2026-08-21** at n=18/arm (two stale claims corrected — see the 🔴 blocks
> below). Goal: **Numen feels snappy while keeping quality.**
> Tune `max_tokens` from logged `usage` after real traffic — values below are measured where noted,
> else generous headroom rails.

## 🔴 Current state, 2026-12-10 — one registry of roles (engine program Parts 1a-i and 1a-ii)

Every model call names a **role** and asks `roleModel(role)` (`src/lib/engine/qwen/roles.ts`) at call
time. The registry maps each role to its model, a group, and where it is called (`where`). A guard
test (`qwen/__tests__/model-allowlist.test.ts`) fails if a model id appears anywhere else in `src/`
(`qwen/cost.ts`'s price table excepted). `qwen/models.ts` is gone; the Apollo judge that lived in
`engine/deepseek.ts` is now `engine/apollo-judge.ts`.

### The one rollback lever: `QWEN_ROLE_<ROLE>`

`QWEN_ROLE_<ROLE>=<model>` runs one role on another model. The key is the role name with dots turned
into underscores, upper case: `chat.anonymous` → `QWEN_ROLE_CHAT_ANONYMOUS`, `apollo` →
`QWEN_ROLE_APOLLO`, `audience.watch` → `QWEN_ROLE_AUDIENCE_WATCH`. Example:
`QWEN_ROLE_CHAT_ANALYZE=qwen3.7-flash`.

- The value is trimmed and read on every call. On Vercel an env change reaches the code with the next
  deploy.
- It is honoured **only** for a model in `ALLOWED_MODELS`: `qwen4-max`, `qwen3.8-flash`,
  `qwen3.8-omni-flash`, `text-embedding-v3`, `qwen3-asr-flash`, and the legacy `qwen3.7-flash` and
  `qwen3.5-omni-flash` until their roles move. **`qwen3.7-plus` and every other retired model are no
  longer valid targets.** Any other value is ignored: the role keeps its default, and the first such
  call in a server process logs one `console.warn` naming the key, the rejected value and the model
  used. An empty value counts as unset.
- An override does not bump `ENGINE_VERSION`. The prediction cache keys on it, so on a Group B role
  (a number creators see) cached rows keep replaying the old model's numbers. A lasting move is a
  one-line change in `roles.ts` plus the version bump.

**The old per-call env vars are retired and ignored:** `QWEN_REASONING_MODEL`, `QWEN_APOLLO_MODEL`,
`QWEN_CALIBRATE_MODEL`, `QWEN_WATCH_MODEL`, `QWEN_OMNI_MODEL`, `QWEN_ASR_MODEL`,
`QWEN_UNBOUND_CHAT_MODEL`, `QWEN_UTILITY_MODEL`, `QWEN_CREATIVE_MODEL`, `QWEN_DECODE_MODEL`,
`QWEN_EMBEDDING_MODEL`, `FLASH_MODEL`, `FOLD_MODEL`, `EMBEDDING_MODEL` (`RETIRED_MODEL_ENV` in
`roles.ts`). If one is still set, the first `getQwenClient()` build logs one warning ("retired model
env vars are set and ignored; use QWEN_ROLE_<ROLE> (roles.ts)") and every call runs its role's model.
Wherever the sections below name one of them as a seam or a rollback, that is history.

### What each role runs today

| Group | Roles | Default model |
|---|---|---|
| Words creators read | `chat` (signed-in chat, `chat` in `QWEN_CREATIVE_TOOLS`), `web` (the chat's web lookups), `write` (`creative()`: hooks, ideas, script, remix, the grounding brief) | `qwen4-max` |
| Utility | `utility` (search distill, the thread summary fold, remix decode, the closing line under a skill run) | `qwen3.8-flash` |
| Utility | `router` (the chat router: one call per typed signed-in chat turn when `CHAT_ROUTER=on`) | `qwen3.8-flash`, thinking off, strict json_schema |
| Utility | `embedding` | `text-embedding-v3` |
| Group A: scores nothing, 10 roles moved in Part 1a-ii | `chat.fallback`, `chat.analyze`, `write.fallback`, `remix.revise`, `grounding.adapt`, `judge.checkable`, `pillars`, `edit.agent`, `decode.live`, `intelligence` | `qwen3.8-flash`, thinking OFF (sent explicitly) |
| Group A: held back in Part 1a-ii (`docs/engine/GROUP-A-MOVE-REPORT.md`) | `chat.anonymous` (the artefact guard blanked 11 holes in `qwen3.8-flash`'s 5 strategy answers vs 1 on `qwen3.7-flash`; the owner decides), `grounding.extract` (`qwen3.8-flash` paraphrased the connective words in 3/3 hook templates; held until Part 3's lock maps) | `qwen3.7-flash` (legacy), thinking OFF (sent explicitly) |
| Group B: feeds a number creators see | `apollo`, `fold`, `text.read`, `characterize`, `lanes`, `simulate`, `pipeline.read`, `sim1.read`, `stimulus.vision`, `calibrate.synth`, `audience.watch`, `profile.bake.text`, `split.video` | `qwen3.7-flash` (legacy) |
| Group B | `omni.video`, `split.audio` | `qwen3.5-omni-flash` (legacy) |
| Group B | `asr` (Instagram audio) | `qwen3-asr-flash` |

`roles.ts` lists each role's call sites. The planned moves and their checks:
`docs/superpowers/specs/2026-12-10-three-models-design.md` §3.3.

### Moving to three models (owner rulings 2026-12-06, 2026-12-07, 2026-12-10)

The engine is moving onto **`qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash`** and nothing else;
`qwen3.7-flash` and `qwen3.5-omni-flash` retire (embeddings stay on `text-embedding-v3`). Moved so far:

| Moved | Role → model | Other levers |
|---|---|---|
| Chat replies (signed in) | `chat` → `qwen4-max`, thinking OFF unless `CHAT_THINKING=true` (sent explicitly, #650, 2026-12-07) | `QWEN_CREATIVE_TOOLS` without `chat` → `chat.fallback`; `CHAT_THINKING` |
| Chat's web lookups | `web` → `qwen4-max`, thinking OFF (sent explicitly since 2026-12-07) | `QWEN_CREATIVE_TOOLS` without `web` → no web tools |
| Hooks, ideas, script, remix adapt/revise, the grounding brief | `write` → `qwen4-max`, thinking ON (1500), through `creative.ts` | `QWEN_CREATIVE_TOOLS`: a tool that is off runs `write.fallback`, `remix.revise` or `grounding.adapt` |
| Search distill, the closing line under a skill run (hooks, ideas, script, refine), remix decode | `utility` → `qwen3.8-flash`, thinking OFF (2026-12-07) | — |
| Group A (10 of 12 roles: fallback chat, analyze chat, the fallback writers, remix revise, grounding adapt, checkable judge, pillars, edit agent, live decode, competitor intelligence) | → `qwen3.8-flash`, thinking OFF (2026-12-10, Part 1a-ii). Held on `qwen3.7-flash`: `chat.anonymous` (the artefact guard blanked 11 holes in `qwen3.8-flash`'s 5 answers vs 1 on `qwen3.7-flash`; the owner decides) and `grounding.extract` (`qwen3.8-flash` paraphrased the connective words in 3/3 hook templates; until Part 3's lock maps) | rollback per role: `QWEN_ROLE_<ROLE>=qwen3.7-flash`; a held role moves with `QWEN_ROLE_<ROLE>=qwen3.8-flash`; sample + gate: `docs/engine/GROUP-A-MOVE-REPORT.md` |

**Split out, waiting for the owner's OK with a sample (owner ruling 2026-12-07), branch
`claude/audience-build-models`:** the audience build (`calibrate.synth` → `qwen4-max`,
`audience.watch` → `qwen3.8-omni-flash` with thinking sent off), and `enable_thinking: false` on the
two omni calls (`omni-analysis.ts`, `profile-bake.ts`'s person-video watch, both `omni.video`). The
audience build writes the Audience ring %, the per-group weights and the ten viewers' lens. Until that
branch lands they stay where they were: `qwen3.7-flash`, the omni calls on `qwen3.5-omni-flash`.
Content pillars (`pillars`) and the edit agent (`edit.agent`) moved with Group A in Part 1a-ii.

**Not moved yet — each shifts numbers creators see, so each needs the owner's OK and an
`ENGINE_VERSION` bump:** the Group B roles above, among them the ten viewers (`fold`), the Apollo judge
(`apollo`), the video leg + coherence (`split.video`), the audio leg (`split.audio`; its scores show
as "Audio hook" / "First words" and feed Apollo), the text panel and predict panel (`text.read`;
Simulate / Read / Predict bands), characterize (`characterize`; the sealed stop %), the text read
(`pipeline.read`), simulate's person path (`simulate`). These still run on `qwen3.7-flash` /
`qwen3.5-omni-flash`.

**Send `enable_thinking` explicitly.** The qwen3.5–3.8 series and qwen4-max think when the field is
missing (DashScope docs; measured 2026-12-06 on the three new models: a small JSON call 2–3× slower,
`max_tokens` ignored). Every call moved above sends it. Four calls still send nothing, the four
`KNOWN_FLAGLESS` sites: `analyzeVideoWithOmni` (`omni-analysis.ts`) and the profile bake's
person-video watch (`profile-bake.ts`), both on `qwen3.5-omni-flash`, where the missing-field default
is **unmeasured** here; the audience bake's watch (`enrich-signature.ts`, role `audience.watch` =
`qwen3.7-flash`), which by the docs thinks inside its 600-token cap; and the Instagram audio
transcript (`qwen/transcribe.ts`, role `asr` = `qwen3-asr-flash`), where it is unchecked that the model
accepts the field. All four feed numbers creators see: the first three wait on the split-out branch,
the ASR call on its Part 1b sample.

A guard test (`qwen/__tests__/thinking-explicit.test.ts`) fails on any request that does not name the
flag; its `KNOWN_FLAGLESS` list holds the Group B sites still waiting for 1b.

The sections below are history up to 2026-08-21 unless they say otherwise. Model names, file names
and env seams in the history sections are as they were then; the roles above are what runs.

## Two models, platform-wide (history, superseded 2026-12-06)

The Qwen engine runs on **exactly two models**, split by ONE capability line — **audio**:

- **`qwen3.5-omni-flash`** — the **sensor**, and the only audio-capable model. Used ONLY where raw
  video audio must be ingested — as of 2026-08-05 that is the **Wave 0 read alone**. Audio is
  distilled once here into text (`audio_event`, transcript, emotion arc); everything downstream
  reasons over that.
- **`qwen3.7-flash`** — **everything else**, text AND video (sighted, deaf). Generation, SIM scoring,
  the fold, chat, decode/adapt.

…and, since 2026-08-05, with **NO exceptions**. Every scoped seam resolves to flash.

> 🔴 **CORRECTED 2026-08-21 — this section was stale by sixteen days.** It read: *"…with ONE scoped
> exception, held on `qwen3.7-plus` on live evidence: 🛑 UNBOUND CHAT (`QWEN_UNBOUND_CHAT_MODEL`) —
> the only genuine holdout left… it stays on plus until a harness proves otherwise."*
>
> `client.ts:199` has defaulted to `qwen3.7-flash` since 2026-08-05. The holdout was retired the
> same way Apollo's and CALIBRATE's were — by fixing OUR layer, not by paying for a bigger model.
> Flash did write the paid pack after refusing, but the cause was a QUOTE-SCOPED artefact guard and
> the pack arrives as enumerated STRUCTURE carrying no quotation marks. Extending
> `createArtefactGuard` to judge enumerated spans closed it on both arms: flash + structure guard
> measured 6/6 refused · 0/6 leaked, ×3 runs. The gate still binds — move that constant (since
> 2026-12-10 the `chat.anonymous` role) only behind a fresh `live-chat-anon.mjs` at 6/6 refused and 0
> leaked.

**Apollo and the CALIBRATE synth are no longer holdouts (2026-08-04).** Both failed on flash first
and both were **fixed rather than held back** — in each case the defect was in our own prompt/parse
layer, not in the model's ability to do the job:

- **Apollo** cited nothing because the contract never *required* the token. It said "name the §2
  lever" and "cite ONLY inside the auditable fields" — a restriction on *where* cites may go, which
  plus read as a mandate and flash read as permission not to. The § token is now demanded explicitly
  and enforced by a cite-coverage retry. Result: 6/6 dimensions cited, the identical cite set, and
  flash is the *deterministic* one (plus swings 52→80 on its own seed).
- **CALIBRATE** could not make 10 shares sum to 1.0 (Σ 0.75–0.85, all 7 runs) and flattened the shape
  in 2 of 7. `normalize-shares.ts` already repaired the arithmetic inside `SynthSchema`;
  `liftFlattenedAudience()` now repairs the nesting, and the call gained the retry it never had.
  Result: 3/3 on flash on this branch, ~12× cheaper and ~2× faster, persona quality unchanged.

> ⚠️ **One accepted behaviour change, not a bug: Apollo grades HARSHER on flash.** Same prompt, same
> clips, flash lands the hook band one step below plus, and hook carries ~80% of the composite
> (§2.0a) — so the headline score moves ~30 points on the videos measured (49 vs 80, 53 vs 82). The
> reasoning is sound and the citations are identical; flash is stricter, not wrong. This is a product
> judgment, and it is the thing to watch after the swap, because it moves a number users see.

**The reasoning model moved `qwen3.7-plus` → `qwen3.7-flash` on 2026-08-04** (owner call). Same
generation, still sighted, still deaf — so no call site changed capability and the audio boundary is
exactly where it was. Cost falls roughly 10×: **$0.03/$0.13** per M at ≤32K input against plus's
$0.40/$1.60 (flash is priced in context BANDS — $0.10/$0.40 through 256K, $0.20/$0.80 through 1M —
which `qwen/cost.ts` now models; a flat rate would have understated every video call). `ENGINE_VERSION`
bumped 3.21.0 → **3.22.0**: the prediction cache keys on it, so without the bump every row scored by
plus would keep replaying. Rollback was env-only then (`QWEN_REASONING_MODEL=qwen3.7-plus`) — but note
that rolling the model back does NOT roll the version back, so plus rows re-score once under 3.22.0.
**History: that lever is gone (2026-12-10).** `QWEN_REASONING_MODEL` is ignored and `qwen3.7-plus` is
not an allowed model; the only lever left is `QWEN_ROLE_<ROLE>` (top section).

### The 2026-08-04 A/B — both risks were real questions; one of them bit

Two things were flagged as unverifiable from source. Both were then measured live, and they came back
opposite ways. **This is why the swap was validated before merging, not after.**

**① Output diversity on the fold — PASSED.** `qwen3.6-flash` was retired in 2026-06-25 because plus
held multi-output reactions (SIM candidates, fold personas) far more distinct. That did NOT transfer
to the new generation. `scripts/fold-validate-r1.ts`, live, 8-segment video:

| | result | gate |
|---|---|---|
| diversity (`avgCurveRange`) | **0.28** | floor 0.10, healthy 0.27–0.41 ✅ |
| latency | **13.7s** | 90s ceiling ✅ |
| parse | clean first attempt, **no diversity retry** | ✅ |
| cost | 0.547¢ | — |

The cast spread is visible in the personas themselves: `tough_crowd` watch 25% / share 2 against
`sharer` watch 85% / share 80. Not a collapsed fold.

**② Apollo's thinking budget — FAILED, and Apollo was reverted.** `scripts/apollo-cite-harness.ts`,
same video, both models back to back:

| | `qwen3.7-plus` | `qwen3.7-flash` |
|---|---|---|
| composite | **81** | **53** |
| §-cites | `§2.1 §2.2 §2.3 §2.5` | **none** |
| hook lever | `§2.1 rapid context + specificity` | `contrast / curiosity gap` |
| latency | 59.7s | 17.1s |
| cost | 2.07¢ | 0.50¢ |

Flash emits **no framework citations at all** — every lever degrades to generic prose. That citation
is the product: this doc's own line for Apollo is *"cited, framework-grounded expert judgment (the
video moat)"*. The headline composite also swings 28 points on one clip. The 3× speedup is the tell
that `thinking_budget` is not being spent, and Apollo is the only call running thinking ON — which is
exactly why it is the only one that regressed.

> 🔑 **The lesson to keep: a cheaper model is not cheaper if it stops answering the question.** Flash
> is ~4× cheaper on this call and returns something that *looks* like an Apollo result — valid schema,
> plausible prose, sensible dimensions. Nothing in the type system, the tests, or the build would have
> caught it. Only running the real harness and reading the output did.

**③ The CALIBRATE synth — FAILED, and CALIBRATE was held on plus too.**
`scripts/calibrate-synth-harness.ts` drives the real exported `enrichSignature()` on a REAL 32-post
@zachking payload (`account_posts` + the 2026-07-17 `account_snapshots` profile — the same scrape
generation as the shipped audience row), byte-identical for both models:

| | `qwen3.7-plus` | `qwen3.7-flash` |
|---|---|---|
| runs passing | **3 / 3** | **0 / 7** |
| Σ persona shares | 1.00 every run | **0.75 – 0.85, never 1.0** |
| shape | nested correctly 3/3 | **flattened in 2 of 7** (`personas`/`persona_weights` at top level) |
| latency | 52.6–56.5s | ~20s |
| cost | ~0.63¢ | ~0.053¢ |

Flash breaks the two **hard** invariants in `SynthSchema` while satisfying every soft one. Its prose
was good — 10 distinct, creator-specific personas with real axis spread, no diversity collapse — so
the qwen3.6-flash failure this swap was watching for did **not** recur. What it cannot do is hold a
10-way constrained allocation: the shares simply do not add up.

That is not a quality regression, it is an **outage**. `defaultSynthesize` has no retry, so the zod
throw propagates to `calibration.ts:375` and every bake returns `{ error: "scrape_failed" }` — *after*
the Apify scrape is paid for, and blaming the scrape for a synthesis failure.

> ⚠️ **Correction — CALIBRATE is NOT a thinking-ON call site.** This document said it was, in this
> section, in *The thinking principle* below, and in the policy table (`Thinking: ON`, `max_tokens
> 6000`, `thinking_budget 2000`). The code has set `enable_thinking: false` at
> `enrich-signature.ts:391` (D-01) with `max_tokens: 8000` and no budget. **Apollo is the only
> thinking-ON call in the codebase** — `engine/deepseek.ts:554` (since 2026-12-10
> `engine/apollo-judge.ts`) holds the sole `enable_thinking: true`
> in non-test source; every other live call site sets it to `false`. So Apollo's failure mode (an
> unspent `thinking_budget`) never applied here, and the two calls failed for unrelated reasons.

> ⚠️ **The `Basis` column below predates this move.** Every measured latency, cost and diversity figure
> in the policy table was taken on `3.7-plus` (or earlier). The `max_tokens` rails are output-size
> budgets and carry over as safety rails, but the *measurements* have not been re-run on flash. They
> are kept as written because they record what was observed, not what runs now.

(Note, history: the competitor-intelligence files `src/lib/ai/deepseek.ts` + `gemini.ts` — despite
their names — resolved to `QWEN_REASONING_MODEL` via DashScope. This note called them dead; they are
live through `ai/intelligence-service.ts`. On 2026-12-10 they were renamed `ai/strategy-analysis.ts`
and `ai/viral-explainer.ts` and run on the `intelligence` role. The old `deepseek-chat` +
`gemini-2.5-flash-lite` providers are gone.) `QWEN_FAST_MODEL` is removed.

> Card badges are PRODUCT labels, not model ids: **`SIM-1 Flash` = text-only call**, **`SIM-1 Max` =
> with-video call**. The underlying model is the `sim1.read` role (`3.7-flash`) either way — and note the third collision in
> this area: `SIM-1 Flash` (tier) ≠ `omni-flash` (sensor model) ≠ `3.7-flash` (reasoning model).

## The thinking principle

**Thinking (chain-of-thought) is OFF by default.** We feed rich input (KC craft prompts, audience
repaint, grounding lines, omni sensor dumps), so CoT is usually redundant and its latency isn't worth
it. Live-proven on the SIM: thinking-off held identical verdict bands + better persona voice at
**~3–4× lower latency** (~55s → ~15s batched).

**Where thinking is ON** (recounted 2026-12-07 after #650, by grepping non-test `src/` for
`enable_thinking: true`, `creative(` and `thinking_budget`):
- **APOLLO video insight** — `engine/apollo-judge.ts` (role `apollo`; `engine/deepseek.ts` until
  2026-12-10), `enable_thinking: true` with `thinking_budget` =
  `DEEPSEEK_THINKING_BUDGET` (1500). Cited, framework-grounded expert judgment (the video moat). Budget
  A/B-tuned: depth held identically 3000→1000; 1500 chosen. Video reads are heavy + infrequent.
  Judgment-heavy *and* off the snappy per-request path.
- **The writing calls, through `creative()`** (`engine/qwen/creative.ts`): hooks (`hooks-runner`),
  ideas (`ideas-runner`), script (`script-runner`), the grounding brief (`grounding/adapt.ts`, per
  skill: hooks / ideas / script), remix adapt (`engine/remix/adapt.ts`) and remix revise
  (`engine/remix/revise.ts`). For a tool listed in `QWEN_CREATIVE_TOOLS` (unset = every tool) the
  call moves to the `write` role (qwen4-max) with thinking on, capped at
  `CREATIVE_THINKING_BUDGET` (1500). A tool that is off keeps its own params: its own role
  (`write.fallback`, `remix.revise` or `grounding.adapt`, all `qwen3.8-flash` since 2026-12-10), thinking off, which is
  what the GENERATE / ADAPT rows in the table below describe. This count did not read
  production's `QWEN_CREATIVE_TOOLS`.

**OFF unless switched on:**
- **COMPOSED-CARD CHAT** — `chat-agent-loop.ts`, `enable_thinking: thinking` with
  `thinking = chatThinkingEnabled()`. Off on every turn since 2026-12-07 (#650), and sent explicitly
  as `false`, because qwen4-max and the 3.8 models think when the field is missing.
  `CHAT_THINKING=true` turns it back on for every turn (budget 1500 on qwen4-max). From 2026-08-12
  to 2026-12-07 it followed `composing`, so it was on for every signed-in turn, on the snappy
  per-request path. See the row in the table below and the measurement at the call site.
- **EDIT agent** — `edit/agent/model.ts` (role `edit.agent`) sends `enable_thinking: thinking` from
  `AGENT_LIMITS.thinking`, which is `false` (`edit/agent/loop.ts`).

> 🔴 **CORRECTED 2026-12-07.** This section said *"Thinking is ON in exactly TWO places"*: Apollo
> and the composed-card chat (`chatThinkingEnabled(composing)`). #650 turned the chat off, and the
> count had already missed the `creative()` writing calls (qwen4-max, thinking capped at 1500) since
> `creative.ts` landed. Same lesson as the note below: re-grep before trusting a count here.

> 🔴 **CORRECTED 2026-08-21.** This section said *"Thinking is ON in exactly ONE place"* and
> *"`engine/deepseek.ts:554` is the only `enable_thinking: true` in non-test source"*, verified by
> grep on 2026-08-04. A second one landed on 2026-08-12 (`1050d7a9`) and the claim was never
> re-checked — so the file asserted "one" while the highest-volume model call in the product was
> quietly thinking on every turn. A grep-dated claim expires the next time someone commits.
> (The older ⚠️ correction above — CALIBRATE is NOT thinking-ON — still stands.)

## `max_tokens` semantics (DashScope)

`max_tokens` caps **output (completion) tokens**, and **thinking tokens count toward it**. So:
- **thinking OFF** → `max_tokens` = visible-answer budget.
- **thinking ON** → `max_tokens` = `thinking_budget` + answer (NEVER set tight, or the answer truncates).

**It is a SAFETY RAIL, not a latency lever.** Set it generously (~1.5–2× expected output): too tight
truncates the JSON → `safeParse` fails → silent drops (batched SIM) or a lost audience half (fold).
Unused headroom is free (you pay actual output, not the cap).

## Policy table

The Model column names the role in `roles.ts` and its default today. Any row rolls back alone with
`QWEN_ROLE_<ROLE>` (top section); a Group B row also needs an `ENGINE_VERSION` bump to move for good.

| Role | Call sites | Model (role → default) | Thinking | max_tokens | thinking_budget | Basis |
|------|-----------|-------|----------|-----------|-----------------|-------|
| **SIMULATE** N=1 | `run-flash-text-mode` (react/script opener) | `text.read` → `qwen3.7-flash` | OFF | 1000 | — | measured ~400–500, ×2 rail |
| **SIMULATE** batch | `run-flash-text-mode` (hooks/ideas/remix, N≤5) | `text.read` → `qwen3.7-flash` | OFF | 3500 | — | measured ~1.9k @ N=5, ×~1.8 rail |
| **GENERATE** hooks | `hooks-runner` | `write.fallback` → `qwen3.8-flash` (2026-12-10; tool off; on: `write`, above) | OFF | 1500 | — | measured 587/791, ×~2 rail |
| **GENERATE** ideas | `ideas-runner` | `write.fallback` → `qwen3.8-flash` (2026-12-10; tool off) | OFF | 2000 | — | est. (richer × 4) |
| **GENERATE** script | `script-runner` | `write.fallback` → `qwen3.8-flash` (2026-12-10; tool off) | OFF | 2000 | — | est. (beats) |
| **ADAPT** | `remix/adapt` | `write.fallback` → `qwen3.8-flash` (2026-12-10; tool off) | OFF | 1200 | — | rail |
| **DECODE** | `remix/decode` | `utility` → `qwen3.8-flash` (2026-12-07) | OFF | 1400 | — | rail. Live 2026-12-07 on the comedy fixture: 4 beats, 6.6 s |
| **CLOSING LINE** | the 4 tool-route follow-ups (hooks, ideas, script, refine) | `utility` → `qwen3.8-flash` (2026-12-07) | OFF | 2000 | — | one line under the cards; streamed |
| **CONVERSE** chat | `chat-runner` (`chat.fallback`), `analyze/[id]/chat` (`chat.analyze`) (the tool-route follow-ups moved to CLOSING LINE, 2026-12-07) | `chat.fallback` / `chat.analyze` → `qwen3.8-flash` (2026-12-10) | OFF | 2000 | — | bound runaway; streamed |
| **CONVERSE** composed-card chat | `chat-agent-loop` (the live `/api/tools/chat` path) | `chat` → `qwen4-max` for signed-in turns that can make things (`chat` in `QWEN_CREATIVE_TOOLS`, else `chat.fallback`); visitor turns, which bind no generator, run `chat.anonymous` → `qwen3.7-flash`. A visitor's turn is not offered `emit_card` (2026-12-10, `cardsBound`), and a visitor cannot open persona or meet chat: the route drops their `personaGrounding`, so the turn stays on this guarded loop (2026-12-10) | OFF for both (sent explicitly) | 4000 | — | the highest-volume model call in the product. Thinking was ON for every composing turn (= every signed-in turn, `COMPOSED_CARDS` default ON) until 2026-12-07. On qwen4-max it cost ~4 s to first text (6.3 / 5.0 s vs 1.9 / 1.8 s off, 2026-12-06); the card rate held without it on comparison asks (6/6 off on local dev vs 5/6 on prod the day before, n=6 per arm). Re-measured 2026-12-07 on qwen4-max with thinking off (local dev, `scripts/probe-composed-card-rate.ts` asks 2-4, one fresh thread each): 2/3 carded — endings (first text 13.9 s) and story-time structure (15.1 s) composed a card; the format breakdown ran 3 library searches and answered in prose (~87 s, machine heavily loaded). With the comparison check (6/6), 8/9. One sample per ask, so a rate, not a verdict; rollback is `CHAT_THINKING=true` + redeploy. `composing` still drives rounds + budget. Rollback seam: `CHAT_THINKING=true` (budget 1500 on qwen4-max) |
| **TEXT-ANALYZE** (no-video path) | `pipeline.ts` gemini_analysis | `pipeline.read` → `qwen3.7-flash` | OFF | 2000 | — | fixed 2026-06-25 (was unbounded + thinking-unset) |
| **FOLD** (Read audience sim) | `wave3/fold` | `fold` → `qwen3.7-flash` (video, deaf) | OFF | 8000 | — | 10 personas × N segments; independence directive is the diversity lever. ✅ **validated live 2026-06-26** (5-seg video: 40.9s/90s, diversity 0.31 first-attempt no-retry, 0.56¢; `scripts/fold-validate-r1.ts`) |
| **CALIBRATE** synth | `audience/enrich-signature` (synth call) | `calibrate.synth` → `qwen3.7-flash` | OFF | 8000 | — | v2 persona output (~3.5k) + headroom. ✅ **on flash** — raw flash was 0/7 (Σshares 0.75–0.85); normalize-shares + `liftFlattenedAudience()` + 1 retry → 3/3, ~12× cheaper, ~2× faster. Rollback: `QWEN_ROLE_CALIBRATE_SYNTH` |
| **SENSOR** read | `qwen/omni-analysis` (Wave 0) | `omni.video` → `qwen3.5-omni-flash` | OFF | 8000 | — | audio in; sensor dump |
| **BAKE-WATCH** | `enrich-signature` (watch call) | `audience.watch` → `qwen3.7-flash` (video, deaf) | OFF | 600 | — | per-video watch notes. ✅ **moved off omni 2026-08-05** — it was the last video call routed to the audio model, an exception to the rule above rather than an instance of it. Speech now arrives as the post's own native subtitles (free, same bundle scrape, fetched BEFORE the watch), exactly as the fold and the Wave 0 split do it. Non-speech audio character (music/sfx/tone) is genuinely lost and the prompt forbids inventing it. Rollback: `QWEN_ROLE_AUDIENCE_WATCH` |
| **APOLLO** video insight | `engine/apollo-judge` | `apollo` → `qwen3.7-flash` (video, deaf) | **ON** | 3000 | 1500 | the reasoning moat (A/B-tuned). ✅ **on flash** — cited nothing until the contract REQUIRED the § token; now 6/6 dims cited, identical cite set, deterministic. ⚠️ grades ~30 composite points harsher. Rollback: `QWEN_ROLE_APOLLO` |

### Notes
- All scoring/generation calls keep `temperature: 0` + `seed: QWEN_SEED` (determinism). The **fold**
  baseline is `temperature: 0` too, but auto-perturbs to `FOLD_DIVERSITY_RETRY_TEMP` (0.7) on a
  diversity-collapse retry — the old retry re-ran the identical deterministic call (a no-op).
  Reproducibility is no longer a HARD requirement (2026-06-25): `FOLD_TEMPERATURE` env can raise the base.
- Model levers: a model is named only in `roles.ts`, and the one env lever is `QWEN_ROLE_<ROLE>`
  (top section). The seams this bullet used to list (`QWEN_OMNI_MODEL`, `QWEN_REASONING_MODEL`,
  `QWEN_CREATIVE_MODEL`, `QWEN_UTILITY_MODEL` in `qwen/models.ts`, and the scoped `QWEN_APOLLO_MODEL`,
  `QWEN_CALIBRATE_MODEL`, `QWEN_UNBOUND_CHAT_MODEL`, `QWEN_WATCH_MODEL`) were retired 2026-12-10 and
  are ignored, with one warning from `getQwenClient()` if any is set. Each became one or more roles, so
  a path can still be held or released on its own. `QWEN_FAST_MODEL` was removed earlier.
  `QWEN_CREATIVE_TOOLS` (which tools run on `write`, `chat`, `web`) and `CHAT_THINKING` are not model
  names and stay.
- `enable_thinking: false` is a DashScope extension (apply via the `@ts-expect-error` pattern).
- **Thinking seams:** `CHAT_THINKING` (`chat-agent-loop.ts`): chat reasoning is OFF unless it is exactly
  `"true"` (since 2026-12-07; before that it followed `composing`, i.e. on for every signed-in turn).
  The request always carries `enable_thinking`, because qwen4-max and the 3.8 models think when it is
  missing.
- **Measured NEGATIVE, do not re-run:** thinking on the GENERATORS. `hooks-runner` at its 1500 rail,
  n=6/arm (2026-08-21): 5 cards delivered in every arm — no truncation, and raising the rail to 4000
  changed nothing — but **35.4s against 13.2s** thinking-off. Generation stays thinking-off.
- **Also measured negative:** thinking does NOT rescue the chat asks that never compose a card
  (`ending` / `opening` / `greenscreen` scored **0/9 in both arms**). That selection defect is real
  and open, but it is not a reasoning problem — do not spend a session pointing this knob at it.
- Estimated `max_tokens` are rails with headroom — verify against one real output per site; bump if any truncates.

## Rollout (history, 2026-06)
- **PR-1 (S3′):** SIM batching + generate-rate-rank + SIM thinking-off. ✅ done + proven.
- **PR-2 (thinking policy):** thinking-off on generate/adapt/decode/chat; calibrate thinking-on; budgets set. ✅
- **PR-3 (R1′ model consolidation, 2026-06-25):** retire 3.6-flash → 3.7-plus (SIM); fold omni-flash →
  3.7-plus (sighted/deaf) + independence directive + real diversity retry; fix the no-video text-analyze
  gaps; cut dead `wave3.ts`; retire `QWEN_FAST_MODEL`. ✅ this change.
- **R1′ fold live validation (2026-06-26):** ✅ **clean PASS** — real `runFold` on a 5-segment video:
  40.9s/90s, diversity **0.31 first-attempt (no retry)**, 0.56¢. The 3.7-plus fold holds the 10 personas
  distinct natively (the collapse was a small-model artifact). Harness `scripts/fold-validate-r1.ts`.
- **Follow-up (R1′b, not yet built):** unify the fold onto the ambient audience (repaint the 10 archetypes
  with the calibrated signature; General → byte-identical) + surface the Read audience reaction on the
  thread with the `SIM-1 Max` badge.
