/**
 * The pairs the hero's loop plays (hero-loop.tsx; owner 2026-12-11): one creator's post before and after, each with
 * Attila's test of it. The owner sends his own pairs and their tests ("ill use my own results with before and after i
 * have diffrent pairs too"); swapping them in is a change to this file and the clips under public/landing/.
 *
 * Until then the list holds EXAMPLES, marked `mock` (the page's house rule, proof-gate.ts): empty phones in place of
 * the clips (owner 2026-12-11: "remove the videos completely just empty placeholder until i have the posts") and
 * made-up views and tests. A mock pair is drawn only where mocks are allowed (everywhere but production, and in
 * production while LANDING_MOCK_PROOF is not "off"), always under the page's visible "Example" tag; with the switch off
 * the loop draws nothing until a real pair is here. Nothing in a mock pair is a real post's number.
 *
 * A real pair: `url` is each post's TikTok link (the @ and the posting time are read from it, never typed), `views` as
 * counted on TikTok on the day written beside it, `clip` the post's first seconds muted (288 x 512 H.264, like the
 * strip's) and `still` its first frame. The page says "Before" / "After" only when the before post really went up first
 * (loop-view.ts `inOrder`).
 */

/** One group of the 1,000 in a test (the app's audience panel): its share, and the second it has all left (null: stays). */
export type LoopGroup = { readonly name: string; readonly share: number; readonly goneBy: number | null };

/** Attila's test of a post: the share still watching over the clip, `[seconds, percent]`, 100 at 0:00, the last at its end. */
export type LoopTest = { readonly seconds: number; readonly points: readonly (readonly [number, number])[] };

/** The before post's test also names who left and the moment most of them went (the app's sentence for it). */
export type LoopBeforeTest = LoopTest & { readonly groups: readonly LoopGroup[]; readonly momentAt: number };

export type LoopPost = {
  /** the post's TikTok link; empty for a stand-in */
  readonly url: string;
  /** its views as shown: "1.2K", "480K" */
  readonly views: string;
  /** its clip and first frame; an example pair has neither (an empty phone stands in its place) */
  readonly clip?: string;
  readonly still?: string;
};

export type LoopPair = {
  readonly before: LoopPost & { readonly test: LoopBeforeTest };
  readonly after: LoopPost & { readonly test: LoopTest };
  /** an example, never a real post's numbers: drawn only where mocks are allowed, under the Example tag */
  readonly mock?: true;
};

/** The app's ten groups for an example test, shares summing to 100, leaving in step with its line. */
const exampleGroups = (gone: Readonly<Record<string, number>>, shares: readonly number[]): readonly LoopGroup[] =>
  ["Fast scrollers", "Searchers", "From other niches", "Shoppers", "Silent viewers", "Sharers", "Savers", "Commenters", "Loyal followers", "Niche experts"].map(
    (name, i) => ({ name, share: shares[i]!, goneBy: gone[name] ?? null }),
  );

export const LOOP_PAIRS: readonly LoopPair[] = [
  {
    mock: true,
    before: {
      url: "",
      views: "1.2K",
      test: {
        seconds: 6,
        points: [[0, 100], [1, 82], [2, 58], [3, 49], [4, 42], [6, 31]],
        // 42% gone by 0:02, 58% by 0:04, 69% by 0:06: the line's own drops
        groups: exampleGroups({ "Fast scrollers": 2, Searchers: 2, "From other niches": 2, Shoppers: 4, "Silent viewers": 4, Sharers: 6 }, [18, 14, 10, 9, 7, 11, 12, 8, 6, 5]),
        momentAt: 2,
      },
    },
    after: { url: "", views: "480K", test: { seconds: 6, points: [[0, 100], [1, 96], [3, 88], [6, 79]] } },
  },
  {
    mock: true,
    before: {
      url: "",
      views: "3,100",
      test: {
        seconds: 6,
        points: [[0, 100], [1, 74], [2, 66], [4, 52], [6, 44]],
        // 26% gone by 0:01, 34% by 0:02, 48% by 0:04, 56% by 0:06
        groups: exampleGroups({ "Fast scrollers": 1, "From other niches": 1, Searchers: 2, Shoppers: 4, "Silent viewers": 4, Sharers: 6 }, [16, 8, 10, 7, 7, 8, 14, 12, 10, 8]),
        momentAt: 1,
      },
    },
    after: { url: "", views: "1.1M", test: { seconds: 6, points: [[0, 100], [1, 97], [3, 91], [6, 84]] } },
  },
  {
    mock: true,
    before: {
      url: "",
      views: "860",
      test: {
        seconds: 6,
        points: [[0, 100], [2, 79], [3, 50], [4, 41], [6, 33]],
        // 21% gone by 0:02, 50% by 0:03, 59% by 0:04, 67% by 0:06
        groups: exampleGroups({ "Fast scrollers": 2, Shoppers: 2, Searchers: 3, "From other niches": 3, "Silent viewers": 3, Sharers: 4, Commenters: 6 }, [13, 12, 10, 8, 7, 9, 13, 8, 11, 9]),
        momentAt: 3,
      },
    },
    after: { url: "", views: "214K", test: { seconds: 6, points: [[0, 100], [1, 95], [4, 86], [6, 81]] } },
  },
];
