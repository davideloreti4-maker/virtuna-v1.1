import { cn } from "@/lib/utils";

/**
 * The chat's mark (owner ruling 2026-12-04, spec `2026-12-04-home-newchat-chat-mark-design.md` §5):
 * seven dots, one in the centre and six around it — a small crowd seen from above, the audience the
 * product reads a video against. It replaces the "Attila" label and its brand mark above each answer.
 *
 * - `working`: the dots light in a staggered, non-circular order (a crowd reacting, not a spinner).
 *   The animation is class-based (`.audience-mark` in globals.css) so its reduced-motion guard is CSS
 *   and cannot be forgotten by a caller.
 * - `rest`: still and muted, under the latest finished answer.
 *
 * In ink, never coral: the accent dosage rule keeps the thread monochrome. Hidden from screen
 * readers: the status words beside it (or the turn's heading) carry the meaning.
 */

/** The dots: centre first, then the ring clockwise from the top. 16 × 16 box. */
const DOTS: ReadonlyArray<{ cx: number; cy: number; r: number }> = [
  { cx: 8, cy: 8, r: 1.75 },
  { cx: 8, cy: 2.75, r: 1.55 },
  { cx: 12.55, cy: 5.38, r: 1.55 },
  { cx: 12.55, cy: 10.62, r: 1.55 },
  { cx: 8, cy: 13.25, r: 1.55 },
  { cx: 3.45, cy: 10.62, r: 1.55 },
  { cx: 3.45, cy: 5.38, r: 1.55 },
];

/** When each dot lights within the cycle (ms), in the order above: scattered, so no direction reads. */
const DELAYS_MS = [0, 560, 1120, 280, 840, 1400, 1680] as const;

export type AudienceMarkState = "working" | "rest";

export function AudienceMark({
  state,
  size = 14,
  className,
}: {
  state: AudienceMarkState;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-part="audience-mark"
      data-state={state}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className={cn(
        "audience-mark shrink-0",
        state === "working" ? "text-foreground" : "text-foreground-muted",
        className,
      )}
    >
      {DOTS.map((dot, i) => (
        <circle
          key={i}
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
          fill="currentColor"
          style={state === "working" ? { animationDelay: `${DELAYS_MS[i]}ms` } : undefined}
        />
      ))}
    </svg>
  );
}
