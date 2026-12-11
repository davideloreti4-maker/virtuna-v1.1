// src/lib/tools/router/cards-on-screen.ts
/**
 * The pack the creator is looking at, as the router sees it: the newest assistant message holding generator
 * cards (a run row), its cards as c1..cN with their identifying line (cardLineOf, the line the chat replay
 * quotes). The router answers an anchor as one of these ids; decide.ts copies the line, so a run never builds
 * on a paraphrase.
 */
import { cardLineOf } from "@/lib/tools/on-screen";
import type { CardOnScreen } from "./decide";

const KIND: Record<string, CardOnScreen["kind"]> = { "idea-card": "idea", "hook-card": "hook", "script-card": "script" };
export const MAX_CARDS_ON_SCREEN = 10;

export function cardsOnScreen(
  messages: ReadonlyArray<{ role: string; blocks: ReadonlyArray<{ type: string; props: unknown }> }>,
): CardOnScreen[] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]!;
    if (msg.role !== "assistant") continue;
    const found: CardOnScreen[] = [];
    for (const block of msg.blocks) {
      const kind = KIND[block.type];
      if (!kind) continue;
      const line = cardLineOf(block.type, block.props);
      if (!line) continue;
      if (found.length >= MAX_CARDS_ON_SCREEN) break;
      found.push({ id: `c${found.length + 1}`, line, kind });
    }
    if (found.length > 0) return found;
  }
  return [];
}
