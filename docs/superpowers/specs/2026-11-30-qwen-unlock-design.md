# Unlocking Qwen across Maven: design

2026-11-30. The owner, in his words: "for all the other tools i have the feeling qwen is not fully
unlocked", "run it but quick and then move forward", then "so we use qwen4 everywere important?
(simulation, audience etc etdc) and fix the 2 catches" (the catches: web search did nothing, and the
unlocked tools were about four times slower).

## 1. What was measured

Every reasoning call in Maven runs on `qwen3.7-flash` with thinking off and answers capped at 400 to 3,500
tokens; the chat has five tools (search Maven's corpus, ask the creator, show a card, revise a remix, run a
skill) and none that reaches the web.

A quick side-by-side on 2026-11-30 (`.scratch/qwen-unlock/` in the trunk, not committed): the real hooks and
script pipelines, the same profile and grounding, 3 asks each, every reasoning call sent to `qwen4-max`.
Costs for qwen4-max use qwen3.8-max's list price ($2 / $6 per M); no list price was found for qwen4-max.

| Setting | Time per run | Cost per run | Result |
|---|---|---|---|
| Today (`qwen3.7-flash`, thinking off) | 22 to 28 s | about $0.0006 | generic hooks ("Here's the truth no one tells you"), one vague claim per script beat, an invented tool |
| `qwen4-max`, thinking off | 25 to 40 s | about $0.04 | hooks better than today but some copied from the reference videos word for word; **all 3 scripts failed** (malformed beats) |
| `qwen4-max`, thinking capped at 1,500 tokens | **54 to 79 s** | about $0.05 to $0.06 | as good as unlimited thinking: specific hooks ("Loan dropped Monday. By Thursday I had £11 left and four Deliveroo bags."), scripts with itemised, consistent numbers and honest gaps (`[X] minutes`) instead of invented facts |
| `qwen4-max`, unlimited thinking | 80 to 135 s | about $0.06 to $0.08 | the same quality as the capped setting |

Web search:
- The chat-completions flag `enable_search` changed nothing: the model said it had no live data, on
  `qwen4-max` and `qwen3.8-max`.
- DashScope's **Responses API** has built-in tools that do work on `qwen4-max`, with the key we have:
  - `web_search` ran 6 real searches and found this week's offer (120 s, about 70,000 input tokens,
    most of them cached);
  - `web_extractor` read a given page and quoted it correctly (20 s);
  - `code_interpreter` ran code (16 s).

## 2. Decisions

| | Decision | Why |
|---|---|---|
| U1 | **Writing** moves to `qwen4-max`, thinking on and capped (`thinking_budget` 1,500), answers up to 32,000 tokens: hooks, script, ideas, remix (adapt and revise), refine, the chat's replies and its tool choices. | §1: capped thinking keeps the full quality at about half the wait; thinking off breaks scripts. |
| U2 | **Audience building** (calibrate, profile bake) moves too, after one side-by-side on 3 real accounts. | It runs once per account, so cost and wait barely matter; its output feeds every later run. |
| U3 | **The simulation** (the persona reactions and the score) moves only after its own side-by-side: 5 real videos, today against `qwen4-max`. The owner reads the reactions; the scores' shift is measured, and the bands (Strong / Mixed / Weak) re-set if they move. | It is the number creators see, and one simulation makes many calls, so its cost grows the most. The flash switch of 2026-08-04 already moved scores by about 30 points. |
| U4 | Stays on its model: hearing (`qwen3.5-omni-flash`, the only model that takes audio), embeddings, and small sorting or extraction calls (query distilling, classification). | No gain to buy there. |
| U5 | One seam: `QWEN_CREATIVE_MODEL` and a creative-call helper (streams inside, returns the same result shape), switched per tool by one setting, so any tool can go back alone. | The pattern `client.ts` already uses for Apollo and CALIBRATE. |
| U6 | **Web tools** through the Responses API: `web_search` and `read_page` (`web_extractor`) become tools in the chat's list, at most 2 lookups a turn. The model decides when to use them; they are not run on every turn. `run_code` (`code_interpreter`) waits until a chat use needs it. | §1: these work. With a brevity rule (at most two searches, 120 words, sources) a search took 15 s and a page 9 s on 2026-11-30, against 120 s without it. |
| U6b | A visible "Checking the web" line while a lookup runs (a run-capsule entry, browser-checked). | Follow-up: the model does not reliably say it is checking, and the turn shows the waiting state for 15 to 25 s. |
| U7 | Then `watch_tiktok` (the existing scrapers and video reading) and `look_at_image` join the chat's tools. | The rest of what a person using Claude would expect. |
| U8 | The wait is shown: the chat's progress lines stay up for the whole run. | About 1 minute instead of 25 s. |
| U9 | The full edit's tools (sound kit, the creator's clips, stock B-roll) are in `2026-11-30-full-edit-design.md`. | One design per system. |

## 3. Order of building

1. U5 and U1 on hooks and script (measured), then ideas, remix, refine and the chat (2 asks each, read by
   the owner before each goes on).
2. U6, the web tools in the chat.
3. U2, then U3 with their side-by-sides.
4. U7.

## 4. Tests

The existing runner tests keep passing with the seam in place. The creative helper is tested on a recorded
streamed answer (assembled into the same shape) and on a capped-thinking call. The per-tool setting
switches a tool back. Each web tool is called live once in a test that is skipped without a key, and the
chat's tool loop is tested on a recorded tool call. The side-by-side of §1 is run again on the deployed
code, and the owner reads it.
