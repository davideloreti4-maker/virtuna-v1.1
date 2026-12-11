import { preload } from "react-dom";

import { mockAllowed, shown } from "../proof-gate";
import { LOOP_PAIRS, type LoopPair } from "./loop-data";
import { LoopStage } from "./loop-stage";
import { pairView } from "./loop-view";

/**
 * The hero's loop (owner 2026-12-11, replacing the 604 → 2M cards): up to three pairs, each a creator's post before and
 * after, the before tested on Attila in small panels beside it (loop-stage.tsx). On a phone it stands between the
 * headline and the button, in the first screen, so the first pair's stills (a real pair's) are hinted in the head at
 * high priority and its clips start as soon as the page runs.
 *
 * Example pairs (loop-data.ts `mock`) go through the page's house rule (proof-gate.ts, decided here on the server):
 * drawn only where mocks are allowed, and then under the visible Example tag. With no pair to show it draws nothing.
 * `pairs` and `allowMock` are for tests.
 */
export function HeroLoop({ pairs = LOOP_PAIRS, allowMock = mockAllowed() }: { pairs?: readonly LoopPair[]; allowMock?: boolean } = {}) {
  const list = shown(pairs, allowMock).slice(0, 3);
  if (list.length === 0) return null;
  const first = list[0]!;
  for (const post of [first.before, first.after]) if (post.still) preload(post.still, { as: "image", fetchPriority: "high" });
  return <LoopStage pairs={list.map(pairView)} />;
}
