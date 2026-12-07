"use client";

import { memo, useMemo, type ReactNode } from "react";

import { AudienceRing } from "@/components/result/audience-ring";
import { equalRing } from "@/components/result/running-ring";
import { AUDIENCE_RING, type PageGroup } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { ringDots, type WedgeInput, type WedgeLook } from "@/lib/result/ring-layout";
import { wedgeAreas } from "@/lib/result/text-result";

/** The page's ring, drawn at this share of its 286 box (about 180 px); its layout and counts stay the model's. */
export const RING_SCALE = 0.63;

/**
 * The audience's ring (spec 3.2.2, 3.3): the 1,000 viewers in one wedge per group, each as wide
 * as its group's share, largest first, clockwise from the top, every dot ink. The layout is the model's own
 * (`ringDots` with `AUDIENCE_RING`), so each wedge draws exactly the count its row and its sheet say.
 *
 * In the middle "1,000" over "viewers"; with a group looked at (its sheet open) the other nine wedges step
 * back and the middle shows the group's count over its name. A wedge is a tap area for a pointer; the
 * keyboard and the screen reader reach the groups through their rows, so the drawing is hidden from them.
 * One line says the total to a screen reader: the percentages are on the rows, the 1,000 nowhere else.
 *
 * `PaleRing`: ten equal pale wedges with nothing in the middle (no audience yet; an audience with no groups).
 * `SmallPaleRing`: the same at `RING_SCALE`, for the audience page's groups card.
 */

const COUNT = new Intl.NumberFormat("en-US");

/** Every dot of every wedge is a viewer: all lit. */
const FULL = (layout: { wedges: readonly { dots: readonly unknown[] }[] }): WedgeLook[] =>
  layout.wedges.map((w) => ({ on: w.dots.length, coral: false, outline: false }));

/** The centre's type: full size the text result's; on the small ring sizes that still read (scaled with
 *  the drawing, the word came out at about 8 px). */
const CENTRE_TYPE = {
  full: { number: 30, numberY: 1.9, word: 13, name: 12, wordY: 21.7 },
  small: { number: 20, word: 12, name: 11 },
} as const;

/**
 * The widest a group's name runs in the small ring's centre before it wraps. Measured 2026-12-07 at 11 px
 * against the innermost dots (a 79 px opening, narrower below the centre where the name sits): "Fast scrollers"
 * (69 px) touched none; "Silent viewers" and "Niche experts" (72), "Loyal followers" (78) and
 * "From other niches" (94) did.
 */
export const SMALL_NAME_MAX = 70;

/**
 * The middle of the ring, as the text result's (`text-result.tsx`, `RingCentre`): the number 30 at 700 over
 * its word 13 (12 for a group's name, so the longest stays inside the innermost dots). In SVG, centred in its
 * box.
 */
function RingCentre({ group }: { group: PageGroup | null }) {
  const type = CENTRE_TYPE.full;
  return (
    <svg
      aria-hidden
      data-ring-centre=""
      width={120}
      height={60}
      viewBox="-60 -30 120 60"
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible"
    >
      <text y={type.numberY} textAnchor="middle" fontSize={type.number} fontWeight={700} letterSpacing="-0.045em" className="fill-foreground tabular-nums">
        {group ? COUNT.format(group.count) : AUDIENCE_STRINGS.ringTotal}
      </text>
      <text y={type.wordY} textAnchor="middle" fontSize={group ? type.name : type.word} className="fill-foreground-secondary">
        {group ? group.name : AUDIENCE_STRINGS.ringUnit}
      </text>
    </svg>
  );
}

/**
 * The small ring's middle: drawn over the scaled ring, outside its transform, the number 20 over the word 12
 * (a name 11). In HTML, so a name wider than `SMALL_NAME_MAX` wraps onto two balanced lines ("From other" /
 * "niches"); the two or three lines are centred as one block, so a second line lifts the first instead of
 * sinking into the dots, where the opening narrows.
 */
function SmallRingCentre({ group }: { group: PageGroup | null }) {
  const type = CENTRE_TYPE.small;
  return (
    <div aria-hidden data-ring-centre="" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
      <span data-centre-line="" style={{ fontSize: type.number, lineHeight: "20px" }} className="font-bold tracking-[-0.045em] tabular-nums text-foreground">
        {group ? COUNT.format(group.count) : AUDIENCE_STRINGS.ringTotal}
      </span>
      <span data-centre-line="" style={{ fontSize: group ? type.name : type.word, lineHeight: "13px", maxWidth: SMALL_NAME_MAX }} className="text-balance text-foreground-secondary">
        {group ? group.name : AUDIENCE_STRINGS.ringUnit}
      </span>
    </div>
  );
}

export interface RingCardProps {
  wedges: readonly WedgeInput[];
  groups: readonly PageGroup[];
  /** The group whose sheet is open: the other wedges step back. */
  focus: Archetype | null;
  onPick(group: Archetype): void;
  /** Drawn at this share of its size; 1 by default. */
  scale?: number;
}

/** A ring drawn at `scale`: a box of the scaled size, the ring inside it scaled from its top left corner, and
 *  the `centre` over it, outside the transform (so its type keeps its own size), centred in the box. */
function Scaled({ size, scale, centre, children }: { size: number; scale: number; centre?: ReactNode; children: ReactNode }) {
  return (
    <div data-ring-scaled="" className="relative shrink-0" style={{ width: size * scale, height: size * scale }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
      {centre}
    </div>
  );
}

export const RingCard = memo(function RingCard({ wedges, groups, focus, onPick, scale = 1 }: RingCardProps) {
  const layout = useMemo(() => ringDots(wedges, AUDIENCE_RING), [wedges]);
  const looks = useMemo(() => FULL(layout), [layout]);
  const areas = useMemo(() => wedgeAreas(layout, AUDIENCE_RING), [layout]);
  const group = focus ? (groups.find((g) => g.group === focus) ?? null) : null;
  const full = scale === 1;
  const ring = (
    <div className="relative shrink-0" style={{ width: layout.size, height: layout.size }}>
      <p className="sr-only">{`${AUDIENCE_STRINGS.ringTotal} ${AUDIENCE_STRINGS.ringUnit}`}</p>
      <AudienceRing layout={layout} looks={looks} focus={group ? group.group : null} />
      {full && <RingCentre group={group} />}
      {/* The wedges' tap areas: for a pointer. A keyboard and a screen reader have the rows. */}
      <svg aria-hidden viewBox={`0 0 ${layout.size} ${layout.size}`} width={layout.size} height={layout.size} className="absolute inset-0 block">
        {areas.map((area) => (
          <path
            key={area.group}
            data-wedge-area={area.group}
            d={area.d}
            fill="transparent"
            className="cursor-pointer"
            onClick={() => onPick(area.group)}
          />
        ))}
      </svg>
    </div>
  );
  if (full) return ring;
  return (
    <Scaled size={layout.size} scale={scale} centre={<SmallRingCentre group={group} />}>
      {ring}
    </Scaled>
  );
});

/** Ten equal wedges, every dot pale, nothing in the middle. */
export const PaleRing = memo(function PaleRing() {
  const { layout } = equalRing(10, AUDIENCE_RING.r1, AUDIENCE_RING.R, 1000);
  const looks = useMemo(() => layout.wedges.map((): WedgeLook => ({ on: 0, coral: false, outline: false })), [layout]);
  return (
    <div className="relative shrink-0" style={{ width: layout.size, height: layout.size }}>
      <AudienceRing layout={layout} looks={looks} />
    </div>
  );
});

/** The pale ring at `RING_SCALE`: an audience with no groups, in its groups card. */
export function SmallPaleRing() {
  const { layout } = equalRing(10, AUDIENCE_RING.r1, AUDIENCE_RING.R, 1000);
  return (
    <Scaled size={layout.size} scale={RING_SCALE}>
      <PaleRing />
    </Scaled>
  );
}
