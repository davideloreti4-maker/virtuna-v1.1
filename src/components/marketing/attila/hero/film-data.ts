/**
 * The hero film's model: what the app's result screen holds for the example account, as plain data and small pure
 * rules. No markup and no DOM: film-markup.ts draws it (on the server) and film-engine.ts moves it (in the browser), and
 * both read the same numbers here, so the frame the server paints and the frame the engine holds at rest are one.
 * Sizes are the app's design px (src/components/result/**, src/components/shell/**).
 */
import { SAMPLE } from "../sample";
import { CLIP, CURVE, NAMED_END, NCOUNT, sceneEnd, shareWord, tcode } from "./film-script";

/**
 * The window, in the app's own px, scaled as one piece to the stage's width (hero.module.css holds the same numbers).
 *
 * Wide: 1292 x 1004. 1292 is the narrowest window whose result grid is at its full 980 (sidebar 248 + 32 + 980 + 32),
 * so the columns are the app's 372 and 588, the line's plot is 540 and the ring is drawn at full size. 1004 is the whole
 * page at that width: the header row (68), 32, the right column down to the foot of the Audience panel, and 32 under it.
 * Phone: 393 x 840, the app's phone screen down to the foot of the sentence row: the header band (46), the first card,
 * the sentence, and 16 under it.
 */
export const WIN = { desk: { w: 1292, h: 1004 }, phone: { w: 393, h: 840 } } as const;

/** The line's plot and the strip under it (first-block.tsx: PLOT_PX, WIDE_LINE_FALLBACK, PHONE_LINE_FALLBACK, stripHeight). */
export const PLOT = { desk: { w: 540, h: 104, strip: 46 }, phone: { w: 333, h: 100, strip: 38 } } as const;
/** The line's y for a share still watching (curve.tsx `lineY`): 4 from the top at 100%, 4 from the bottom at 0%. */
export const lineY = (pct: number, H: number) => 4 + (1 - pct / 100) * (H - 8);

/** The page's title (lib/result/video-model.ts): "Video · 0:29". */
export const TITLE = `Video · ${tcode(CLIP)}`;
/** "A third leave by 0:03." — the app's sentence for the named scene, from the curve (the band's Attila card says it too). */
export const SENTENCE = `${shareWord(1 - (CURVE[NAMED_END] ?? 0))} leave by ${tcode(NAMED_END)}.`;
/** What happens in the named scene, and the words said in it (moment.tsx: the description, then the quote). */
export const SCENE_LINE = SAMPLE.moment.description;
export const SPOKEN = SAMPLE.moment.spoken;

/* ── Audience (audience-panel.tsx, lib/result/group-state.ts). The ten groups in the app's order (not the page's), with
   the shares and leave times of the example account: four groups gone by 0:03 (the named scene, coral), Sharers by 0:07,
   Niche experts by 0:17, the rest stay to the end (460 of 1,000). A group is gone once the playhead passes its time. ── */
const RING_ORDER = ["Commenters", "Savers", "Silent viewers", "Sharers", "Fast scrollers", "Searchers", "Shoppers", "Niche experts", "Loyal followers", "From other niches"];
export type RingGroup = { readonly name: string; readonly share: number; readonly left: number | null };
const rank = (n: string) => {
  const i = RING_ORDER.indexOf(n);
  return i < 0 ? RING_ORDER.length : i;
};
export const GROUPS: readonly RingGroup[] = [...SAMPLE.groups]
  .sort((a, b) => rank(a.name) - rank(b.name))
  .map((g) => ({ name: g.name, share: g.share, left: g.goneBy }));

/** A group is gone at `vt` seconds into the video (-1: at rest, the video's end). */
export const gone = (g: RingGroup, vt: number) => g.left != null && (vt < 0 || vt >= g.left);
/** A wedge or a row's look: watching, left, or left in the named scene (coral). */
export type Look = "w" | "l" | "c";
export const lookOf = (g: RingGroup, vt: number): Look => (gone(g, vt) ? (g.left === NAMED_END ? "c" : "l") : "w");
/** The words at the end of a group's row (`groupWord`). */
export const wordOf = (g: RingGroup, vt: number) => (gone(g, vt) ? `Left by ${tcode(g.left!)}` : vt >= 0 ? "Watching" : "To the end");
/** The rows as the panel lists them (`groupSections`): who leaves, earliest first, then who stays. */
export const LEFT: readonly RingGroup[] = GROUPS.filter((g) => g.left != null).sort((a, b) => a.left! - b.left!);
export const STAYED: readonly RingGroup[] = GROUPS.filter((g) => g.left == null);
/** The second list's heading: "Stayed" at rest, "Watching" while the playhead moves. */
export const stayedWord = (vt: number) => (vt >= 0 ? "Watching" : "Stayed");
/** The ring's centre: the share who stayed at rest; while the video plays, the share at the end of the scene under it. */
export const centreAt = (vt: number) => {
  if (vt < 0) return { pct: Math.round(NCOUNT / 10), label: "stayed" };
  const end = sceneEnd(vt);
  return { pct: Math.round((CURVE[end] ?? 0) * 100), label: `watching · ${tcode(end)}` };
};

/* ── Brain (brain-panel.tsx): four signals, each its curve against its resting level. The curves are traced from the
   app's capture: per second, 2x px above the resting line, which sits RY css px down the 34-tall row. ── */
const run = (a: number[]) => [...a, ...Array<number>(CLIP + 1 - a.length).fill(a[a.length - 1]!)];
/** [name, what it stands for, the resting line's y, the level at each whole second] */
export const SIG: readonly (readonly [string, string, number, readonly number[]])[] = [
  ["Eyes", "what there is to look at", 28.5, run([0, 0, 2, 10, 20, 30, 38, 42, 45, 46, 45, 43, 40, 38, 37, 36])],
  ["Focus", "how closely they follow", 29, run([0, 0, 1, 8, 20, 32, 40, 43, 40, 32, 25, 20, 17, 15, 15, 14])],
  ["Feeling", "how much it moves them", 28, run([0, 0, 0, 2, 6, 11, 16, 20, 23, 24, 23, 20, 17, 15, 14, 13])],
  ["Wandering", "how far the mind drifts", 15.5, run([0, 0, -1, -4, -8, -12, -13, -11, -7, -3, 1, 3, 5, 6, 7])],
];
/** Signal k's level t seconds in. */
export const level = (k: number, t: number) => {
  const v = SIG[k]![3];
  const i = Math.min(CLIP - 1, Math.floor(t));
  return v[i]! + (v[i + 1]! - v[i]!) * (t - i);
};
/** A level against rest (lib/result/brain-read.ts `restWord`). */
export const restWord = (lv: number) => (lv > 3 ? "above rest" : lv < -3 ? "below rest" : "at rest");
/** The small line over the signals (`momentLine`): the moment they are read at. */
export const momentLine = (t: number) => `At ${tcode(t)} · the dashed line is at rest`;
/** The signals' curve is this wide in the wide window's card (brain-panel.tsx: the card's inside, less label, word and gaps). */
export const SIG_W = 277 - 96 - 74 - 20;
