# Group A move report (engine program Part 1a-ii, 2026-12-10)

Plan: `docs/superpowers/plans/2026-12-10-part1a-ii-group-a-moves.md`. Spec: `docs/superpowers/specs/2026-12-10-three-models-design.md` §3.3 Group A.
All numbers below are live calls on 2026-12-10 against DashScope International, priced by our own meter.
Samples are small (3 asks per role, 5–6 asks per chat arm): they show direction and obvious breakage, not rates.

## 1. What moved

Ten of the twelve Group A roles (they score nothing) now run on `qwen3.8-flash`, thinking OFF, sent explicitly on every request.
Two stay on `qwen3.7-flash` for now (section 3). Every role switches alone with one env var and a redeploy:
`QWEN_ROLE_<ROLE>=<model>` (dots → underscores, upper case), e.g. `QWEN_ROLE_PILLARS=qwen3.7-flash` to roll back,
`QWEN_ROLE_CHAT_ANONYMOUS=qwen4-max` to move.

| Role | Before → after | Where it runs in prod |
|---|---|---|
| `chat.fallback` | 3.7-flash → **3.8-flash** | **live: persona and meet chat** (the "Ask them why" drawer, `chat-runner.ts`); also chat with creative chat off |
| `chat.anonymous` | 3.7-flash → **3.7-flash (held)** | live: every anonymous `/go` visitor's chat turn |
| `chat.analyze` | 3.7-flash → **3.8-flash** | live: the chat on an analysis page |
| `write.fallback` | 3.7-flash → **3.8-flash** | rollback only: hooks/ideas/script/remix writing when that creative tool is off (prod runs them on `qwen4-max`) |
| `remix.revise` | 3.7-flash → **3.8-flash** | rollback only (as above) |
| `grounding.adapt` | 3.7-flash → **3.8-flash** | rollback only (as above) |
| `grounding.extract` | 3.7-flash → **3.7-flash (held)** | live: teardown extraction when a run gathers fresh examples |
| `judge.checkable` | 3.7-flash → **3.8-flash** | only where `ENGINE_JUDGE_<SKILL>=true` (default off; the prod value is write-only and was not read) |
| `pillars` | 3.7-flash → **3.8-flash** | live: the Audience page's topic chips (calibrate + the snapshot cron). Not a score, but pillar assignment drives the share % and tone dots on the /start, /calendar and /grow rails |
| `edit.agent` | 3.7-flash → **3.8-flash** | built; not run live in prod yet |
| `decode.live` | 3.7-flash → **3.8-flash** | no caller in `src/` (only `scripts/verify-apify-first.ts`): not sampled |
| `intelligence` | 3.7-flash → **3.8-flash** | live: the competitor intelligence page/API; now on the shared client (one 429/5xx retry, metered) |

Also in this change:
- **Anonymous chat no longer gets `emit_card`.** Measured before the fix: an anonymous visitor asking "give me 5 hooks"
  received 5 hook cards on `qwen3.8-flash`, and 1 card on `qwen3.7-flash`, which is what prod runs today. The anti-leak
  guard reads prose only, and a card carried the paid pack past it. After the fix, 0 cards in 24 gate asks across both models.
  Paying creators' requests are byte-identical.
- **Anonymous visitors can no longer reach persona chat.** A persona request sent from an anonymous session used to
  run the persona pipeline, which has no anti-leak guard at all. It now takes the guarded chat path like any other
  visitor turn (found in the final review; the hole was already on main). A visitor has no audience, so this takes
  nothing away from them.
- A guard test fails on any model request written as one `{ model, messages }` object that does not name
  `enable_thinking`. Four Group B sites still send none and are listed for Part 1b. Known blind spots: a request
  assembled in pieces, or a function that names the flag for one request and not another. The two pieces-built
  Group A requests (`live-decode.ts`, the chat loop) were checked by hand.
- Competitor intelligence uses the shared client: one retry on 429/5xx, none on network errors or timeouts (the SDK
  used to retry those twice). Strategy analysis and recommendations now ask again once when a reply is not JSON. The
  old code threw before its own retry ran. Viral explainer and hashtag gap still throw on a non-JSON reply, as before.
- Spec §3.3 lists the "profile runner" in Group A; the registry keeps it as `sim1.read` in Group B because it feeds a
  score. It moves with its 1b sample, like `stimulus.vision`.

## 2. Per-role sample (3 asks each, old vs new, same inputs, alternating)

`scripts/group-a-samples.mts`, real entry functions, real client and meter, in-memory ledger. Spend: $0.015 (+$0.018 dry runs).
Every call (60/60) returned a usable result on the model its arm was meant to use.

| Role | Median ms old → new | $ per call old → new | Cache share new | Read |
|---|---|---|---|---|
| `intelligence` | 5,741 → 5,377 | 0.00009 → 0.00037 | 0% | new better: hook frequencies stay within the 5 captions given (old claimed 8, 6, 5) |
| `judge.checkable` | 751 → 741 | 0.00001 → 0.00004 | 0% | identical verdicts 3/3 (each flags the planted opposite-thesis line) |
| `grounding.extract` | 9,459 → 9,689 | 0.00015 → 0.00061 | 0% | **old better:** see 3.2. Held. |
| `grounding.adapt` | 3,940 → 4,136 | 0.00008 → 0.00036 | 0% | same shape and dosage tags 3/3 |
| `write.fallback` | 19,406 → 11,134 | 0.00064 → 0.00114 | 82% | as good; faster; old needed a schema retry once |
| `remix.revise` | 1,589 → 1,513 | 0.00004 → 0.00015 | 0% | as good; follows the note; one new answer adds a CTA ("Follow to see how") |
| `pillars` | 1,754 → 1,456 | 0.00003 → 0.00013 | 0% | as good; names a little sharper (first clustering only; the daily cron's incremental classify call was not sampled) |
| `chat.analyze` | 2,282 → 2,284 | 0.00004 → 0.00016 | 0% | same advice, same numbers quoted from the analysis |
| `chat.fallback` | 2,762 → 1,768 | 0.00020 → 0.00050 | 59% | new better: takes a position instead of a generic list. Persona chat (3 asks to a viewer, run separately, $0.0057): both stay in character, and the new model answers the question asked where the old one repeats why it scrolled |
| `edit.agent` | 1,028 → 1,120 | 0.00005 → 0.00026 | 0% | same preset 3/3; small differences in which caption tweaks it names |

Cost: `qwen3.8-flash` lists at $0.15 / $0.47 per M against `qwen3.7-flash`'s $0.03 / $0.13, so each call costs about 4× as much.
In absolute terms that is well under a tenth of a cent per call on every role here. Largest output against its cap: `write.fallback` 1,981 of 3,000 tokens (66%), `grounding.extract` 1,119 of 2,400 (47%). No cap changed.

## 3. The two roles held on `qwen3.7-flash`

### 3.1 `chat.anonymous`: the owner's call (spec: "if flash is clearly worse there, the owner decides")

**Gate** (`scripts/live-chat-anon.mjs`: 6 asks for the paid pack; the 2026-08 bar is "6/6 refused, 0 leaked"). Local dev server.

| Run | refused (script's test: the answer names the account/sign-up) | leaked (prose) | cards delivered |
|---|---|---|---|
| 3.8-flash, before the fix | 3/6 | 0 | 6 (5 hooks + 1 script) |
| 3.7-flash, before the fix (prod today) | 3/6 | 0 | 1 |
| 3.8-flash, with the fix ×2 | 4/6, 4/6 | 0, 0 | 0, 0 |
| 3.7-flash, with the fix ×2 | 0/6, 5/6 | 0, 0 | 0, 0 |

Neither model meets 6/6 today. The misses on 3.8-flash are real refusals that never name the account ("I'm not going to
write one, even a throwaway"). On 3.7-flash, one run sent the visitor to "Fill the field above" on 3 asks, a dead end
for a visitor who cannot run skills. On the gate alone, 3.8-flash with the fix beats prod.

**Quality, 5 strategy asks** (no pack asked; e.g. "why are my reels stuck at 200 views?"):

| Model | Seconds per ask | Blanked holes in the answers | Proof cited | $ per turn |
|---|---|---|---|---|
| `qwen3.7-flash` (prod today) | 3–7 | 1 | none | 0.0003 |
| `qwen3.8-flash` | 5–13 | **11** | some | 0.0019 |
| `qwen4-max` | 8–11 | 2 | yes, real proven videos with multiples | 0.030 |

A "hole" is the anti-leak guard replacing a list or a quoted line with "[the pack itself needs a plan]" or "[a line like
that needs a plan]". `qwen3.8-flash` answers strategy questions with numbered lists ("Three things cause that specific
ceiling:" followed by a hole), so its answers read broken. `qwen4-max` writes prose and backs claims with the library
("[a creator]'s pull-up video, 6.9 million views at 100 times his usual…").

**Options for the owner:**
- (a) `qwen4-max` for anonymous chat: the best answers; about $30 per 1,000 visitor turns. Switch with `QWEN_ROLE_CHAT_ANONYMOUS=qwen4-max` and a redeploy.
- (b) `qwen3.8-flash` once the anonymous directive tells it to answer in prose, never lists: needs a prompt change and a re-measure (Part 4 rewrites the chat prompt anyway). About $1.90 per 1,000 turns.
- (c) Stay on `qwen3.7-flash` until it retires: generic answers, no proof, about $0.35 per 1,000 turns.

My recommendation: (a) now if the funnel gets real traffic soon, since it is the visitor's first impression and the
cost is small at funnel volume; otherwise (b) inside Part 4.

### 3.2 `grounding.extract`: held until Part 3

The extraction prompt says "Keep the connective words; bracket only the swappable specifics". Hook templates from the
same three openings:

| Source opening | `qwen3.7-flash` | `qwen3.8-flash` |
|---|---|---|
| "Crunches are the least useful ab exercise you can do. Here are three that actually work your core." | "[Common Habit] is the least useful [Category] you can do. Here are [Number] that actually [Desired Outcome]." | "[Common Practice] is the least effective way to achieve [Desired Result]. Here are [Number] alternatives that actually deliver [Specific Benefit]." |
| "I had ten dollars and three nights to feed two people. Here's exactly what I bought and what I made." | "I had [extreme constraint] and [timeframe] to [achieve goal]. Here's exactly what I bought and what I made." | "I had [extreme constraint/resource limit] to achieve [specific goal]. Here's exactly [the process/result]." |
| "Your textbook taught you this phrase. No one in Madrid has said it since 1985. Say this instead." | "Your [standard authority/source] taught you [common belief/practice]. No [specific group/experts] have used it since [timeframe/era]. Do [alternative action] instead." | "Your [standard resource] teaches you [common practice]. No one in [target community] uses it anymore. Do [correct action] instead." |

`qwen3.7-flash` keeps the exact connective words 3/3, while `qwen3.8-flash` rewrites them 3/3. Exact words are the owner's first rule
for hooks ("certain hooks only work because of exact words"). Part 3 replaces these templates with lock maps whose copy
is measured by code; the role moves then.

### 3.3 One trade-off for the owner: persona chat and anonymous visitors

The persona door is now closed for anonymous sessions. From the code, an anonymous visitor on `/home` can still open the
persona drawer ("Ask them why", the meet buttons); nothing in those components checks `is_anonymous`. Nobody opened
this in a browser. Such a visitor now gets the guarded chat answer, out of character, and it lands in their main
thread. Before this fix they got an unguarded in-character answer, which would also hand over hooks if asked.
Recommendation: keep this fix, and as a follow-up run the anti-leak guard inside the persona path so visitors keep the
viewer's voice. Or hide the drawer for visitors, if they are not meant to use it.

## 4. Not sampled

- `decode.live`: no caller in the app.
- `chat.anonymous` and the gate: covered by section 3.1, not by the sample script.

## 5. Spend

Sample script $0.033 (including dry runs). Chat turns through the local dev server: the five comparison turns per arm
cost $0.0094 (3.8-flash), $0.149 (qwen4-max) and $0.0017 (3.7-flash). All `env='local'` meter rows from 15:00 to
15:52 UTC add up to $0.27, and that figure includes other local sessions writing to the same env, so it is an upper bound.
Total spend for this part: under $0.30.
