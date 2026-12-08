/**
 * Real posts from the library, for the moving strip under the hero's button (formats.tsx; owner 2026-12-08: "a
 * carousel of viral videos with @ and views", then "bigger and moving + videos autoplaying").
 *
 * Every row is a public TikTok post from `outlier_teardowns` (source_pool 'scraped', status 'extracted'; the curated
 * pool was seeded from another product's corpus and is never shown), its views as counted on COVERS_COUNTED. Every post
 * here has at least a million views.
 *
 * `video`: the post's first 6 s, muted, 288 x 512 H.264 (public/landing/fv<n>.mp4, downloaded from the post with
 * yt-dlp on 2026-12-08, owner's call); `img` is that clip's first frame, so the still and the clip match. A post
 * TikTok would not serve (f6: "IP blocked") keeps its cover from our `covers` bucket and no clip.
 *
 * Rules as ledger-data.ts: real rows only, numbers as counted (shown rounded down), the creator's @ read from the post's
 * link (handleOf), never typed, beside the post it came from. Replace a row whose post is taken down.
 */
export type CoverRow = { img: string; video?: string; views: number; url: string };

export const COVERS_COUNTED = "Dec 7, 2026";

/** Most views first. */
export const COVERS: readonly CoverRow[] = [
  { img: "/landing/fv1.webp", video: "/landing/fv1.mp4", views: 11_700_000, url: "https://www.tiktok.com/@ketterl.goodrow/video/7707971933253553422" },
  { img: "/landing/fv2.webp", video: "/landing/fv2.mp4", views: 6_200_000, url: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047" },
  { img: "/landing/fv3.webp", video: "/landing/fv3.mp4", views: 4_800_000, url: "https://www.tiktok.com/@issac.logan/video/7678347984651799838" },
  { img: "/landing/fv4.webp", video: "/landing/fv4.mp4", views: 3_800_000, url: "https://www.tiktok.com/@paula.eatss/video/7696061059580300552" },
  { img: "/landing/fv5.webp", video: "/landing/fv5.mp4", views: 3_600_000, url: "https://www.tiktok.com/@whatif.sim/video/7696096160829771021" },
  { img: "/landing/f6.webp", views: 2_900_000, url: "https://www.tiktok.com/@eviltrophull/video/7656777630036921620" },
];
