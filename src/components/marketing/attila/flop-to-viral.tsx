import { VsBoard } from "./flop-to-viral-board";
import { FLOP_TO_VIRAL, type VsEntry } from "./flop-to-viral-data";
import v from "./flop-to-viral.module.css";
import { MockTag } from "./proof-parts";
import { shown } from "./proof-gate";
import { StripClips } from "./strip-clips";

/**
 * Under the hero's button (owner 2026-12-09, the approved sketch, .scratch/hero-vs/): one creator's same hook posted
 * twice, 604 views beside 2M, each with Attila's read of it (flop-to-viral-data.ts). The posts, their views and clips
 * are real; every Attila figure on it is a stand-in, so the entry is a mock and passes proof-gate.ts here, on the server:
 * drawn only where mocks are allowed, always with its visible "Example" tag, and with `LANDING_MOCK_PROOF=off` in
 * production not drawn at all. The board (flop-to-viral-board.tsx, in the browser) is handed the entry already through
 * the gate. Its clips play as every landing clip does (strip-clips.tsx). `entry` and `allowMock` are for tests.
 */
export function FlopToViral({ entry = FLOP_TO_VIRAL, allowMock }: { entry?: VsEntry; allowMock?: boolean } = {}) {
  const e = shown([entry], allowMock)[0];
  if (!e) return null;
  return (
    <div className={v.vs} data-vs="" data-mock={e.mock ? "" : undefined}>
      {e.mock && (
        <div className={v.tag}>
          <MockTag />
        </div>
      )}
      <VsBoard entry={e} />
      <StripClips root="[data-vs]" />
    </div>
  );
}
