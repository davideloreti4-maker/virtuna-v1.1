// src/lib/grounding/anchor-source.ts
/**
 * anchor-source.ts — which proven video a carried line was built on (owner 2026-12-07: "Script this
 * one" keeps the hook's video, "Write hooks" keeps the idea's). Read from the thread's own cards,
 * which every route already has: the client sends only the line, never an id it could forge.
 */
interface BlockLike {
  type: string;
  props: unknown;
}
interface MessageLike {
  role: string;
  blocks: readonly BlockLike[];
}

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * The lines a card can be carried as. A hook rides as its line. An idea rides as its title; as
 * `${title} — ${angle}` (the new look's "Write hooks for idea N"); or as its seed hook (the new look's
 * "Script this one" on an idea row carries `seedHook || title`) — both in thread-turn-next.tsx.
 */
function linesOf(block: BlockLike): string[] {
  const p = block.props as Record<string, unknown> | null;
  if (!p || typeof p !== "object") return [];
  if (block.type === "hook-card" && typeof p.hookLine === "string") return [p.hookLine];
  if (block.type === "idea-card" && typeof p.title === "string") {
    const lines = [p.title];
    if (typeof p.angle === "string" && p.angle) lines.push(`${p.title} — ${p.angle}`);
    if (typeof p.seedHook === "string" && p.seedHook.trim()) lines.push(p.seedHook);
    return lines;
  }
  return [];
}

function teardownIdOf(block: BlockLike): string | null {
  const proof = (block.props as { proof?: { teardownId?: unknown } } | null)?.proof;
  return typeof proof?.teardownId === "string" && proof.teardownId ? proof.teardownId : null;
}

export function sourceIdForAnchor(messages: readonly MessageLike[], anchor: string | null | undefined): string | null {
  if (!anchor || !anchor.trim()) return null;
  const want = norm(anchor);
  for (let m = messages.length - 1; m >= 0; m--) {
    const msg = messages[m]!;
    if (msg.role !== "assistant") continue;
    for (const block of msg.blocks) {
      if (linesOf(block).some((line) => norm(line) === want)) {
        const id = teardownIdOf(block);
        if (id) return id;
      }
    }
  }
  return null;
}
