/**
 * line-proof.ts — the proven video a simulated text was built on (spec 2026-12-07 §2.3: the result page
 * says "Built on @handle"), read from the thread's own cards: the latest assistant card whose simulated
 * text is this one. The texts are the ones the thread fires (`simTextsOf` in thread-turn-next.tsx): a
 * hook's line, an idea's title, a script's opener (`openingBeatSeed`, else its first beat), a remix's
 * adapted hook. The proof is parsed, so a malformed one is none.
 *
 * Pure: no React, no I/O.
 */

import { HookProofSchema, type HookProof } from "@/lib/tools/proof-schema";

export interface BlockLike {
  type: string;
  props: unknown;
}
interface MessageLike {
  role: string;
  blocks: readonly BlockLike[];
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ");

/**
 * A stored `messages.body` as its blocks: the bare array, or the object form's `blocks` (`{ kcGenVersion,
 * blocks }`, and any later fields beside them). Anything that is not a block-shaped object is dropped; no
 * block is re-validated (only its proof is read, and that is parsed).
 */
export function blocksOfBody(body: unknown): BlockLike[] {
  const raw = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { blocks?: unknown }).blocks)
      ? (body as { blocks: unknown[] }).blocks
      : [];
  return raw.filter((b): b is BlockLike => !!b && typeof b === "object" && typeof (b as { type?: unknown }).type === "string");
}

function simTextOf(block: BlockLike): string | null {
  const p = block.props as Record<string, unknown> | null;
  if (!p || typeof p !== "object") return null;
  if (block.type === "hook-card" && typeof p.hookLine === "string") return p.hookLine;
  if (block.type === "idea-card" && typeof p.title === "string") return p.title;
  if (block.type === "remix-card" && typeof p.adaptedHook === "string") return p.adaptedHook;
  if (block.type === "script-card") {
    if (typeof p.openingBeatSeed === "string" && p.openingBeatSeed.trim()) return p.openingBeatSeed;
    const first = Array.isArray(p.beats) ? (p.beats[0] as { content?: unknown } | undefined) : undefined;
    return typeof first?.content === "string" ? first.content : null;
  }
  return null;
}

export function proofOfLine(messages: readonly MessageLike[], text: string): HookProof | null {
  const want = norm(text);
  if (!want) return null;
  for (let m = messages.length - 1; m >= 0; m--) {
    const msg = messages[m]!;
    if (msg.role !== "assistant") continue;
    for (let b = msg.blocks.length - 1; b >= 0; b--) {
      const block = msg.blocks[b]!;
      const line = simTextOf(block);
      if (line === null || norm(line) !== want) continue;
      const parsed = HookProofSchema.safeParse((block.props as { proof?: unknown }).proof);
      if (parsed.success) return parsed.data;
    }
  }
  return null;
}
