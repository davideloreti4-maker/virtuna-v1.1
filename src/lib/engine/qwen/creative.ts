/**
 * creative.ts — the one seam that moves Attila's writing calls to the big model (spec
 * `docs/superpowers/specs/2026-11-30-qwen-unlock-design.md`, U1 + U5).
 *
 * A writing call's params go through `creative(tool, params)`. For a tool that is on, the model becomes
 * `roleModel("write")` (roles.ts) with thinking on and capped at `CREATIVE_THINKING_BUDGET` tokens, the answer
 * ceiling becomes `CREATIVE_MAX_TOKENS`, and `temperature` and `seed` are dropped: they are the scoring
 * calls' determinism levers (`client.ts`), and the writing calls were measured without them. For a tool
 * that is off, the params come back untouched, so each tool can go back alone to its fallback role
 * (roles.ts: `write.fallback`, `remix.revise`, `grounding.adapt`, on `qwen3.8-flash`).
 *
 * `QWEN_CREATIVE_TOOLS` lists the tools that are on, comma-separated: unset = every tool, empty = none.
 * Read on every call.
 *
 * Measured 2026-11-30 on the real hooks and script pipelines (3 asks each): thinking capped at 1,500 kept
 * the quality of unlimited thinking at 54 to 79 s a run (unlimited: 80 to 135 s; thinking off broke every
 * script; today's flash: 22 to 28 s, generic). DashScope answers capped thinking without streaming, with
 * `json_object`.
 *
 * Kept apart from `client.ts` on purpose: dozens of tests mock that module whole.
 */
import type OpenAI from "openai";
import { roleModel } from "./roles";

/**
 * `chat` moves the chat's own replies and tool choices (chat-agent-loop.ts, which keeps its own thinking rule);
 * `web` binds the chat's web tools (web-tool.ts). Neither goes through `creative()`.
 */
export const CREATIVE_TOOLS = ["hooks", "script", "ideas", "remix", "chat", "web"] as const;
export type CreativeTool = (typeof CREATIVE_TOOLS)[number];

export const CREATIVE_THINKING_BUDGET = 1500;
export const CREATIVE_MAX_TOKENS = 32_000;

/** OpenAI's params plus DashScope's own thinking fields. */
export type QwenParams = OpenAI.Chat.ChatCompletionCreateParamsNonStreaming & {
  enable_thinking?: boolean;
  thinking_budget?: number;
};

export function creativeOn(tool: CreativeTool): boolean {
  const on = process.env.QWEN_CREATIVE_TOOLS;
  if (on === undefined) return true;
  return on.split(",").map((t) => t.trim()).includes(tool);
}

export function creative(tool: CreativeTool, params: QwenParams): QwenParams {
  if (!creativeOn(tool)) return params;
  const { temperature: _temperature, seed: _seed, ...rest } = params;
  return {
    ...rest,
    model: roleModel("write"),
    enable_thinking: true,
    thinking_budget: CREATIVE_THINKING_BUDGET,
    max_tokens: CREATIVE_MAX_TOKENS,
  };
}
