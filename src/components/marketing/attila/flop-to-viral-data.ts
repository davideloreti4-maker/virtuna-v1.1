/**
 * The pair under the hero's button (flop-to-viral.tsx; owner 2026-12-09, the approved sketch): one creator's same hook
 * posted twice, the post that flopped beside the one that went viral.
 *
 * Real: both posts are @meals.with.sierra's public TikTok posts (the @ is read from each link, handleOf, never typed),
 * the same hook posted twice; their views as counted on TikTok on `VS_COUNTED`. The 2M post was posted FIRST and the
 * 604 one later, so the page never says "before" or "after". `clip` is each post's first 10 s, muted, 288 x 512 H.264
 * (public/landing/vs/); `still` is its poster, shown until the clip plays; `frames` are one frame from each scene
 * (0–3, 3–6, 6–10 s). The creator's OK is still owed before real traffic.
 *
 * NOT real: every Attila figure here (the score, the line, the sentence) is a stand-in, never run through
 * Attila. So the entry is a mock: it passes proof-gate.ts like proof-data.ts's entries (drawn only where mocks are
 * allowed, decided on the server) and carries the visible "Example" tag wherever it is drawn. Replacing it with a real
 * run is a change to this file only.
 */

/** One of the two posts, and Attila's (stand-in) read of it. */
export type VsRun = {
  /** the post: its creator's @ is read from it (ledger-data.ts handleOf) */
  url: string;
  /** its views as counted, as shown: "604", "2M" */
  views: string;
  /** its first 10 s, muted, and the still shown until it plays */
  clip: string;
  still: string;
  /** one frame per scene of `VsEntry.scenes` */
  frames: readonly string[];
  /** 0–100 */
  score: number;
  /** the read in one line, under the scenes */
  sentence: string;
  /** the still-watching line: `[seconds, percent still watching]`, 100% at 0:00, the last at the clip's end */
  points: readonly (readonly [number, number])[];
  /** the scene the sentence names, in the app's coral (scene-strip.tsx's mark), or none */
  marked: number | null;
};

export type VsEntry = {
  mock?: true;
  /** the clips' length in seconds: the line's and the scenes' time axis */
  clipS: number;
  /** the scenes, `[start, end]` in seconds */
  scenes: readonly (readonly [number, number])[];
  flop: VsRun;
  hit: VsRun;
};

export const VS_COUNTED = "Dec 3, 2026";

export const FLOP_TO_VIRAL: VsEntry = {
  mock: true,
  clipS: 10,
  scenes: [
    [0, 3],
    [3, 6],
    [6, 10],
  ],
  flop: {
    url: "https://www.tiktok.com/@meals.with.sierra/video/7714176216823090446",
    views: "604",
    clip: "/landing/vs/flop.mp4",
    still: "/landing/vs/flop.webp",
    frames: ["/landing/vs/flop-0.webp", "/landing/vs/flop-1.webp", "/landing/vs/flop-2.webp"],
    score: 32,
    sentence: "Half leave by 0:03.",
    points: [
      [0, 100],
      [1, 85],
      [2, 70],
      [3, 51],
      [5, 45],
      [7, 35],
      [10, 29],
    ],
    marked: 0,
  },
  hit: {
    url: "https://www.tiktok.com/@meals.with.sierra/video/7707372427768040717",
    views: "2M",
    clip: "/landing/vs/hit.mp4",
    still: "/landing/vs/hit.webp",
    frames: ["/landing/vs/hit-0.webp", "/landing/vs/hit-1.webp", "/landing/vs/hit-2.webp"],
    score: 79,
    sentence: "Most watch to the end.",
    points: [
      [0, 100],
      [1, 95],
      [3, 85],
      [6, 80],
      [10, 76],
    ],
    marked: null,
  },
};
