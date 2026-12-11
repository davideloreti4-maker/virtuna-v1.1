/**
 * The loop's pairs as the browser draws them: everything the stage needs, worked out once on the server
 * (hero-loop.tsx), so the browser gets numbers and path strings, not the app's layout code. Pure: data in, data out.
 *
 * The panels are the app's own result pieces, cut down: the audience ring (the hero film's `ringRows`, ring-layout.ts's
 * 1,000 dots in one wedge per group, the app's group order), the still-watching line (the app's monotone MiniCurve), the
 * Left / Stayed rows (audience-panel.tsx) and the moment's sentence (the app's "A third leave by 0:03.").
 */
import { monotonePath } from "@/lib/result/monotone-path";

import { postedAt } from "../flop-to-viral-data";
import { RING_ORDER } from "../hero/film-data";
import { ringRows } from "../hero/film-markup";
import { shareWord } from "../hero/film-script";
import { count } from "../scale";
import type { LoopBeforeTest, LoopGroup, LoopPair, LoopTest } from "./loop-data";
import { LINE_BOX, lineScale, pctAt, stayedOf, tcode, VIEWERS } from "./loop-script";

/** The ring's radii, drawn at this size and scaled to the panel by the stylesheet. */
const RING = { r1: 34, R: 62 } as const;

/** A group's look on the ring and in the rows: watching, left, or left in the named moment (the app's coral). */
export type Look = "w" | "l" | "c";

export type RingWedgeView = {
  /** one arc per row of the wedge, stroked as dots (see `ringOf`) */
  readonly arcs: readonly { readonly d: string; readonly n: number }[];
  readonly look: Look;
  /** where in the test the group has left (its leave time over the clip), 0–1; null: it stays */
  readonly at: number | null;
};

export type LoopTestView = {
  readonly seconds: number;
  readonly points: readonly (readonly [number, number])[];
  /** the line in `LINE_BOX`, and the area under it */
  readonly line: string;
  readonly area: string;
  readonly stayed: number;
  readonly stayedText: string;
};

export type LoopBeforeView = LoopTestView & {
  readonly ring: { readonly size: number; readonly dot: number; readonly wedges: readonly RingWedgeView[] };
  /** the rows: who left first (at most two, earliest first), then who stayed (at most two, largest first) */
  readonly left: readonly { readonly name: string; readonly look: Look }[];
  readonly kept: readonly { readonly name: string }[];
  /** "A third leave by 0:03." */
  readonly sentence: string;
};

export type LoopPostView = { readonly views: string; readonly clip?: string; readonly still?: string };

export type LoopPairView = {
  readonly key: string;
  readonly before: LoopPostView & { readonly test: LoopBeforeView };
  readonly after: LoopPostView & { readonly test: LoopTestView };
  /** the before post really went up first: "Before" / "After" (an example pair says it too, tagged) */
  readonly ordered: boolean;
  readonly mock: boolean;
};

const f2 = (n: number) => String(Math.round(n * 100) / 100);

/** The before post really went up before the after one (read from the two TikTok ids): only then "Before" / "After". */
export function inOrder(beforeUrl: string, afterUrl: string): boolean {
  const a = postedAt(beforeUrl);
  const b = postedAt(afterUrl);
  return a !== null && b !== null && a < b;
}

function testView(test: LoopTest): LoopTestView {
  const { w, h } = LINE_BOX;
  const { x, y } = lineScale(test.seconds, w, h);
  const line = monotonePath(
    test.points.map(([t]) => x(t)),
    test.points.map(([, p]) => y(p)),
  );
  const stayed = stayedOf(test.points);
  return { seconds: test.seconds, points: test.points, line, area: `${line}L${w} ${h - 1}L0 ${h - 1}Z`, stayed, stayedText: count(stayed) };
}

/** A group's look: left in the named moment (coral, as the app draws it), left at another time, or watching. */
export const lookOf = (g: LoopGroup, momentAt: number): Look => (g.goneBy == null ? "w" : g.goneBy === momentAt ? "c" : "l");

/**
 * The ring: 1,000 dots, one wedge per group as wide as its share, in the app's group order from 12 o'clock. Each row
 * of a wedge is one arc stroked with dashes of no length a step apart under round caps (the hero film's ring, written
 * the same way): a dot per step, about a hundred short paths instead of a thousand circles.
 */
export function ringOf(test: LoopBeforeTest): LoopBeforeView["ring"] {
  const rank = (n: string) => {
    const i = RING_ORDER.indexOf(n);
    return i < 0 ? RING_ORDER.length : i;
  };
  const groups = [...test.groups].sort((a, b) => rank(a.name) - rank(b.name));
  const L = ringRows(
    groups.map((g) => g.share),
    RING.r1,
    RING.R,
    VIEWERS,
  );
  const c = L.size / 2;
  const at = (r: number, a: number) => `${f2(c + r * Math.cos(a))} ${f2(c + r * Math.sin(a))}`;
  return {
    size: L.size,
    dot: Math.round(2 * L.dotR * 100) / 100,
    wedges: L.wedges.map((w, i) => {
      const g = groups[i]!;
      return {
        arcs: w.rows
          .filter((row) => row.n > 0)
          .map(({ r, n }) => ({ d: `M${at(r, w.from + (w.to - w.from) / (2 * n))}A${f2(r)} ${f2(r)} 0 0 1 ${at(r, w.to)}`, n })),
        look: lookOf(g, test.momentAt),
        at: g.goneBy == null ? null : Math.min(1, g.goneBy / test.seconds),
      };
    }),
  };
}

/** The app's sentence for the moment most of them went: "A third leave by 0:03." */
export const sentenceOf = (test: LoopBeforeTest) => `${shareWord(1 - pctAt(test.points, test.momentAt) / 100)} leave by ${tcode(test.momentAt)}.`;

export function pairView(pair: LoopPair, i: number): LoopPairView {
  const b = pair.before.test;
  const left = b.groups
    .filter((g) => g.goneBy != null)
    .sort((x, y) => x.goneBy! - y.goneBy! || y.share - x.share)
    .slice(0, 2)
    .map((g) => ({ name: g.name, look: lookOf(g, b.momentAt) }));
  const kept = b.groups
    .filter((g) => g.goneBy == null)
    .sort((x, y) => y.share - x.share)
    .slice(0, 2)
    .map((g) => ({ name: g.name }));
  const post = (p: LoopPair["before"] | LoopPair["after"]) => ({ views: p.views, clip: p.clip, still: p.still });
  return {
    key: `p${i}`,
    before: { ...post(pair.before), test: { ...testView(b), ring: ringOf(b), left, kept, sentence: sentenceOf(b) } },
    after: { ...post(pair.after), test: testView(pair.after.test) },
    ordered: pair.mock ? true : inOrder(pair.before.url, pair.after.url),
    mock: pair.mock === true,
  };
}
