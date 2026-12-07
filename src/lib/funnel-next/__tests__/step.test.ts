import { describe, expect, it } from "vitest";
import { funnelStep, type FunnelFacts } from "../step";

const fresh: FunnelFacts = {
  anonymous: true,
  hasPlan: false,
  hasAudience: false,
  firstResultId: null,
  entered: true,
  answers: {},
  returned: null,
};
const card = (f: Partial<FunnelFacts>) => funnelStep({ ...fresh, ...f }).card;

describe("funnelStep: before paying", () => {
  it("asks platform, then niche, then shows the feed, then the teaser", () => {
    expect(card({})).toBe("platform");
    expect(card({ answers: { platform: "tiktok" } })).toBe("niche");
    expect(card({ answers: { platform: "tiktok", niche: "comedy" } })).toBe("feed");
    expect(card({ answers: { platform: "tiktok", niche: "comedy", feedSeen: true } })).toBe("teaser");
  });
  it("a failed or cancelled payment returns to the teaser with a notice", () => {
    const done = { platform: "tiktok" as const, niche: "comedy", feedSeen: true as const };
    expect(funnelStep({ ...fresh, answers: done, returned: "failed" })).toEqual({ card: "teaser", notice: "payment-failed" });
    expect(funnelStep({ ...fresh, answers: done, returned: "canceled" })).toEqual({ card: "teaser", notice: "payment-failed" });
  });
});

describe("funnelStep: after paying", () => {
  it("an anonymous buyer saves the account first, even before the webhook lands", () => {
    expect(card({ hasPlan: true })).toBe("account");
    expect(card({ returned: "succeeded" })).toBe("account");
  });
  it("a saved buyer gives the handle, then the first Test runs", () => {
    const started = { answers: { platform: "tiktok" as const, niche: "comedy", feedSeen: true as const } };
    expect(card({ ...started, anonymous: false, hasPlan: true })).toBe("handle");
    expect(card({ ...started, anonymous: false, hasPlan: true, hasAudience: true })).toBe("result");
    expect(card({ ...started, anonymous: false, hasPlan: true, hasAudience: true, firstResultId: "abc" })).toBe("none");
  });
  it("a reload after a successful return, before the webhook: still not the teaser", () => {
    const paid = { platform: "tiktok" as const, niche: "comedy", feedSeen: true as const, paidAt: 1 };
    expect(card({ answers: paid, hasPlan: false, returned: null })).toBe("account");
    expect(card({ answers: paid, hasPlan: false, returned: null, anonymous: false })).toBe("handle");
  });
});

describe("funnelStep: who never sees cards", () => {
  it("a signed-in visitor who never started the funnel", () => {
    expect(card({ anonymous: false, entered: false })).toBe("none");
  });
  it("a signed-in visitor with a plan who did not come through the funnel", () => {
    expect(card({ anonymous: false, hasPlan: true, entered: true })).toBe("none");
  });
  it("anyone whose first result exists", () => {
    expect(card({ firstResultId: "abc" })).toBe("none");
  });
});
