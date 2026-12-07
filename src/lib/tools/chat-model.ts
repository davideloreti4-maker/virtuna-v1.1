/**
 * chat-model.ts — the chat's model, seed and streaming completion, as ESM exports the chat route passes
 * to the agent loop. The loop's own fallback resolves the same three through a lazy `require`, which
 * vitest cannot resolve; passing them in lets the route-level tests fake the Qwen client at the I/O
 * boundary (turn durability plan, Task 6). Same rule as the loop's fallback (`chat-agent-loop.ts`):
 * a turn that can only refuse keeps its own cheap model; otherwise the big model when `chat` is on.
 */
import { getQwenClient, QWEN_REASONING_MODEL, QWEN_SEED, QWEN_UNBOUND_CHAT_MODEL } from "@/lib/engine/qwen/client";
import { QWEN_CREATIVE_MODEL, creativeOn } from "@/lib/engine/qwen/creative";
import type { StreamChunk, StreamingChatComplete } from "@/lib/tools/chat-agent-loop";

/** `unbound`: the turn binds no generator (a sealed visitor), so it can only refuse. */
export function chatModel(unbound: boolean): string {
  return unbound ? QWEN_UNBOUND_CHAT_MODEL : creativeOn("chat") ? QWEN_CREATIVE_MODEL : QWEN_REASONING_MODEL;
}

export const CHAT_SEED = QWEN_SEED;

/** The loop's default stream, unchanged: the same request, with the turn's signal when it has one. */
export const qwenStreamComplete: StreamingChatComplete = async (params, opts) =>
  (await getQwenClient().chat.completions.create(
    { ...params, stream: true } as never,
    opts?.signal ? { signal: opts.signal } : undefined,
  )) as unknown as AsyncIterable<StreamChunk>;
