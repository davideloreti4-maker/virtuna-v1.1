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
  staysFor: string;
  scrollsWhen: string;
  /** The second the whole group has left the video; null = it stays to the end. */
  goneBy: number | null;
};

/** A signal's level at whole seconds, [second, level]; 0 = its resting level. Eased between keys. */
export type Keys = readonly (readonly [number, number])[];

/**
 * The example clip, the stand-in until the owner picks one: the hero film, panel 2 and the brain chapter all load it
 * from here. Its stills are frames of this clip (the poster below, clip-f2/clip-f7, vf-s0..6), and panels 2 and 3 play
 * it at rates set for its 9 seconds (scroll-engine, brain-engine): a new clip needs those redone with it.
 */
export const EXAMPLE_CLIP = "/landing/creator.mp4";
/** The example clip's first frame: its poster, and the still the film and panel 2 show before it plays. */
export const EXAMPLE_CLIP_POSTER = "/landing/creator.webp";
/** The example clip's frame at 0:02, the scene a third leave in: the film's moment and the strategist's thread show it. */
export const EXAMPLE_CLIP_MOMENT = "/landing/clip-f2.webp";

/** A proven video's picture, from its `img` name. */
export const provenPic = (img: string) => `/landing/${img}.webp`;

/** A proven video in her niche, as the app's Home row shows it. */
export type Proven = {
  /** Its picture's name: provenPic(img). */
  readonly img: string;
  /** Its views against its creator's usual (10 = ten times). */
  readonly times: number;
  readonly title: string;
  /** Its creator, for the three the chat shows. */
  readonly by?: string;
};

type Sample = {
  readonly creator: { readonly name: string; readonly handle: string; readonly niche: string };
  readonly clipSeconds: number;
  /** Share of the 1,000 still watching at each whole second, 0 to clipSeconds inclusive. */
  readonly curve: readonly number[];
  /** In the hero ring's order; the platform panels list them by share (a stable sort gives the prototype's order). */
  readonly groups: readonly Group[];
  /** Five openings, best first; score = of every 100 viewers, how many would stop to watch. */
  readonly hooks: readonly { readonly text: string; readonly score: number }[];
  /** What the hero film types: on Home, then in the chat. */
  readonly film: { readonly typed: string; readonly ask: string };
  /**
   * What holds attention: four signals, each the modelled activity of one system against its own resting level.
   * Wandering runs high while she says hello (0:00 to 0:03, when a third leave); focus peaks at 0:07 and is lowest
   * at 0:23. Each runs from 0:00 to the end of the clip.
   */
  readonly attention: { readonly eyes: Keys; readonly focus: Keys; readonly feeling: Keys; readonly wandering: Keys };
  /** Proven videos in her niche, best known first; the chat shows the first three, the remix takes the first. */
  readonly proven: readonly Proven[];
  /** Make it yours: what the remixed video says, its views, the hook's four beats, then her timed script after the opening. */
  readonly remix: {
    readonly source: string;
    readonly views: string;
    readonly beats: readonly string[];
    readonly length: string;
    readonly script: readonly { readonly at: string; readonly line: string }[];
  };
};

export const SAMPLE: Sample = {
  creator: { name: "Nia Carter", handle: "@nia.preps.daily", niche: "meal prep for students" },
  clipSeconds: 29,
  curve: [
    1, 1, 0.99, 0.67, 0.625, 0.595, 0.57, 0.55, 0.535, 0.522, 0.512, 0.503, 0.495, 0.487, 0.48,
    0.474, 0.469, 0.465, 0.462, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46,
  ],
  groups: [
    { name: "Loyal followers", share: 16, stays: 64, quote: "I make whatever she posts on Sunday for the whole week.", staysFor: "A whole week planned from one shop.", scrollsWhen: "It is one recipe with no plan around it.", goneBy: null },
    { name: "Silent viewers", share: 14, stays: 38, quote: "If the food looks good, I’ll watch it for 10 seconds.", staysFor: "Food that looks good on a small budget.", scrollsWhen: "The middle drags.", goneBy: null },
    { name: "Commenters", share: 12, stays: 45, quote: "Where do you shop? Nothing is that cheap near me!", staysFor: "A price they can argue with.", scrollsWhen: "There is nothing to answer.", goneBy: null },
    { name: "Sharers", share: 12, stays: 33, quote: "I send it to my flatmates when the price is right.", staysFor: "A total they can send to a friend.", scrollsWhen: "The price comes late.", goneBy: 7 },
    { name: "Fast scrollers", share: 9, stays: 6, quote: "Show me the food in the first second or I’m gone.", staysFor: "A finished plate in the first frame.", scrollsWhen: "Anyone says hello first.", goneBy: 3 },
    { name: "Savers", share: 9, stays: 41, quote: "Saving this so I can copy the shopping list.", staysFor: "Exact amounts and the full list.", scrollsWhen: "The list is not on screen.", goneBy: 3 },
    { name: "From other niches", share: 8, stays: 4, quote: "I don’t cook. I only stop if something grabs me right away.", staysFor: "Movement and a number in the first second.", scrollsWhen: "The first second is a face talking.", goneBy: 3 },
    { name: "Searchers", share: 7, stays: 35, quote: "I came for the recipe, not the intro.", staysFor: "Steps and quantities, fast.", scrollsWhen: "The story comes before the recipe.", goneBy: 3 },
    { name: "Shoppers", share: 4, stays: 78, quote: "I need a week of lunches for under $40. Show me the plan.", staysFor: "A full week’s plan with the total.", scrollsWhen: "There is no total.", goneBy: null },
    { name: "Niche experts", share: 9, stays: 17, quote: "I’ve prepped for years. Show me a trick I don’t know.", staysFor: "A trick they have not seen.", scrollsWhen: "It is rice and chicken again.", goneBy: 17 },
  ],
  hooks: [
    { text: "$40. Four people. One week. I didn’t lose my mind.", score: 64 },
    { text: "If you can’t make this in under 5 minutes, you’re doing it wrong.", score: 52 },
    { text: "POV: You just realized meal prep is basically just organized leftovers.", score: 41 },
    { text: "Stop eating sad desk salad. This is a crime against humanity.", score: 38 },
    { text: "I tried to cook a gourmet meal using only a kettle.", score: 33 },
  ],
  film: { typed: "my last video", ask: "Fix the first 3 seconds" },
  attention: {
    eyes: [[0, 0.05], [2, 0], [3.5, 0.25], [5, 0.7], [7, 0.85], [10, 0.55], [16, 0.5], [20, 0.35], [23, 0.18], [26, 0.32], [29, 0.4]],
    focus: [[0, 0], [2, -0.16], [3, -0.1], [5, 0.6], [7, 0.95], [10, 0.62], [15, 0.3], [19, 0], [23, -0.42], [26, -0.16], [29, 0]],
    feeling: [[0, 0.1], [3, 0.04], [6, 0.3], [8, 0.42], [12, 0.55], [16, 0.45], [20, 0.25], [24, 0.14], [29, 0.3]],
    wandering: [[0, 0.35], [2, 0.62], [3, 0.55], [5, 0], [7, -0.55], [11, -0.45], [16, -0.1], [20, 0.25], [23, 0.56], [26, 0.34], [29, 0.1]],
  },
  proven: [
    { img: "c15", times: 10, title: "I fed four people for a week on $40.", by: "@tenbuck.kitchen" },
    { img: "c8", times: 27, title: "One pot of noodles, five lunches, $6 total.", by: "@ren.wok.nights" },
    { img: "c5", times: 16, title: "Date night at home for $12.", by: "@twoplates.onepan" },
    { img: "c2", times: 34, title: "POV: it’s the night before payday." },
    { img: "c4", times: 12, title: "Ranking every cereal I can afford." },
    { img: "c11", times: 21, title: "Cooking for one, with a very judgy cat." },
    { img: "c7", times: 9, title: "My $3 café breakfast, made at home." },
    { img: "c13", times: 14, title: "The grocery run I do before work." },
  ],
  remix: {
    source: "I fed four people for a week on $40. Here is every receipt.",
    views: "154K",
    beats: ["The receipt", "The $40 rule", "One shop", "Five dinners"],
    length: "1:00",
    script: [
      { at: "0:03", line: "My flatmates are nursing students. They think food is optional. I am not. So I went to the store with forty dollars in cash and a list that doesn’t include joy." },
      { at: "0:15", line: "Most people buy chicken. Chicken costs money. I bought lentils. Two kilos. And rice. And eggs. That is it. It is not exciting. It is fuel." },
      { at: "0:40", line: "We ate. We lived. The math works. You can do this if you stop buying snacks." },
      { at: "0:50", line: "Comment your weekly grocery budget. I will tell you if it is realistic." },
    ],
  },
};
