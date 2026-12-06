import type { Archetype } from "@/lib/engine/wave3/persona-registry";

/**
 * What the new look calls the ten viewer groups (spec 2026-12-04-audience-group-names). Plain words creators use
 * about their audience, true on TikTok and Instagram alike, in sentence case as written. Three kinds of thing:
 * how a viewer knows the creator (Loyal followers, From other niches), what they do with a video (Fast scrollers,
 * Silent viewers, Commenters, Savers, Sharers), and why they are here (Searchers, Shoppers, Niche experts).
 *
 * The new look only: with the flag off the app keeps `ARCHETYPE_DISPLAY_NAME` (archetype-names.ts). A name never
 * reaches the model (F7). A `Record` over `Archetype`: an archetype without a name here is a type error.
 */
export const GROUP_NAME: Record<Archetype, string> = {
  high_engager: "Commenters",
  saver: "Savers",
  lurker: "Silent viewers",
  sharer: "Sharers",
  tough_crowd: "Fast scrollers",
  purposeful_viewer: "Searchers",
  niche_deep_buyer: "Shoppers",
  niche_deep_scout: "Niche experts",
  loyalist: "Loyal followers",
  cross_niche_curiosity: "From other niches",
};
