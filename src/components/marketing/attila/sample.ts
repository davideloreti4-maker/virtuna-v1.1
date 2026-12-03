/**
 * The example account the landing shows: one creator, one 29-second video, and the numbers the app's
 * own result page shows for it. The hero film and the platform panels all read from here, so they
 * always tell the same story: 1,000 viewers, four groups gone by 0:03, Sharers by 0:07, Scouts by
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
};

export const SAMPLE: Sample = {
  creator: { name: "Nia Carter", handle: "@niacooks", niche: "meal prep for students" },
  clipSeconds: 29,
  curve: [
    1, 1, 0.99, 0.67, 0.625, 0.595, 0.57, 0.55, 0.535, 0.522, 0.512, 0.503, 0.495, 0.487, 0.48,
    0.474, 0.469, 0.465, 0.462, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46, 0.46,
  ],
  groups: [
    { name: "Regulars", share: 16, stays: 64, quote: "I make whatever she posts on Sunday for the whole week.", staysFor: "A whole week planned from one shop.", scrollsWhen: "It is one recipe with no plan around it.", goneBy: null },
    { name: "Quiet watchers", share: 14, stays: 38, quote: "If the food looks good, I’ll watch it for 10 seconds.", staysFor: "Food that looks good on a small budget.", scrollsWhen: "The middle drags.", goneBy: null },
    { name: "Commenters", share: 12, stays: 45, quote: "Where do you shop? Nothing is that cheap near me!", staysFor: "A price they can argue with.", scrollsWhen: "There is nothing to answer.", goneBy: null },
    { name: "Sharers", share: 12, stays: 33, quote: "I send it to my flatmates when the price is right.", staysFor: "A total they can send to a friend.", scrollsWhen: "The price comes late.", goneBy: 7 },
    { name: "Tough crowd", share: 9, stays: 6, quote: "Show me the food in the first second or I’m gone.", staysFor: "A finished plate in the first frame.", scrollsWhen: "Anyone says hello first.", goneBy: 3 },
    { name: "Savers", share: 9, stays: 41, quote: "Saving this so I can copy the shopping list.", staysFor: "Exact amounts and the full list.", scrollsWhen: "The list is not on screen.", goneBy: 3 },
    { name: "Passers-by", share: 8, stays: 4, quote: "I only stop if something grabs me right away.", staysFor: "Movement and a number in the first second.", scrollsWhen: "The first second is a face talking.", goneBy: 3 },
    { name: "Purposeful viewers", share: 7, stays: 35, quote: "I came for the recipe, not the intro.", staysFor: "Steps and quantities, fast.", scrollsWhen: "The story comes before the recipe.", goneBy: 3 },
    { name: "Deep fans", share: 4, stays: 78, quote: "I’ve cooked every week she has posted.", staysFor: "Anything she makes.", scrollsWhen: "Almost never.", goneBy: null },
    { name: "Scouts", share: 9, stays: 17, quote: "I’m looking for ideas for my own videos.", staysFor: "A format they can borrow.", scrollsWhen: "They have the idea and the rest is detail.", goneBy: 17 },
  ],
  hooks: [
    { text: "$40. Four people. One week. I didn’t lose my mind.", score: 64 },
    { text: "If you can’t make this in under 5 minutes, you’re doing it wrong.", score: 52 },
    { text: "POV: You just realized meal prep is basically just organized leftovers.", score: 41 },
    { text: "Stop eating sad desk salad. This is a crime against humanity.", score: 38 },
    { text: "I tried to cook a gourmet meal using only a kettle.", score: 33 },
  ],
  film: { typed: "my last video", ask: "Fix the first 3 seconds" },
};
