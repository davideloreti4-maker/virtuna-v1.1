/**
 * run-caps.ts — the most cards ONE run of a counted generator makes.
 *
 * Read by the runners (their clamp) and by the skill registry (`SkillTool.maxCount`, the reason the
 * chat loop gives when a creator asks for more than one run makes). A module of its own so that a
 * test mocking a runner does not have to re-export the caps.
 */

/**
 * Generate-and-rate (S3′): generate exactly IDEA_COUNT ideas, batch-rate ALL, RANK them,
 * and KEEP them all — no Weak cut, no over-gen buffer, no top-N trim. Generation count ==
 * display count (the user always gets a full shelf). The slice at the run's count is a safety
 * bound only (model occasionally over-emits).
 *
 * Also the most ONE run makes: a creator's smaller count ("3 ideas") is honored, a bigger one is
 * clamped to this, and the chat loop tells the model the shortfall instead of letting it pay for a
 * second run (chat-agent-loop.ts, `ranSubjects`).
 */
export const IDEA_COUNT = 4;

/**
 * Generate-and-rate (S3′): generate exactly HOOK_COUNT hooks, batch-rate ALL by the audience,
 * RANK them, and KEEP them all — no Weak cut, no over-gen buffer, no top-N trim. Generation
 * count == display count, so the user always gets a full shelf (never the old "waited 1min,
 * got 0–2"). The slice at HOOK_COUNT is a safety bound only (model occasionally over-emits).
 */
export const HOOK_COUNT = 5;
