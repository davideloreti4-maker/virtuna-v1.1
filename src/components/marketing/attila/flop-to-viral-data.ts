/**
 * The pair under the hero's button (flop-to-viral.tsx; owner 2026-12-09, the approved sketch): one creator's same hook
 * posted twice, the post that flopped beside the one that went viral.
 *
 * Real: both posts are @meals.with.sierra's public TikTok posts (the @ is read from each link, handleOf, never typed),
 * the same hook posted twice; their views as counted on TikTok on `VS_COUNTED`. The 2M post was posted FIRST and the
 * 604 one later, so the page calls them "Flopped" / "Went viral", never "Before" / "After" (inOrder below). `clip` is each post's first 10 s, muted, 288 x 512 H.264
 * (public/landing/vs/); `still` is its poster, shown until the clip plays (the scene frames beside them, flop-0…2 and
 * hit-0…2, are no longer drawn: the strip went on 9 Dec 2026). The creator gave her OK to show her videos (owner, 9 Dec 2026).
 *
 * NOT real: the Attila numbers (each still-watching line, and the figure at its end) are illustrative,
 * written for the sketch; they are not a recorded Attila run. The entry used to be a mock with a visible "Example" tag;
 * the owner removed the tag knowingly on 9 Dec 2026, so it is no longer a mock and is drawn everywhere, production
 * included, whatever LANDING_MOCK_PROOF says. Replacing the numbers with a real run is a change to this file only.
 */

/** One of the two posts, and Attila's (illustrative) read of it. */
export type VsRun = {
  /** the post: its creator's @ is read from it (ledger-data.ts handleOf) */
  url: string;
  /** its views as counted, as shown: "604", "2M" */
  views: string;
  /** its first 10 s, muted, and the still shown until it plays */
  clip: string;
  still: string;
  /** the still-watching line: `[seconds, percent still watching]`, 100% at 0:00, the last at the clip's end */
  points: readonly (readonly [number, number])[];
};

export type VsEntry = {
  /** the clips' length in seconds: the line's time axis */
  clipS: number;
  flop: VsRun;
  hit: VsRun;
};

export const VS_COUNTED = "Dec 3, 2026";

/**
 * When a TikTok post went up, read from its link: a post's id carries its posting time in seconds since 1970 in its
 * top 32 bits (read as a float, the id is off by under 2^11, far under a second once divided). Null for a link with no
 * TikTok video id.
 */
export function postedAt(url: string): number | null {
  const id = /\/video\/(\d+)/.exec(url)?.[1];
  return id ? Math.floor(Number(id) / 2 ** 32) : null;
}

/**
 * Whether the low-view post really went up before the high-view one: only then may the page call them "Before" and
 * "After" (owner 2026-12-09: "before and after is best for traffic"). @meals.with.sierra's pair is the other way round
 * (the 2M post on Nov 12, the 604 one on Dec 1), so it keeps "Flopped" / "Went viral"; a pair in real order, swapped in
 * here, reads Before / After with no other change.
 */
export function inOrder(entry: VsEntry): boolean {
  const flop = postedAt(entry.flop.url);
  const hit = postedAt(entry.hit.url);
  return flop !== null && hit !== null && flop < hit;
}

export const FLOP_TO_VIRAL: VsEntry = {
  clipS: 10,
  flop: {
    url: "https://www.tiktok.com/@meals.with.sierra/video/7714176216823090446",
    views: "604",
    clip: "/landing/vs/flop.mp4",
    still: "/landing/vs/flop.webp",
    points: [
      [0, 100],
      [1, 85],
      [2, 70],
      [3, 51],
      [5, 45],
      [7, 35],
      [10, 29],
    ],
  },
  hit: {
    url: "https://www.tiktok.com/@meals.with.sierra/video/7707372427768040717",
    views: "2M",
    clip: "/landing/vs/hit.mp4",
    still: "/landing/vs/hit.webp",
    points: [
      [0, 100],
      [1, 95],
      [3, 85],
      [6, 80],
      [10, 76],
    ],
  },
};
