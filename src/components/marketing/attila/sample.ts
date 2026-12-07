/**
 * The example account the landing shows: one creator, one 29-second video, and the numbers the app's
 * own result page shows for it. The hero film and the platform panels all read from here, so they
 * always tell the same story: 1,000 viewers, four groups gone by 0:03, Sharers by 0:07, Niche experts by
 * 0:17, 460 watch to the end. Ported from the approved prototype (landing-2026-11-24/v3).
 */

/** One of the ten groups the 1,000 viewers are built into. */
export type Group = {
  name: string;
  /** Percent of the 1,000. */
  share: number;
  /** The group's pull to stay, 0–100: the hero film ranks who leaves first by it, lowest first. */
  stays: number;
  /** What a viewer in the group says, in their own words. */
  quote: string;
  /** The group's sheet in the app (audience-next/group-sheet.tsx), "How they judge a video". */
  judge: string;
  /** The same sheet, "Seen in your numbers". */
  seen: string;
  /** The second the whole group has left the video; null = it stays to the end. */
  goneBy: number | null;
};

/** A signal's level at whole seconds, [second, level]; 0 = its resting level. Eased between keys. */
export type Keys = readonly (readonly [number, number])[];

/**
 * The example clip, the stand-in until the owner picks one: the hero film loads it from here. Its stills are frames
 * of this clip (the cover and the first frame below, clip-f2, vf-s0..6); the platform's panels show only those stills, as the app's
 * small player does (result/compact-player.tsx), so a new clip needs new stills with it.
 */
export const EXAMPLE_CLIP = "/landing/creator.mp4";
/** The example clip's cover, a frame about a second in (frame 30 of 216): the picture of the video in a chat (her
    turn's tile, its card) and in the band. It is not the frame the clip starts on. */
export const EXAMPLE_CLIP_POSTER = "/landing/creator.webp";
/** The example clip's first frame, exactly (frame 0 as a still: `ffmpeg -i creator.mp4 -frames:v 1`, then
    `cwebp -q 82`): what the hero's tile shows at rest, so the picture and the clip that plays over it from 0:00 are
    the same frame and a play starts without a cut. A new clip needs a new one. */
export const EXAMPLE_CLIP_FIRST = "/landing/creator-f0.webp";
/** The example clip's frame at 0:02, the scene a third leave in: the frame of the result's moment. */
export const EXAMPLE_CLIP_MOMENT = "/landing/clip-f2.webp";

/** A proven video's picture, from its `img` name. */
export const provenPic = (img: string) => `/landing/${img}.webp`;
/** The frame of the clip's scene `k` (0 to 6): what the result page shows for a scene (its strip, its small player). */
export const scenePic = (k: number) => `/landing/vf-s${k}.webp`;

/**
 * A proven video in her niche, as Discover's card shows it (discover-next/video-card.tsx). The videos, their creators
 * and their view counts are made up for the example: every handle here (and the example creator's own) holds a hyphen,
 * which neither a TikTok nor an Instagram handle can, so none of them can be a real account.
 */
export type Proven = {
  /** Its picture's name: provenPic(img). */
  readonly img: string;
  /** Its views against its creator's average (10 = ten times): the card's badge, "▲ 10×". */
  readonly times: number;
  /** The line said in it: the card's two lines over the picture. */
  readonly title: string;
  /** Its creator, with the "@". */
  readonly by: string;
  /** Its views, as a count: the card writes it "154K". */
  readonly views: number;
};

type Sample = {
  readonly creator: { readonly name: string; readonly handle: string; readonly niche: string };
  readonly clipSeconds: number;
  /** Share of the 1,000 still watching at each whole second, 0 to clipSeconds inclusive. */
  readonly curve: readonly number[];
  /**
   * The ten groups. Two of the four gone by 0:03 carry a tenth of the audience or more: that is what makes the app's
   * sentence name that scene ("A third leave by 0:03."; lib/result/verdict.ts names a scene two heavy viewers leave
   * in). `__tests__/app-words.test.ts` runs the app's own rules on these numbers.
   */
  readonly groups: readonly Group[];
  /** Five hooks, best first; score = out of 100, how many would stop to watch (the app's hooks card, once simulated). */
  readonly hooks: readonly { readonly text: string; readonly score: number }[];
  /** Why the writer would post the first hook: the line under an unscored hooks card (lib/thread-next/pick-line.ts). */
  readonly pick: string;
  /** The scene the result's sentence names (0:02 to 0:03): what happens in it, and the words said in it (result/moment.tsx). */
  readonly moment: { readonly description: string; readonly spoken: string };
  /** What the hero film types: on Home, then in the chat. */
  readonly film: { readonly typed: string; readonly ask: string };
  /**
   * What holds attention: four signals, each the modelled activity of one system against its own resting level.
   * Wandering runs high while she says hello (0:00 to 0:03, when a third leave); focus peaks at 0:07 and is lowest
   * at 0:23. Each runs from 0:00 to the end of the clip.
   */
  readonly attention: { readonly eyes: Keys; readonly focus: Keys; readonly feeling: Keys; readonly wandering: Keys };
  /** Proven videos in her niche, best known first; the remix takes the first. */
  readonly proven: readonly Proven[];
  /**
   * Make it yours, as the app's remix and script cards hold it (thread-next/remix-answer.tsx, script-answer.tsx):
   * the line the remixed video says, her adapted hook (the remix card's headline), the borrowed format as its four
   * steps, the script's length, and its beats after the opening (the opening beat is the adapted hook, named "Hook").
   */
  readonly remix: {
    readonly source: string;
    readonly hook: string;
    readonly steps: readonly string[];
    readonly length: string;
    readonly script: readonly { readonly at: string; readonly name: string; readonly line: string }[];
  };
};

export const SAMPLE: Sample = {
  creator: { name: "Nia Carter", handle: "@nia-preps-daily", niche: "meal prep for students" },
  clipSeconds: 29,
  curve: [
    1, 1, 0.99, 0.67, 0.625, 0.595, 0.57, 0.55, 0.535, 0.522, 0.512, 0.503, 0.495, 0.487, 0.48,
    0.474, 0.469, 0.465, 0.462, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46,
  ],
  groups: [
    { name: "Loyal followers", share: 16, stays: 64, quote: "I make whatever she posts on Sunday for the whole week.", judge: "Comes back for the weekly plan. A new format has to earn its place.", seen: "Returning viewers make up most of the first hour’s views on the Sunday posts.", goneBy: null },
    { name: "Silent viewers", share: 14, stays: 38, quote: "If the food looks good, I’ll watch it for 10 seconds.", judge: "Stays while the food looks good, and leaves when the middle drags.", seen: "Watch time runs longest on the videos that show a finished plate early.", goneBy: null },
    { name: "Commenters", share: 12, stays: 45, quote: "Where do you shop? Nothing is that cheap near me!", judge: "Judges by whether there is a price to argue with or a question to answer.", seen: "Comments per view are highest on the videos that name a total.", goneBy: null },
    { name: "Sharers", share: 12, stays: 33, quote: "I send it to my flatmates when the price is right.", judge: "Shares what saves a friend money, and wants the total early.", seen: "Shares climb on the posts with the price in the first line.", goneBy: 7 },
    { name: "Fast scrollers", share: 12, stays: 6, quote: "Show me the food in the first second or I’m gone.", judge: "Decides in the first second. Wants the finished plate before anyone talks.", seen: "Views drop most in the first three seconds on the videos that open on a greeting.", goneBy: 3 },
    { name: "Savers", share: 10, stays: 41, quote: "Saving this so I can copy the shopping list.", judge: "Saves what they can use later: the list on screen, the amounts, the price.", seen: "Saves run highest on the videos with the shopping list on screen.", goneBy: 3 },
    { name: "From other niches", share: 6, stays: 4, quote: "I don’t cook. I only stop if something grabs me right away.", judge: "Stops for movement and a number. A face talking is not enough.", seen: "Views from outside the cooking feed come on the videos that open on a price.", goneBy: 3 },
    { name: "Searchers", share: 5, stays: 35, quote: "I came for the recipe, not the intro.", judge: "Wants the steps and the amounts fast, without a story first.", seen: "They arrive from search and leave early when the recipe starts late.", goneBy: 3 },
    { name: "Shoppers", share: 4, stays: 78, quote: "I need a week of lunches for under $40. Show me the plan.", judge: "Trusts a full week’s plan with its total.", seen: "Link taps are highest on the posts that list every item bought.", goneBy: null },
    { name: "Niche experts", share: 9, stays: 17, quote: "I’ve prepped for years. Show me a trick I don’t know.", judge: "Hunts for the trick other meal prep accounts leave out.", seen: "Their comments ask for swaps more than for the recipe.", goneBy: 17 },
  ],
  hooks: [
    { text: "$40. Four people. One week. I didn’t lose my mind.", score: 64 },
    { text: "If you can’t make this in under 5 minutes, you’re doing it wrong.", score: 52 },
    { text: "POV: You just realized meal prep is basically just organized leftovers.", score: 41 },
    { text: "Stop eating sad desk salad. This is a crime against humanity.", score: 38 },
    { text: "I tried to cook a gourmet meal using only a kettle.", score: 33 },
  ],
  pick: "It names the price before anything else, so you wait to see the food.",
  moment: {
    description: "She says hello and explains the week before any food shows on screen.",
    spoken: "Hey guys, welcome back. So this week I want to show you how I plan my meals.",
  },
  film: { typed: "my last video", ask: "Fix the first 3 seconds" },
  attention: {
    eyes: [[0, 0.05], [2, 0], [3.5, 0.25], [5, 0.7], [7, 0.85], [10, 0.55], [16, 0.5], [20, 0.35], [23, 0.18], [26, 0.32], [29, 0.4]],
    focus: [[0, 0], [2, -0.16], [3, -0.1], [5, 0.6], [7, 0.95], [10, 0.62], [15, 0.3], [19, 0], [23, -0.42], [26, -0.16], [29, 0]],
    feeling: [[0, 0.1], [3, 0.04], [6, 0.3], [8, 0.42], [12, 0.55], [16, 0.45], [20, 0.25], [24, 0.14], [29, 0.3]],
    wandering: [[0, 0.35], [2, 0.62], [3, 0.55], [5, 0], [7, -0.55], [11, -0.45], [16, -0.1], [20, 0.25], [23, 0.56], [26, 0.34], [29, 0.1]],
  },
  proven: [
    { img: "c15", times: 10, title: "I fed four people for a week on $40.", by: "@tenbuck-kitchen", views: 154_000 },
    { img: "c8", times: 27, title: "One pot of noodles, five lunches, $6 total.", by: "@ren-wok-nights", views: 1_200_000 },
    { img: "c5", times: 16, title: "Date night at home for $12.", by: "@twoplates-onepan", views: 412_000 },
    { img: "c2", times: 34, title: "POV: it’s the night before payday.", by: "@broke-but-fed", views: 2_300_000 },
    { img: "c4", times: 12, title: "Ranking every cereal I can afford.", by: "@cereal-numbers", views: 96_400 },
    { img: "c11", times: 21, title: "Cooking for one, with a very judgy cat.", by: "@solo-supper", views: 687_000 },
    { img: "c7", times: 9, title: "My $3 café breakfast, made at home.", by: "@homecafe-mila", views: 58_200 },
    { img: "c13", times: 14, title: "The grocery run I do before work.", by: "@six-am-shop", views: 231_000 },
  ],
  remix: {
    source: "I fed four people for a week on $40. Here is every receipt.",
    hook: "$40. Four people. One week. I didn’t lose my mind.",
    steps: ["The receipt", "The $40 rule", "One shop", "Five dinners"],
    length: "1:00",
    script: [
      { at: "0:03", name: "Setup", line: "My flatmates are nursing students. They think food is optional. I am not. So I went to the store with forty dollars in cash and a list that doesn’t include joy." },
      { at: "0:15", name: "Turn", line: "Most people buy chicken. Chicken costs money. I bought lentils. Two kilos. And rice. And eggs. That is it. It is not exciting. It is fuel." },
      { at: "0:40", name: "Payoff", line: "We ate. We lived. The math works. You can do this if you stop buying snacks." },
      { at: "0:50", name: "Call to action", line: "Comment your weekly grocery budget. I will tell you if it is realistic." },
    ],
  },
};
