/**
 * The landing's proof: creators' results, the founder's own, and a rating.
 *
 * ONLY REAL ENTRIES REACH VISITORS. Every list below starts as open slots (`SLOT`): the layout is built and waiting,
 * and a slot is drawn only in a preview build (`NEXT_PUBLIC_PROOF_PREVIEW=true`), as a visibly empty card that says
 * what goes in it. Production draws the real entries and nothing else; a block with no real entry is not on the page.
 * So this file can merge at any time, and a result, a quote or a rating appears the day it is typed in here.
 *
 * To fill one: replace a `SLOT` with the entry. Real people only, with their permission, numbers as their own analytics
 * show them (say the usual result beside the best one), and a `url` a visitor can open to check. A rating needs its
 * source. Nothing here is ever invented, rounded up or borrowed from another product.
 */
export const SLOT = { slot: true } as const;
export type Slot = typeof SLOT;

/** A creator's result: where their videos were, where they got to, in how long, and what they say about it. */
export type ProofEntry = {
  name: string;
  handle: string;
  platform: "TikTok" | "Instagram";
  quote: string;
  /** "200" → "2.1M", and what is counted ("views a video") */
  before: string;
  after: string;
  measure: string;
  photo: string;
  /** "in 60 days" */
  span?: string;
  /** "184K followers" */
  followers?: string;
  /** the account or the post, so the result can be checked */
  url?: string;
};

/** The founder: who built it, in their own words, with the numbers from their own accounts and businesses. */
export type FounderEntry = {
  name: string;
  role: string;
  photo: string;
  lines: readonly string[];
  stats: readonly { figure: string; label: string }[];
  url?: string;
};

/** A rating, from where it can be read: "4.9", "1,240", "Trustpilot", the page it is on. */
export type RatingEntry = { score: string; count: string; source: string; url: string };

/** How many creators use it, as the accounts table counts them, with a few of their faces (with permission). */
export type CrowdEntry = { count: string; faces: readonly string[] };

/**
 * A receipt: a creator's own screenshot (their analytics, a message they sent), unedited, under the result it shows
 * in a few words ("First 1M views"). `who` is their handle and `url` the post or account, so it can be checked.
 */
export type ReceiptEntry = { label: string; image: string; alt: string; who?: string; url?: string };

export const PROOF: readonly (ProofEntry | Slot)[] = [SLOT, SLOT, SLOT, SLOT, SLOT, SLOT];
export const FOUNDER: FounderEntry | Slot = SLOT;
export const RATING: RatingEntry | Slot = SLOT;
export const CROWD: CrowdEntry | Slot = SLOT;
export const RECEIPTS: readonly (ReceiptEntry | Slot)[] = [SLOT, SLOT, SLOT, SLOT, SLOT, SLOT];

export const isSlot = (x: unknown): x is Slot => typeof x === "object" && x !== null && "slot" in x;

/** True where open slots are drawn: a preview build only. Unset in production, so visitors never see a slot. */
export const PROOF_PREVIEW = process.env.NEXT_PUBLIC_PROOF_PREVIEW === "true";

/** What is drawn from a list: its real entries, and in a preview its open slots too. */
export function drawn<T>(list: readonly (T | Slot)[], preview: boolean = PROOF_PREVIEW): readonly (T | Slot)[] {
  return preview ? list : list.filter((x) => !isSlot(x));
}
