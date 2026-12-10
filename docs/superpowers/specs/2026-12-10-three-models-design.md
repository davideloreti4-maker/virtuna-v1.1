# Three models, best price for the quality

Date: 2026-12-10 · Status: approved by the owner 2026-12-10 · Part 1 of the engine program
(Part 2: `2026-12-10-router-askback-tools-design.md`; Parts 3–4: `2026-12-10-proven-video-engine-design.md`)

## 1. Goal

Every model call on the platform runs on one of three models, each call set up for the best quality and
speed at the lowest price that keeps that quality:

- `qwen4-max`: the words creators read and the calls that judge.
- `qwen3.8-flash`: fast structured calls, routing, high-volume panels.
- `qwen3.8-omni-flash`: anything that watches or listens.

Exceptions (owner 2026-12-10): `text-embedding-v3` for search (none of the three makes embeddings);
`qwen3-asr-flash` only until a 5-reel test shows `qwen3.8-omni-flash` transcribes Instagram audio as well
(then it goes).

## 2. What runs today (main `a084df35e`, prod env has no model overrides, only `DASHSCOPE_API_KEY`)

| Default in code | Where | Calls |
|---|---|---|
| `qwen4-max` | `creative.ts` | chat, web tools, hooks/ideas/script/remix writing |
| `qwen3.8-flash` | `models.ts` (`QWEN_UTILITY_MODEL`) | distill, thread summary, remix decode, closing lines |
| `qwen3.7-flash` | `client.ts` `QWEN_REASONING_MODEL` (~40 files), `QWEN_APOLLO_MODEL`, `QWEN_CALIBRATE_MODEL`, `QWEN_WATCH_MODEL`, `QWEN_UNBOUND_CHAT_MODEL`, `FLASH_MODEL`, `FOLD_MODEL` | the audience build, Test's fold and judge, the text read and panels, characterize, simulate, react, profile, the edit agent, pillars, extraction, adapt, anonymous chat |
| `qwen3.5-omni-flash` | `client.ts` `QWEN_OMNI_MODEL` | video analysis, profile bake, split run |
| `qwen3-asr-flash` | `transcribe.ts` | Instagram audio for the audience watch |
| `text-embedding-v3` | `grounding/embedder.ts` | library search |
| `gemini-embedding-001`, Gemini, DeepSeek | `engine/corpus`, `engine/retrieval`, `ai/*`, `engine/gemini` | cannot run in prod (no key); the Apify webhook's corpus path is one of them |

Prices (`cost.ts`, provider list): `qwen4-max` $1.50 / $4.50 per M; `qwen3.8-flash` and
`qwen3.8-omni-flash` $0.15 / $0.47 (omni: every modality, audio included); `qwen3.7-flash` $0.03 / $0.13 up
to 32K input, $0.10 / $0.40 to 256K; `qwen3.5-omni-flash` $0.40 / $2.20 and $3.00 per M for audio input.

Spend, prod, last 14 days (`usage_costs`; little traffic, so a shape, not a forecast): chat on
`qwen4-max` is the largest line, at ~13,600 input tokens and ~117 output tokens per call, i.e. nearly
all of a chat turn's cost is re-sending its prompt on each tool round. A scored run spends ~$0.026 on
`qwen3.7-flash` (6 calls of ~30K input).

So: moving omni to `qwen3.8-omni-flash` lowers cost (audio by 20x); moving `qwen3.7-flash` calls to
`qwen3.8-flash` raises their cost (roughly +$0.01 to $0.02 on a scored run) for a newer model; the
lever that matters most for price is the chat prompt's size and its cache.

## 3. Design

### 3.1 One registry of roles

`src/lib/engine/qwen/roles.ts`: every call site names a ROLE; the registry maps each role to
`{ model, thinking, thinkingBudget, maxTokens, schema: "strict" | "object" }`. Env override per role
(`QWEN_ROLE_<ROLE>=model`) for rollback. All the scattered constants (`QWEN_REASONING_MODEL`,
`FLASH_MODEL`, `FOLD_MODEL`, …) become roles; `client.ts`'s exports stay as thin aliases so the ~30 tests
that mock it keep working.

**Guard test:** scans `src/` (tests excluded) for model id strings; any id outside the three, the
embedding model and (until its test) the ASR model fails the suite. The registry is the only place a
model is named.

### 3.2 Every call set up on purpose

- `enable_thinking` set explicitly on every call (`qwen3.8-flash` thinks when the field is missing: a
  small JSON call 2–3x slower, `max_tokens` ignored, measured 2026-12-06).
- `max_tokens` sized from the measured output of each role, with headroom.
- Strict `json_schema` where the build's first step proves DashScope honours it on that model; else
  `json_object` with the same schema checked by zod.
- **One retry policy in the client:** a 429 or 5xx is tried once more after a short backoff, inside
  the call's timeout. (Built fresh on main; the Nov fix in `~/virtuna-engine-ready` is 698 commits
  behind and never shipped.)
- **Cache:** fixed prefix first in every prompt; the meter reads `prompt_tokens_details.cached_tokens`
  and prices cache hits at DashScope's discounted rate where one is published (`qwen3.8-flash` and
  `qwen3.8-omni-flash` $0.016/M; `qwen4-max` unpublished, billed at the full input rate). Implicit
  caching only: the explicit option wrote twice and read nothing in the probe.
- **Batch API:** not available to us. DashScope International lists batch as unsupported for
  `qwen4-max` and `qwen3.8-flash` (read 2026-12-10, `docs/engine/QWEN-CAPABILITIES.md`), so offline jobs
  run live.

### 3.3 Moves

Group A, words and judgement nobody scores (move directly; checked by Part 3's 10 asks and a 3-ask
spot check per role):

| Role | Today | Target | Thinking |
|---|---|---|---|
| anonymous chat (`/go`) | 3.7-flash | 3.8-flash | off |
| edit agent | 3.7-flash | 3.8-flash | off |
| checkable judge, extraction, pillars, adapt, live decode, profile runner | 3.7-flash | 3.8-flash | off |
| stimulus vision (images) | 3.7-flash | 3.8-flash (takes images: probe 2026-12-10) | off |

Anonymous chat stays on flash for price: it is the funnel's free door and binds no generators. A
5-ask comparison against `qwen4-max` is in the report; if flash is clearly worse there, the owner
decides.

Group B, numbers creators see (each moves only with a sample and the owner's OK, as ruled 12-07):

| Group | Roles | Today | Target |
|---|---|---|---|
| B1 audience build | calibrate synth, watch | 3.7-flash (watch deaf + ASR) | synth `qwen4-max`, watch `qwen3.8-omni-flash` listening (branch `claude/audience-build-models`, d6eb33db1, local) |
| B2 video Test | omni analysis, split run, fold, Apollo judge | 3.5-omni-flash, 3.7-flash | omni roles `qwen3.8-omni-flash`, fold and judge `qwen3.8-flash` |
| B3 text read | text mode, predict panel, characterize, lanes | 3.7-flash | `qwen3.8-flash` |
| B4 viewers | react, simulate, profile bake | 3.7-flash, 3.5-omni-flash | `qwen3.8-flash`, `qwen3.8-omni-flash` |

Sample per group: 5 real inputs already in prod (videos, drafts or accounts), old and new model on the
same input. The table shows, per input, the numbers creators see (score /100, ring %, per-group weights,
retention points), the mean difference and rank agreement, time and cost, and the words side by side.
No ground truth exists (`reconciliations` has 0 rows), so the sample judges stability and sense, not
accuracy. The owner OKs each group.

ASR test: 5 Instagram reels transcribed by `qwen3-asr-flash` and by `qwen3.8-omni-flash`, word error
against each other and read by me against the audio where it can be fetched; omni replaces ASR if it is
as good at a comparable price.

### 3.4 Dead code

Gemini, DeepSeek and the Gemini embedder cannot run in prod (no keys). **Owner 2026-12-10: delete them.**
The plan lists every file and caller first. Careful with names: `src/lib/engine/deepseek.ts` is the
Apollo judge and runs on Qwen (`QWEN_APOLLO_MODEL`); only code that calls the Gemini or DeepSeek APIs
goes, the Qwen-backed judge stays (renamed to say what it is). The Apify webhook's corpus path that
embeds with Gemini moves to `text-embedding-v3` if a live caller needs it, else it goes too.

## 4. Check

- Guard test green; every role in the registry; `tsc`, suite, build.
- Group A: Part 3's 10 asks (chat, skills) plus 3 asks per moved role; time and cost per role before
  and after from the meter.
- Group B: one sample table per group, owner OK per group.
- Report: per role, model before and after, median time, cost per call, cache-hit share.

## 5. Rollout

Registry and guard ship first (no behaviour change: every role keeps today's model). Each move is a
one-line registry change behind its own PR or env override, so any role rolls back alone.

## 6. Owner calls

- OK each Group B sample before its move (the only call left open).
- Decided 2026-12-10: delete the Gemini and DeepSeek code.
