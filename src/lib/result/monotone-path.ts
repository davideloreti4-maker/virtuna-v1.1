/**
 * A smooth SVG path through points that never overshoots them (monotone cubic, the drawing's `mono`;
 * Fritsch–Carlson). A line that only goes down stays one that only goes down between its points.
 * `digits` is how many decimals the path's numbers keep.
 */
export function monotonePath(xs: readonly number[], ys: readonly number[], digits = 2): string {
  const f = (n: number) => n.toFixed(digits);
  const n = xs.length;
  let p = `M${f(xs[0]!)} ${f(ys[0]!)}`;
  if (n < 2) return p;
  const d: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = xs[i + 1]! - xs[i]!;
    d[i] = dx === 0 ? 0 : (ys[i + 1]! - ys[i]!) / dx;
  }
  m[0] = d[0]!;
  m[n - 1] = d[n - 2]!;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i]! / d[i]!;
    const b = m[i + 1]! / d[i]!;
    const h = Math.hypot(a, b);
    if (h > 3) {
      m[i] = (3 * a * d[i]!) / h;
      m[i + 1] = (3 * b * d[i]!) / h;
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1]! - xs[i]!) / 3;
    p += `C${f(xs[i]! + h)} ${f(ys[i]! + m[i]! * h)} ${f(xs[i + 1]! - h)} ${f(ys[i + 1]! - m[i + 1]! * h)} ${f(xs[i + 1]!)} ${f(ys[i + 1]!)}`;
  }
  return p;
}
