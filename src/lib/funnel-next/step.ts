/** Which card the funnel shows (spec §1). Pure: facts in, one card out. */
export type FunnelPlatform = "tiktok" | "instagram";
export interface FunnelAnswers {
  platform?: FunnelPlatform;
  niche?: string;
  feedSeen?: true;
  /** When card 8 started the audience build (ms since epoch): a return mid-build waits instead of asking again. */
  buildStartedAt?: number;
  /** Set when Whop returned `status=succeeded` (ms since epoch): the price is never shown twice, even before the webhook lands. Grants nothing: the plan itself is granted on the server. */
  paidAt?: number;
}
export type WhopStatus = "succeeded" | "failed" | "canceled";

export interface FunnelFacts {
  anonymous: boolean;
  /** A paid plan or a running trial on this user. */
  hasPlan: boolean;
  /** Any audience of their own (built or copied). */
  hasAudience: boolean;
  firstResultId: string | null;
  /** The address carried `?funnel=` (the landing button or Whop's return). */
  entered: boolean;
  answers: FunnelAnswers;
  /** Whop's `status` on the return address, read once. */
  returned: WhopStatus | null;
}

export type FunnelCard = "platform" | "niche" | "feed" | "teaser" | "account" | "handle" | "result" | "none";
export interface FunnelView {
  card: FunnelCard;
  notice: "payment-failed" | null;
}

const NONE: FunnelView = { card: "none", notice: null };

export function funnelStep(f: FunnelFacts): FunnelView {
  const started = f.anonymous || f.answers.niche !== undefined;
  if (!started && !f.entered) return NONE;
  if (f.firstResultId) return NONE;
  // A member who did not come through the funnel never gets its cards.
  if (!f.anonymous && f.hasPlan && f.answers.niche === undefined) return NONE;

  if (f.hasPlan || f.returned === "succeeded" || f.answers.paidAt !== undefined) {
    if (f.anonymous) return { card: "account", notice: null };
    if (!f.hasAudience) return { card: "handle", notice: null };
    return { card: "result", notice: null };
  }

  const notice = f.returned === "failed" || f.returned === "canceled" ? "payment-failed" : null;
  if (!f.answers.platform) return { card: "platform", notice };
  if (!f.answers.niche) return { card: "niche", notice };
  if (!f.answers.feedSeen) return { card: "feed", notice };
  return { card: "teaser", notice };
}
