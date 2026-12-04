/**
 * What the app's 3D brain (`CortexCanvas`) is handed for the panel's four signals. The canvas takes the predicted BOLD
 * per network and paints its contrast against rest (`contrastBold`, cortex-sim.ts). Here the panel's signals already
 * are that contrast (0 = rest), so each network's BOLD is the one whose contrast is its signal: `contrastBold` read
 * backwards, from the model's own resting levels and scales. Eyes paint the visual system, focus the dorsal attention
 * and control systems, feeling the limbic and salience systems, wandering the default mode (the prototype's mapping);
 * somatomotor stays at rest.
 *
 * Only the brain's own chunk imports this (brain-canvas.tsx), so the model stays off the page's first load.
 */
import { NETWORK_IDS, type NetworkId, RESPONSE_P95, RESTING_BOLD, SUPPRESSION_P95 } from "@/lib/brain/cortex-sim";

import { levelsAt } from "./brain-engine";

/** Which of the four signals (eyes, focus, feeling, wandering) each network shows; null = at rest. */
const SHOWS: Record<NetworkId, number | null> = {
  visual: 0,
  dorsal_attention: 1,
  control: 1,
  limbic: 2,
  salience: 2,
  default: 3,
  somatomotor: null,
};

/** The BOLD whose contrast against rest is `c` (-1..1): `contrastBold` for one network, backwards. */
function boldFor(id: NetworkId, c: number) {
  const rest = RESTING_BOLD[id];
  return c >= 0 ? rest + c * RESPONSE_P95[id] * (1 - rest) : rest + c * Math.max(SUPPRESSION_P95[id], RESPONSE_P95[id]) * rest;
}

/** The predicted BOLD per network at second T of the clip. */
export function boldAt(T: number): Record<NetworkId, number> {
  const levels = levelsAt(T);
  const out = {} as Record<NetworkId, number>;
  for (const id of NETWORK_IDS) {
    const k = SHOWS[id];
    const c = k === null ? 0 : Math.max(-1, Math.min(1, levels[k]!));
    out[id] = boldFor(id, c);
  }
  return out;
}
