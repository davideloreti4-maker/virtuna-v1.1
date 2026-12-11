/**
 * The geometry of a still-watching line as drawn (the app's monotone MiniCurve, `M x y C … C …`): its cubic pieces, its
 * y at any x, the point for a share of the clip. Shared by the hero's loop (hero-loop/loop-stage.tsx: the dot at the
 * line's head) and the pair it replaced (flop-to-viral-board.tsx). Pure, no React: small in the browser's bundle.
 */

/** One cubic piece of a drawn line: x0 y0, its two controls, x3 y3. */
export type Seg = readonly [number, number, number, number, number, number, number, number];

/** The cubic pieces of a line written as `M x y C … C …` (monotonePath's output), as drawn: from its own numbers. */
export function segmentsOf(d: string): Seg[] {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const out: Seg[] = [];
  let x0 = n[0] ?? 0;
  let y0 = n[1] ?? 0;
  for (let i = 2; i + 5 < n.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6) as [number, number, number, number, number, number];
    out.push([x0, y0, x1, y1, x2, y2, x3, y3]);
    x0 = x3;
    y0 = y3;
  }
  return out;
}

const cubic = (a: number, b: number, c: number, d: number, t: number) => {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
};

/**
 * The drawn line's y at `x`: the piece that holds x, then its t by halving (x only grows along a piece of a monotone
 * line), then that t's y. On the curve itself, not a straight line between its points.
 */
export function yOnLine(segs: readonly Seg[], x: number): number {
  if (segs.length === 0) return 0;
  const s = segs.find((p) => x <= p[6]) ?? segs[segs.length - 1]!;
  const [x0, y0, x1, y1, x2, y2, x3, y3] = s;
  const at = Math.max(x0, Math.min(x3, x));
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 32; k++) {
    const t = (lo + hi) / 2;
    if (cubic(x0, x1, x2, x3, t) < at) lo = t;
    else hi = t;
  }
  return cubic(y0, y1, y2, y3, (lo + hi) / 2);
}

/** The point for a clip `share` of the way through (currentTime ÷ duration): x along the line's width, y on the line. */
export function pointAt(share: number, width: number, segs: readonly Seg[]): { x: number; y: number } {
  const x = Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0)) * width;
  return { x, y: yOnLine(segs, x) };
}
