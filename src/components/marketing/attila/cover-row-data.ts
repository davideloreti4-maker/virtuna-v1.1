/**
 * Real posts from the library, for the hero's covers row (hero.tsx), as VolumeReel shows a row of app icons.
 *
 * Every row is a public TikTok post from `outlier_teardowns` (source_pool 'scraped', status 'extracted'; the curated
 * pool was seeded from another product's corpus and is never shown), its cover from our own `covers` bucket
 * (covers/corpus/tiktok/<id>.jpg) cropped square to public/landing/r<n>.webp, and its views as counted on
 * COVERS_COUNTED. Every post here has at least a million views: the row's words say "millions".
 *
 * Rules as ledger-data.ts: real rows only, numbers as counted, no creator's name or handle in the page's words (the
 * URL is the source), and nobody is shown as a user of Attila. Replace a row whose post is taken down.
 */
export type CoverRow = { img: string; views: number; url: string };

export const COVERS_COUNTED = "Dec 7, 2026";

/** Most views first. */
export const COVERS: readonly CoverRow[] = [
  { img: "/landing/r1.webp", views: 11_700_000, url: "https://www.tiktok.com/@ketterl.goodrow/video/7707971933253553422" },
  { img: "/landing/r2.webp", views: 6_200_000, url: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047" },
  { img: "/landing/r3.webp", views: 4_800_000, url: "https://www.tiktok.com/@issac.logan/video/7678347984651799838" },
  { img: "/landing/r4.webp", views: 3_800_000, url: "https://www.tiktok.com/@paula.eatss/video/7696061059580300552" },
  { img: "/landing/r5.webp", views: 3_600_000, url: "https://www.tiktok.com/@whatif.sim/video/7696096160829771021" },
  { img: "/landing/r6.webp", views: 2_900_000, url: "https://www.tiktok.com/@eviltrophull/video/7656777630036921620" },
];
