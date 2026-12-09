import { preload } from "react-dom";

import { VsBoard } from "./flop-to-viral-board";
import { FLOP_TO_VIRAL, inOrder, type VsEntry } from "./flop-to-viral-data";
import v from "./flop-to-viral.module.css";
import { StripClips } from "./strip-clips";

/**
 * Under the hero's button (owner 2026-12-09, the approved sketch, .scratch/hero-vs/): one creator's same hook posted
 * twice, 604 views beside 2M, each with Attila's read of it (flop-to-viral-data.ts). The posts, their views and clips
 * are real, shown with the creator's OK; the Attila figures are illustrative. The owner took its "Example" tag off on
 * 9 Dec 2026, so it is drawn everywhere with no tag (the data file says what is real and what is not). The board
 * (flop-to-viral-board.tsx, in the browser) draws and moves it; its clips play as every landing clip does
 * (strip-clips.tsx). Its header says "Before" / "After" only when the low-view post really went up first, read from
 * the posts' TikTok ids here on the server (inOrder). `entry` is for tests.
 *
 * On a phone the pair stands in the first screen, so it loads first: both stills (7–12 kB) are hinted in the head at
 * high priority, and the clips start as soon as the page runs, not at its `load` (`eager`).
 */
export function FlopToViral({ entry = FLOP_TO_VIRAL }: { entry?: VsEntry } = {}) {
  for (const run of [entry.flop, entry.hit]) preload(run.still, { as: "image", fetchPriority: "high" });
  return (
    <div className={v.vs} data-vs="">
      <VsBoard entry={entry} ordered={inOrder(entry)} />
      <StripClips root="[data-vs]" eager />
    </div>
  );
}
