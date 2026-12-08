/**
 * Creators printing views by remixing what already went viral (remixers.tsx; owner 2026-12-08: "showing users that
 * remixing viral videos is working for all kind of creators", VolumeReel's "Viral post | remake" pair). Real, public
 * TikTok posts; nothing here is from Attila's library, and nobody here is shown as a user of Attila.
 *
 * Every pair was verified on REMIXERS_CHECKED (research notes in PR #697): the original is a creator's own public
 * post (never a film or TV clip), and the remix is tied to it by the remix's own caption, the same sound, or a
 * published source (Know Your Meme, Wikipedia's "TikTok food trends"). Plays and followers are as each post's and
 * profile's own page showed them that day. The clips are each post's first 6 s, muted, 288 x 512 H.264, downloaded
 * with yt-dlp (owner's call, 2026-12-08), each with its own first frame as its still (public/landing/remix/).
 *
 * Owner's pick of creators, 2026-12-08: Kallaway (builds a competing product) and Khaby Lame (a celebrity under large
 * commercial deals) are left out; Mino Lee is out until a remix of his can be tied to a creator's original.
 * Handles are read from the links (ledger-data.ts handleOf), never typed. Replace a pair whose post is taken down.
 */
export type RemixClip = { video: string; img: string; plays: number; url: string };
export type Remixer = {
  id: string;
  name: string;
  /** their followers on TikTok, as their profile showed them */
  followers: number;
  /** the viral post they remade, and their remake */
  original: RemixClip;
  remix: RemixClip;
};

export const REMIXERS_CHECKED = "Dec 8, 2026";

/** Most followers first. */
export const REMIXERS: readonly Remixer[] = [
  {
    id: "nick",
    name: "Nick DiGiovanni",
    followers: 13_869_606,
    // Wikipedia ("TikTok food trends"): Nature's cereal was "developed by user @natures_food"; his post is #naturescereal
    original: { video: "/landing/remix/nd-o.mp4", img: "/landing/remix/nd-o.webp", plays: 6_800_000, url: "https://www.tiktok.com/@natures_food/video/6929500709754834181" },
    remix: { video: "/landing/remix/nd-r.mp4", img: "/landing/remix/nd-r.webp", plays: 19_700_000, url: "https://www.tiktok.com/@nick.digiovanni/video/6940344125128543494" },
  },
  {
    id: "dude-dans",
    name: "Dude Dans",
    followers: 2_647_283,
    // his caption: "Make sure to watch the original: @drawzillazzz"; the same sound; Know Your Meme names the original
    original: { video: "/landing/remix/dd-o.mp4", img: "/landing/remix/dd-o.webp", plays: 97_900_000, url: "https://www.tiktok.com/@drawzillazzz/video/7185628929871433006" },
    remix: { video: "/landing/remix/dd-r.mp4", img: "/landing/remix/dd-r.webp", plays: 52_200_000, url: "https://www.tiktok.com/@dude.dans_/video/7188900849509502254" },
  },
  {
    id: "eitan",
    name: "Eitan Bernath",
    followers: 2_328_185,
    // his caption: "(INSPO: @mattadlard)"; the same sound
    original: { video: "/landing/remix/eb-o.mp4", img: "/landing/remix/eb-o.webp", plays: 12_200_000, url: "https://www.tiktok.com/@mattadlard/video/6807475044055256325" },
    remix: { video: "/landing/remix/eb-r.mp4", img: "/landing/remix/eb-r.webp", plays: 2_300_000, url: "https://www.tiktok.com/@eitan/video/6844634295462595845" },
  },
  {
    id: "feel-good-foodie",
    name: "Feel Good Foodie",
    followers: 2_129_193,
    // her caption names @emilymariko's #salmonrice; Know Your Meme embeds this exact video as the origin
    original: { video: "/landing/remix/fg-o.mp4", img: "/landing/remix/fg-o.webp", plays: 85_700_000, url: "https://www.tiktok.com/@emilymariko/video/7010506729012219141" },
    remix: { video: "/landing/remix/fg-r.mp4", img: "/landing/remix/fg-r.webp", plays: 14_300_000, url: "https://www.tiktok.com/@feelgoodfoodie/video/7013438309657513221" },
  },
];
