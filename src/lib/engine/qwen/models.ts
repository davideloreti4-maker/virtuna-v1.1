/**
 * models.ts — the model for Attila's small calls that score nothing a creator sees.
 *
 * Owner ruling 2026-12-06: the engine runs on three models only — `qwen4-max`, `qwen3.8-flash`,
 * `qwen3.8-omni-flash` (`docs/HANDOFF-2026-12-06-engine-review.md` §1). This seam moves the calls
 * that only shape words or structure: the search-query distill, content pillars, the closing line
 * under a skill run, the video edit agent, and the remix decode.
 *
 * It does NOT move a scoring call. `QWEN_REASONING_MODEL` (client.ts) still backs the ten viewers,
 * the video leg, the text read and the text panel; each of those moves on its own, with a version
 * bump and the owner's OK, because it shifts numbers creators see.
 *
 * Every caller sends `enable_thinking: false` itself: qwen3.8-flash thinks when the field is missing
 * (measured 2026-12-06: a small JSON call 2–3× slower, `max_tokens` ignored).
 *
 * Kept apart from client.ts on purpose: ~30 tests mock that module with a fixed list of exports.
 * Rollback: `QWEN_UTILITY_MODEL=qwen3.7-flash`.
 */
export const QWEN_UTILITY_MODEL = process.env.QWEN_UTILITY_MODEL ?? "qwen3.8-flash";
