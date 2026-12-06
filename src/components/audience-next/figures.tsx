import type { Figure } from "@/lib/audience-next/audience-model";
import { cn } from "@/lib/utils";

/**
 * The account's figures (spec 3.2.4): Followers, Likes, Posts, Usual views, those known, as a `<dl>` of
 * tiles in one row, the label above the value. Fewer figures, fewer tiles.
 *
 * "Usual views" in Inter 12 is about 63 to 66 wide. Four tiles in a body of 360 are (360 - 3 × 8) / 4 = 84
 * each, 68 for the label inside 8 of padding either side: it fits. Narrower (a phone of 375 has a body of
 * 343, a 320 one 288) the four go two by two rather than cut a label or scroll sideways; a 393 phone (body
 * 361) keeps one row.
 *
 * A tile is the system's tile (radius 12, under the card's 16 around it), its label and value 16 in, as the
 * cards' words are. The exceptions are the tight rows: four tiles in a body from 360 to 480, and three in a
 * body under 330, keep 8, so "Usual views" is not cut. From 480 a tile of four is at least
 * (480 - 3 × 8) / 4 = 114 wide, 82 inside; two by two, or three or fewer in a row, every tile is wider still.
 * (The creator's page holds the tiles in a 372 column on a desk: four in that tight row.)
 *
 * `compact` (the audience page, spec 2026-12-06-audience-insight-first, 4): one wrapping row of value and
 * label pairs, no tiles, under the videos' heading. Each pair is `dt` then `dd` in the DOM, as HTML requires;
 * the label's `order-2` draws the value first.
 */
const INSET: Record<number, string> = {
  // Three in a row: under a body of 330 (a 320 phone's 288) a tile is under 105, so 8.
  3: "px-4 @max-[330px]:px-2",
  4: "px-4 @min-[360px]:@max-[480px]:px-2",
};
const COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-2 @min-[360px]:grid-cols-4",
};

export function Figures({ figures, compact = false }: { figures: readonly Figure[]; compact?: boolean }) {
  if (compact) {
    return (
      <dl data-figures="" className="flex flex-wrap gap-x-5 gap-y-1">
        {figures.map((figure) => (
          <div key={figure.key} className="flex items-baseline gap-1.5">
            {/* HTML's order in a group (dt, then dd); the value is drawn first. */}
            <dt className="order-2 text-meta text-foreground-secondary">{figure.label}</dt>
            <dd className="text-ui font-bold tabular-nums text-foreground">{figure.value}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl className={cn("grid gap-2", COLUMNS[figures.length] ?? "grid-cols-4")}>
      {figures.map((figure) => (
        <div key={figure.key} className={cn("min-w-0 rounded-2xl bg-surface pb-[11px] pt-2.5 shadow-[var(--shadow-rest)]", INSET[figures.length] ?? "px-4")}>
          <dt className="truncate text-[12px] leading-4 text-foreground-secondary">{figure.label}</dt>
          <dd className="mt-0.5 text-[19px] font-bold leading-6 tracking-[-0.03em] text-foreground tabular-nums">{figure.value}</dd>
        </div>
      ))}
    </dl>
  );
}
