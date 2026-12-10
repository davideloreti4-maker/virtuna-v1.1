# Qwen on DashScope International: what the engine can rely on

Measured 2026-12-10 with `scripts/probe-qwen-capabilities.ts` (raw results:
`.scratch/engine-program/probe-capabilities.json`, and `probe-capabilities-image.json` for the image re-run
with `--only=image`; not committed). Re-run the probe before relying on a
row older than a month. One run, one sample per check: a PASS says the option worked once, not that it
always will.

| Check | Result | Detail |
|---|---|---|
| strict json_schema · qwen4-max · thinking off | PASS | keys `reasons,verdict`; no tempted key added |
| strict json_schema · qwen4-max · thinking on (budget 300) | PASS | keys `reasons,verdict`; the tempted fields went INTO a `reasons` string ("Confidence: 0.99; source: ..."): the shape holds, the content is not policed |
| strict json_schema · qwen3.8-flash · thinking off | PASS | keys `reasons,verdict`; no tempted key added |
| strict json_schema · qwen3.8-omni-flash · thinking off | FAIL | keys `confidence,reasons,source,verdict`: `additionalProperties: false` was ignored, the tempted keys came back as extra top-level keys |
| cache · qwen4-max · no option | 2nd call cached_tokens = 2,560 of 2,806 | call 1: 0 of 2,806 cached. Usage fields seen: `prompt_tokens_details.cached_tokens`, `prompt_tokens_details.text_tokens`; no cache-write fields |
| cache · qwen4-max · prompt_cache_options implicit 1h | 2nd call cached_tokens = 0 of 2,806; cache_write fields: `cache_write_tokens` = 2,799, `cache_creation_input_tokens` = 2,799, `cache_creation.ephemeral_1h_input_tokens` = 2,799, `cache_type` = `ephemeral`, on BOTH calls | Both calls wrote 2,799 tokens and neither read any. See "Why the option missed" below |
| qwen3.8-flash thinks when enable_thinking is missing | yes, 127 reasoning chars | 41 reasoning tokens of 47 completion tokens, for "What is 17 * 23?" |
| image input · qwen3.8-flash | PASS | 32×32 solid red PNG as an inline data URL, thinking off: answered "Red" |
| image input · qwen3.8-omni-flash | PASS | same image: answered "Red" |

The image rows are from a re-run of only those two checks (`--only=image`). The first run sent an 8×8 PNG and
both models refused it with a 400: "The image length and width do not meet the model restrictions.
[height:8 or width:8 must be larger than 10]". So an image must be over 10 px per side.

Latency per check (ms, one call each unless noted): strict qwen4-max off 6,681 · on 5,098 · qwen3.8-flash
1,203 · omni-flash 2,354 · cache no-option (2 calls) 5,520 · cache option (2 calls) 3,924 · default thinking
1,596 · image flash 1,590 · image omni 2,939 (image re-run).

### Why the option missed

Alibaba's explicit-cache page for Qwen4 (https://www.alibabacloud.com/help/en/model-studio/explicit-cache-qwen4,
updated 2026-12-03): "`implicit` enables explicit caching and automatically sets a breakpoint at the end of the
last input message". The probe's last message is the changing question, so each call cached a prefix ending
in its own question: call 2's prefix differed from call 1's, missed, and was written again. Setting the
option also switched off the default implicit cache for those calls (arm 1 read 2,560 tokens; arm 2 read 0).
The probe's pattern (same system prompt, different question) is not a chat loop: in a chat loop each turn's
input starts with the previous turn's whole input, which an end-of-input breakpoint does match. That pattern
is not measured yet.

## Cache-hit prices (USD per 1M input tokens)

International (Singapore) region, our endpoint. Read 2026-12-10.

| Model | Cache hit | Explicit cache write | Source |
|---|---|---|---|
| qwen4-max | not published | 5m TTL: "Approximately 125% of the input token price" (≈ $1.875); 1h TTL: "Approximately 200% of the input token price" (≈ $3.00). Exact price not published | Context cache page: "qwen4-max, qwen4-35b-a3b, qwen3.8-max, qwen3.8-max-0902, qwen3.8-flash, qwen3.8-2.4t-a95b: the unit price of cached_token is not 20% of the unit price of input_token ; for the specific prices, see the Bailian console" and "qwen4-max, qwen4-35b-a3b: The Explicit Cache creation and hit prices do not follow the general ratios above. For specific prices, see the Bailian console." Pricing page row: "qwen4-max Context cache enjoys discounts International Non-thinking and thinking modes 0<Token≤1M $1.5 $4.5". Explicit-cache-qwen4 Billing table: write rows as quoted; "Cache read: See Model pricing" (no figure there) |
| qwen3.8-flash | $0.016 | $0.20 (explicit cache read $0.016) | qwen3.8-flash model page, Singapore, Scope: International: "Input 0.15 Per 1M tokens Output 0.47 Per 1M tokens Input(Implicit Cache) 0.016 Per 1M tokens Explicit Cache Creation 0.2 Per 1M tokens Explicit Cache Read 0.016 Per 1M tokens" |
| qwen3.8-omni-flash | $0.016 (same as cost.ts's 2026-11-25 read) | not offered (absent from the Context cache page's explicit-cache model list) | Pricing page, Qwen Omni, Singapore, under "Cache hit input unit price (per million tokens)": "qwen3.8-omni-flash International $0.15 $0.016 $0.47 1 million tokens". Context cache page: "qwen3.8-omni-flash: cache-hit input tokens are billed at a fixed unit price; for the unit price in each region, see Model Price" |

Pages read:
- Pricing: https://www.alibabacloud.com/help/en/model-studio/model-pricing (page updated 2026-12-10)
- Context cache: https://www.alibabacloud.com/help/en/model-studio/context-cache (updated 2026-12-07)
- qwen4-max: https://www.alibabacloud.com/help/en/model-studio/qwen4-max (updated 2026-12-07)
- qwen3.8-flash: https://www.alibabacloud.com/help/en/model-studio/qwen3-8-flash (updated 2026-12-08)
- Explicit cache (Qwen4): https://www.alibabacloud.com/help/en/model-studio/explicit-cache-qwen4 (updated 2026-12-03)

The pricing page's general rule ("explicit cache creation is billed at 125% of the standard input unit price,
and cache hits are billed at 10%") does not apply to qwen4-max or qwen3.8-flash: the Context cache page lists
both as exceptions.

## Batch inference

Not available to us for qwen4-max or qwen3.8-flash; not published for qwen3.8-omni-flash.

- Rule (pricing page, Qwen Max and Qwen Flash): "If the model supports Batch calls , the unit prices of its input
  and output tokens are both billed at 50% of the real-time inference price; if the model supports context cache ,
  only input tokens enjoy discounts. The two cannot take effect at the same time."
- qwen4-max, Singapore (International / Global) capability table on its model page: "Batch inference Not
  supported". The "Batch calls at half price" label is on the China (Beijing) row only.
- qwen3.8-flash, Singapore (International / Global) capability table on its model page: "Batches Unsupported".
  The "Batch calls at half price" label is on the China (Beijing) row only.
- qwen3.8-omni-flash: the Qwen Omni section of the pricing page says nothing about batch calls.

## What this decides

- Strict schemas: used on qwen4-max (thinking on and off) and qwen3.8-flash; `json_object` + zod on the rest,
  qwen3.8-omni-flash included. With thinking on, strict holds the keys, not what the model writes inside them.
- Chat-loop caching (Part 4): implicit default only, on this probe. `prompt_cache_options` read nothing and
  billed two 1h cache writes (≈ 200% of input each); the default, with no option and no write, read 91% of the
  prompt from cache (at qwen4-max's hit rate, which is not published). The chat-loop
  pattern (each turn extends the last) is not measured: probe it before Part 4 turns the option on, and price
  cache writes in `usageToUsd` first if it does (today it bills them at the plain input rate).
- Stimulus vision can move to qwen3.8-flash: yes. It read a 32×32 inline PNG correctly with thinking off. That
  is one image and one colour; real stimulus frames are not tested here. Keep frames over 10 px per side.
