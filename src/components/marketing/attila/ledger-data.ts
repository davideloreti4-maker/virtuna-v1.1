/**
 * Real posts from the outlier library, for the landing's ledger (ledger.tsx).
 *
 * Every row is a public TikTok post from `outlier_teardowns` (source_pool 'scraped', baseline 'vs followers'): how it
 * opens, the creator's followers and the post's views as they were counted on `LEDGER_COUNTED`, and the post itself.
 * The multiple shown is views ÷ followers, worked out on the page from these two numbers, never typed.
 *
 * Rules: real rows only, numbers as counted (never rounded up), no creator's name or handle in the page's words (the
 * link is the source), and nobody is shown as a user of Attila. Replace a row whose post is taken down.
 * One exception, by owner ruling 2026-12-07: the hero's line under the headline names `LEDGER[0]`'s handle (handleOf),
 * read from its link, never typed. The ledger section itself still names nobody, and the hero never presents that
 * creator as a user of Attila.
 */
export type LedgerRow = { hook: string; followers: number; views: number; url: string };

export const LEDGER_COUNTED = "Nov 24, 2026";

/** Ordered by views per follower, highest first. The first row's two numbers are the section's headline. */
export const LEDGER: readonly LedgerRow[] = [
  { hook: "How did I not know this existed?", followers: 767, views: 3_800_000, url: "https://www.tiktok.com/@paula.eatss/video/7696061059580300552" },
  { hook: "Why am I just now finding this?", followers: 58, views: 80_200, url: "https://www.tiktok.com/@jon.adar/video/7680693853606743310" },
  { hook: "Most people run their easy runs way too fast, and it’s quietly wrecking their progress.", followers: 409, views: 56_500, url: "https://www.tiktok.com/@t0mmybuvac/video/7649289746031676692" },
  { hook: "99% of smart people know these life hacks. How many did you know?", followers: 104_300, views: 4_800_000, url: "https://www.tiktok.com/@issac.logan/video/7678347984651799838" },
  { hook: "I refuse to buy a meal deal, so here’s a full day of uni food for under £3…", followers: 21_300, views: 853_800, url: "https://www.tiktok.com/@bellas.archives_/video/7685800439928999201" },
  { hook: "A single balcony can grow more food than most people realize.", followers: 820, views: 12_700, url: "https://www.tiktok.com/@plantcartel/video/7645403946671934751" },
  { hook: "Here’s my week of meal preps for four shifts at the hospital.", followers: 31_700, views: 347_900, url: "https://www.tiktok.com/@kikisamsel/video/7680657948288339213" },
  { hook: "You want a raise? Never walk in and ask for a raise. Ask this question instead.", followers: 86_300, views: 776_200, url: "https://www.tiktok.com/@nickjayala/video/7672818534749179167" },
];

/** The post's creator as "@handle": the link's first path segment (https://www.tiktok.com/@paula.eatss/video/… → "@paula.eatss"). */
export const handleOf = (row: Pick<LedgerRow, "url">): string => `@${new URL(row.url).pathname.split("/")[1]!.replace(/^@/, "")}`;

/** Views per follower, rounded down. */
export const timesOf = (row: LedgerRow) => Math.floor(row.views / row.followers);

/** The smallest account in the ledger: the answer to "my account is small". */
export const SMALLEST: LedgerRow = LEDGER.reduce((a, b) => (b.followers < a.followers ? b : a));
