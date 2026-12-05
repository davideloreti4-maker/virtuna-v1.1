import { describe, expect, it } from "vitest";

import { COVER_LOOK, SHADE_BACKGROUND, SHADE_HEIGHT } from "../cover-look";

/**
 * The shade under a cover's words (Discover's cards, Home's carousel, a video's page). Measured
 * 2026-12-05 on a 390 phone: a card's two-line spoken line starts 65 of the shade's 151 up (43%);
 * at 360 and in Home's 152-wide carousel cards, about half. White words there must read over a
 * white burned-in caption: 4.5:1, the floor for body text.
 */

/** [alpha, position 0..1 from the foot] for each stop of the shade. */
function stops(): Array<[number, number]> {
  const found = [...SHADE_BACKGROUND.matchAll(/rgba\(0, 0, 0, ([\d.]+)\)(?: (\d+)%)?/g)];
  return found.map((m, i) => [Number(m[1]), m[2] !== undefined ? Number(m[2]) / 100 : i / (found.length - 1)]);
}

/** The shade's alpha at `at` (0 = the foot, 1 = its top), between its stops. */
function alphaAt(at: number): number {
  const all = stops();
  for (let i = 1; i < all.length; i++) {
    const [a0, p0] = all[i - 1]!;
    const [a1, p1] = all[i]!;
    if (at <= p1) return a0 + ((a1 - a0) * (at - p0)) / (p1 - p0);
  }
  return all[all.length - 1]![0];
}

/** WCAG contrast of white over black at `alpha` laid on white (the worst cover under the words). */
function whiteOverWhiteThrough(alpha: number): number {
  const channel = (255 * (1 - alpha)) / 255;
  const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 1.05 / (linear + 0.05);
}

describe("the cover shade", () => {
  it("is a gradient from the foot up, over the lower 58% of the cover", () => {
    expect(SHADE_HEIGHT).toBe("58%");
    expect(SHADE_BACKGROUND).toMatch(/^linear-gradient\(to top, /);
    expect(stops()[0]![0]).toBe(0.82);
    expect(stops()[stops().length - 1]![0]).toBe(0);
  });

  it("holds 62% to its half, so a card's line reads where it starts (43% up at 390, about half at 360)", () => {
    expect(alphaAt(0.5)).toBeCloseTo(0.62, 5);
    for (const at of [0.43, 0.5]) expect(whiteOverWhiteThrough(alphaAt(at))).toBeGreaterThanOrEqual(4.5);
  });

  it("the one straight fade it replaces failed there (3.6:1 at 43%)", () => {
    const straight = 0.82 * (1 - 0.43);
    expect(whiteOverWhiteThrough(straight)).toBeLessThan(4.5);
  });

  it("keeps its colours in COVER_LOOK", () => {
    expect(SHADE_BACKGROUND).toContain(COVER_LOOK.shadeFrom);
    expect(SHADE_BACKGROUND).toContain(COVER_LOOK.shadeHalf);
    expect(SHADE_BACKGROUND).toContain(COVER_LOOK.shadeTo);
  });
});
