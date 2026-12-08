/**
 * The formats creators are printing views with (printing.tsx; owner 2026-12-08: VolumeReel's "Apps are printing views
 * with reactions", built from our own numbers). Real data, not proof: drawn everywhere, production included.
 *
 * Counted on PRINTING_COUNTED from the library's scraped pool, the same pool as the hero's strip (the curated pool was
 * seeded from another product's corpus and is never shown):
 *
 *   select format, count(*), sum(views) from outlier_teardowns
 *   where source_pool = 'scraped' and status = 'extracted' group by format order by count(*) desc;
 *
 * The four largest formats, each with its posts and their views summed. `top` is three of the format's best posts,
 * skipping the six already in the hero's strip (cover-row-data.ts), so the page never shows a post twice; its cover is
 * from our own `covers` bucket (covers/corpus/tiktok/<id>), cropped 9:16 to 224 x 398 in public/landing/fmt/. The
 * creator's @ is read from the post's link (ledger-data.ts handleOf), never typed. Replace a row whose post is taken
 * down; re-count all four when the pool grows.
 */
export type FormatPost = { img: string; views: number; url: string };
export type FormatRow = {
  id: string;
  /** what a visitor calls it, plural: "Tutorials" */
  name: string;
  /** the format's posts in the pool, and their views summed */
  posts: number;
  views: number;
  top: readonly FormatPost[];
};

export const PRINTING_COUNTED = "Dec 8, 2026";

/** Most posts first. */
export const FORMATS: readonly FormatRow[] = [
  {
    id: "tutorial",
    name: "Tutorials",
    posts: 21,
    views: 27_239_524,
    top: [
      { img: "/landing/fmt/t1.webp", views: 2_700_000, url: "https://www.tiktok.com/@natandrus/video/7700644237926272286" },
      { img: "/landing/fmt/t2.webp", views: 1_400_000, url: "https://www.tiktok.com/@organic_arc/video/7684041161165606175" },
      { img: "/landing/fmt/t3.webp", views: 1_100_000, url: "https://www.tiktok.com/@m_gilbertson/video/7685065513050967327" },
    ],
  },
  {
    id: "listicle",
    name: "Listicles",
    posts: 13,
    views: 9_767_262,
    top: [
      { img: "/landing/fmt/l1.webp", views: 2_500_000, url: "https://www.tiktok.com/@ryannordheimer/video/7711386562197474591" },
      { img: "/landing/fmt/l2.webp", views: 1_500_000, url: "https://www.tiktok.com/@naniamma.says/video/7693525116340276494" },
      { img: "/landing/fmt/l3.webp", views: 351_500, url: "https://www.tiktok.com/@belloso.fam/video/7662562533244521742" },
    ],
  },
  {
    id: "problem-solution",
    name: "Problem → solution",
    posts: 8,
    views: 4_351_337,
    top: [
      { img: "/landing/fmt/p1.webp", views: 3_000_000, url: "https://www.tiktok.com/@cookingwlil/video/7690151817296104734" },
      { img: "/landing/fmt/p2.webp", views: 776_200, url: "https://www.tiktok.com/@nickjayala/video/7672818534749179167" },
      { img: "/landing/fmt/p3.webp", views: 328_000, url: "https://www.tiktok.com/@dynaclenuar/video/7692610982505499924" },
    ],
  },
  {
    id: "skit",
    name: "Skits",
    posts: 6,
    views: 3_679_141,
    top: [
      { img: "/landing/fmt/s1.webp", views: 2_300_000, url: "https://www.tiktok.com/@kaneratan/video/7679876359862144287" },
      { img: "/landing/fmt/s2.webp", views: 598_500, url: "https://www.tiktok.com/@caughtinchaos1/video/7694781145728159007" },
      { img: "/landing/fmt/s3.webp", views: 470_300, url: "https://www.tiktok.com/@prankking129/video/7688372988063829278" },
    ],
  },
];
