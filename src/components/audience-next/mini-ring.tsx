/**
 * An audience's ring, small (spec 2026-12-05-audience-overview, 3.3): one ink arc per group, as wide as its
 * share, largest first, clockwise from the top, a hairline gap between arcs. The big ring's order, without its
 * 1,000 dots. Decorative: the card's words say what matters.
 */
export function MiniRing({ arcs, size = 44 }: { arcs: readonly { percent: number }[]; size?: number }) {
  const c = size / 2;
  const r = c - 4;
  const around = 2 * Math.PI * r;
  const gap = arcs.length > 1 ? 1.5 : 0;
  const total = arcs.reduce((sum, a) => sum + a.percent, 0) || 1; // percents may add up to 99 or 101
  const lengths = arcs.map((a) => (a.percent / total) * around);
  return (
    <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 text-foreground">
      {arcs.map((_, i) => (
        <circle
          key={i}
          cx={c}
          cy={c}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={6}
          strokeDasharray={`${Math.max(lengths[i]! - gap, 0.5)} ${around}`}
          strokeDashoffset={-lengths.slice(0, i).reduce((sum, l) => sum + l, 0)}
          transform={`rotate(-90 ${c} ${c})`}
        />
      ))}
    </svg>
  );
}
