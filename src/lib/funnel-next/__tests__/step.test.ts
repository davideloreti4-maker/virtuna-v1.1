import { describe, expect, it } from "vitest";
import { CLOCK_SKEW_MS, PAID_GRACE_MS, RESUME_BUILD_MS, RESUME_TEST_MS, funnelAudienceOf, funnelStep, type FunnelFacts } from "../step";

const NOW = 1_765_100_000_000;
const fresh: FunnelFacts = {
  anonymous: true,
  hasPlan: false,
  audience: null,
  latestResult: null,
  freeBuild: "free",
  answers: { handle: "nia.tests", platform: "tiktok" },
  returned: null,
  now: NOW,
};
const at = (f: Partial<FunnelFacts>) => funnelStep({ ...fresh, ...f }).stage;
const asked = { handle: "nia.tests", platform: "tiktok" as const, isOwn: true, lens: "grow" as const };
const built = { id: "aud-1", createdAt: NOW - 1_000 };

describe("funnelStep: before paying", () => {
  it("no handle typed on the landing: no cards", () => {
    expect(at({ answers: {} })).toBe("none");
  });
  it("asks is-it-you, then the goal; a build runs only after both", () => {
    expect(at({})).toBe("is-it-you");
    expect(at({ answers: { ...asked, lens: undefined } })).toBe("lens");
    expect(at({ answers: { ...asked, buildStartedAt: NOW - 5_000 } })).toBe("building");
  });
  it("a build left longer than it can run, with no audience, failed", () => {
    expect(at({ answers: { ...asked, buildStartedAt: NOW - RESUME_BUILD_MS } })).toBe("build-failed");
    expect(at({ answers: asked })).toBe("build-failed");
  });
  it("an unreadable own handle shows its card (the free build is still theirs)", () => {
    expect(at({ answers: { ...asked, unreadable: true, buildStartedAt: NOW - 5_000 } })).toBe("unreadable");
  });
  it("over the free builds: the pay-first card after cards 2 and 3", () => {
    expect(at({ freeBuild: "pay-first", answers: { ...asked, lens: undefined } })).toBe("lens");
    expect(at({ freeBuild: "pay-first", answers: asked })).toBe("pay-first");
  });
  it("the audience made: the locked reveal", () => {
    const view = funnelStep({ ...fresh, audience: built, answers: { ...asked, buildStartedAt: NOW - 90_000 } });
    expect(view).toEqual({ stage: "reveal", notice: null, audienceId: "aud-1", resultId: null });
  });
  it("Whop failed or canceled: the reveal with one sentence; no notice without a return", () => {
    const f = { ...fresh, audience: built, answers: { ...asked, buildStartedAt: NOW - 90_000 } };
    expect(funnelStep({ ...f, returned: "failed" }).notice).toBe("payment-failed");
    expect(funnelStep({ ...f, returned: "canceled" }).notice).toBe("payment-failed");
    expect(funnelStep(f).notice).toBeNull();
  });
});

describe("funnelStep: after paying", () => {
  const ready = { ...fresh, audience: built, answers: { ...asked, buildStartedAt: NOW - 90_000 } };
  it("paid but the plan has not landed: unlocking (a succeeded return or a kept paidAt, not the price again)", () => {
    expect(funnelStep({ ...ready, returned: "succeeded" }).stage).toBe("unlocking");
    expect(funnelStep({ ...ready, answers: { ...ready.answers, paidAt: NOW - 1_000 } }).stage).toBe("unlocking");
  });
  it("without a plan a kept paidAt counts only within the grace (a slow webhook); after it the price shows again", () => {
    expect(PAID_GRACE_MS).toBe(30 * 60_000);
    const revealed = { ...ready, answers: { ...ready.answers, paidAt: NOW - 10 * 60_000 } };
    expect(funnelStep(revealed).stage).toBe("unlocking");
    expect(funnelStep({ ...revealed, answers: { ...revealed.answers, paidAt: NOW - 40 * 60_000 } }).stage).toBe("reveal");
    expect(funnelStep({ ...revealed, answers: { ...revealed.answers, paidAt: NOW - PAID_GRACE_MS } }).stage).toBe("reveal");
    const payFirst = { ...fresh, freeBuild: "pay-first" as const, answers: { ...asked, paidAt: NOW - 10 * 60_000 } };
    expect(funnelStep(payFirst).stage).toBe("unlocking");
    expect(funnelStep({ ...payFirst, answers: { ...payFirst.answers, paidAt: NOW - 40 * 60_000 } }).stage).toBe("pay-first");
  });
  it("with a plan an old paidAt still marks bought in this funnel (the members guard)", () => {
    const saved = { ...ready, hasPlan: true, anonymous: false, answers: { ...ready.answers, paidAt: NOW - 40 * 60_000 } };
    expect(funnelStep(saved).stage).toBe("testing");
  });
  it("an anonymous buyer saves the account before the result opens; the save opens it", () => {
    const tested = {
      ...ready, hasPlan: true, latestResult: { id: "res-1", createdAt: NOW - 1_000 },
      answers: { ...ready.answers, paidAt: NOW - 60_000, testStartedAt: NOW - 30_000 },
    };
    expect(funnelStep(tested)).toEqual({ stage: "account", notice: null, audienceId: "aud-1", resultId: "res-1" });
    expect(funnelStep({ ...tested, anonymous: false })).toEqual({ stage: "done", notice: null, audienceId: "aud-1", resultId: "res-1" });
    const creator = { ...tested, answers: { ...tested.answers, isOwn: false } };
    expect(funnelStep(creator)).toEqual({ stage: "account", notice: null, audienceId: "aud-1", resultId: "res-1" });
    expect(funnelStep({ ...creator, anonymous: false }).stage).toBe("done");
  });
  it("pay-first after paying: building with no buildStartedAt is the build to start, a set one runs, a stale one failed", () => {
    const paidAt = NOW - RESUME_BUILD_MS - 60_000;
    const payFirst = { ...fresh, anonymous: false, freeBuild: "pay-first" as const, hasPlan: true, answers: { ...asked, paidAt } };
    const started = (buildStartedAt: number) => ({ ...payFirst, answers: { ...payFirst.answers, buildStartedAt } });
    expect(funnelStep(payFirst).stage).toBe("building");
    expect(funnelStep(started(NOW - 5_000)).stage).toBe("building");
    expect(funnelStep(started(NOW - RESUME_BUILD_MS)).stage).toBe("build-failed");
    expect(funnelStep({ ...started(NOW - RESUME_BUILD_MS), anonymous: true }).stage).toBe("account");
  });
  it("pay-first after paying: a build started before the payment was a pre-payment attempt, so it starts now (never build-failed)", () => {
    const payFirst = { ...fresh, anonymous: false, freeBuild: "pay-first" as const, hasPlan: true, answers: { ...asked, paidAt: NOW - 1_000 } };
    expect(funnelStep({ ...payFirst, answers: { ...payFirst.answers, buildStartedAt: NOW - RESUME_BUILD_MS - 1 } }).stage).toBe("building");
    expect(funnelStep({ ...payFirst, answers: { ...payFirst.answers, buildStartedAt: NOW - 2_000 } }).stage).toBe("building");
  });
  it("own path: the plan landed, an anonymous buyer saves the account while the Test runs, then it runs on", () => {
    expect(funnelStep({ ...ready, hasPlan: true }).stage).toBe("account");
    const saved = { ...ready, hasPlan: true, anonymous: false, answers: { ...ready.answers, paidAt: NOW - 60_000 } };
    expect(funnelStep(saved).stage).toBe("testing");
    expect(funnelStep({ ...saved, answers: { ...saved.answers, testStartedAt: NOW - RESUME_TEST_MS } }).stage).toBe("test-failed");
  });
  it("creator path: the save first (owner ruling 2026-12-08), then the upload, then the Test", () => {
    const creator = { ...ready, hasPlan: true, answers: { ...ready.answers, isOwn: false, paidAt: NOW - 60_000 } };
    expect(funnelStep(creator).stage).toBe("account");
    const saved = { ...creator, anonymous: false };
    expect(funnelStep(saved).stage).toBe("upload");
    expect(funnelStep({ ...saved, answers: { ...saved.answers, testStartedAt: NOW - 1_000 } }).stage).toBe("testing");
  });
  it("a failure the server answered is kept: test-failed at once after the save, never before it", () => {
    const failed = { ...ready, hasPlan: true, answers: { ...ready.answers, paidAt: NOW - 60_000, testStartedAt: NOW - 1_000, testFailed: true as const } };
    expect(funnelStep(failed).stage).toBe("account");
    expect(funnelStep({ ...failed, anonymous: false }).stage).toBe("test-failed");
    // a latest post that could not be read (no Test time kept): failed too
    expect(funnelStep({ ...failed, anonymous: false, answers: { ...failed.answers, testStartedAt: undefined } }).stage).toBe("test-failed");
    // a result in wins
    expect(funnelStep({ ...failed, anonymous: false, latestResult: { id: "r", createdAt: NOW } }).stage).toBe("done");
  });
  it("a paid anonymous buyer saves first, before any card that asks something; each card shows after the save", () => {
    const buyer = { ...fresh, hasPlan: true, answers: { ...asked, paidAt: NOW - 60_000 } };
    // an unreadable paid build (pay-first: a private or missing handle)
    const unreadable = { ...buyer, answers: { ...buyer.answers, unreadable: true as const } };
    expect(funnelStep(unreadable).stage).toBe("account");
    expect(funnelStep({ ...unreadable, anonymous: false }).stage).toBe("unreadable");
    // cards 2 and 3 typed again on the landing (a new handle, no answers yet)
    const typedAgain = { ...buyer, answers: { handle: "nia.tests", platform: "tiktok" as const } };
    expect(funnelStep(typedAgain).stage).toBe("account");
    expect(funnelStep({ ...typedAgain, anonymous: false, answers: { ...typedAgain.answers, paidAt: NOW - 60_000 } }).stage).toBe("is-it-you");
    expect(funnelStep({ ...typedAgain, answers: { ...typedAgain.answers, isOwn: true } }).stage).toBe("account");
    expect(funnelStep({ ...typedAgain, anonymous: false, answers: { ...typedAgain.answers, isOwn: true, paidAt: NOW - 60_000 } }).stage).toBe("lens");
  });
  it("without a plan the cards show at once (an unpaid visitor's unreadable build, cards 2 and 3)", () => {
    expect(at({ answers: { ...asked, unreadable: true } })).toBe("unreadable");
    expect(at({ answers: { handle: "nia.tests", platform: "tiktok" } })).toBe("is-it-you");
    // paid with the plan not landed yet: the unreadable card stays (no plan to save yet)
    expect(at({ answers: { ...asked, unreadable: true, paidAt: NOW - 1_000 } })).toBe("unreadable");
  });
  it("pay-first: after paying the build runs, under the account card while anonymous", () => {
    const payFirst = { ...fresh, freeBuild: "pay-first" as const, hasPlan: true, answers: { ...asked, paidAt: NOW - 1_000 } };
    expect(funnelStep(payFirst).stage).toBe("account");
    expect(funnelStep({ ...payFirst, anonymous: false }).stage).toBe("building");
  });
  it("the first result made in this funnel ends it; an older Test does not", () => {
    const saved = { ...ready, hasPlan: true, anonymous: false, answers: { ...ready.answers, paidAt: NOW - 60_000, testStartedAt: NOW - 30_000 } };
    expect(funnelStep({ ...saved, latestResult: { id: "res-1", createdAt: NOW - 1_000 } })).toEqual({
      stage: "done", notice: null, audienceId: "aud-1", resultId: "res-1",
    });
    expect(funnelStep({ ...saved, latestResult: { id: "old", createdAt: NOW - 30_000 - CLOCK_SKEW_MS - 1 } }).stage).toBe("testing");
  });
});

describe("funnelStep: card 1, the platform (owner 2026-12-08: asked after the @, not on the landing)", () => {
  const bare = { handle: "nia.tests" };
  it("a handle kept with no platform (a bare @ on the landing): the platform card, before is-it-you", () => {
    expect(at({ answers: bare })).toBe("platform");
    expect(at({ anonymous: false, answers: bare })).toBe("platform");
  });
  it("a platform kept (answered on the card, or named by a pasted link): is-it-you", () => {
    expect(at({ answers: { ...bare, platform: "instagram" } })).toBe("is-it-you");
    expect(at({ answers: { ...bare, platform: "tiktok" } })).toBe("is-it-you");
  });
  it("Instagram not in the funnel: never asked (TikTok)", () => {
    expect(funnelStep({ ...fresh, answers: bare }, false).stage).toBe("is-it-you");
    expect(funnelStep({ ...fresh, answers: bare }, true).stage).toBe("platform");
  });
  it("a paid anonymous buyer saves first, then is asked (it asks something of them, as cards 2 and 3 do)", () => {
    const buyer = { ...fresh, hasPlan: true, answers: { ...bare, paidAt: NOW - 60_000 } };
    expect(funnelStep(buyer).stage).toBe("account");
    expect(funnelStep({ ...buyer, anonymous: false }).stage).toBe("platform");
  });
  it("asked only before card 2: answers past it with no platform go on (as TikTok), never back to the card", () => {
    expect(at({ answers: { ...bare, isOwn: true } })).toBe("lens");
    expect(at({ answers: { ...bare, isOwn: true, lens: "grow", buildStartedAt: NOW - 5_000 } })).toBe("building");
    expect(at({ audience: built, answers: { ...bare, isOwn: true, lens: "grow", buildStartedAt: NOW - 90_000 } })).toBe("reveal");
  });
});

describe("funnelStep: who never sees cards", () => {
  it("a member with a plan who did not pay in this funnel", () => {
    expect(at({ anonymous: false, hasPlan: true, answers: asked })).toBe("none");
  });
  it("a signed-in visitor without a plan gets the cards", () => {
    expect(at({ anonymous: false })).toBe("is-it-you");
  });
});

describe("funnelAudienceOf", () => {
  it("the id the build's done frame named here wins", () => {
    expect(funnelAudienceOf({ audience: null, answers: { audienceId: "aud-9" } })).toBe("aud-9");
  });
  it("else the newest own audience made after this browser started the build (with clock slack)", () => {
    const answers = { buildStartedAt: NOW };
    expect(funnelAudienceOf({ audience: { id: "a", createdAt: NOW - CLOCK_SKEW_MS + 1 }, answers })).toBe("a");
    expect(funnelAudienceOf({ audience: { id: "a", createdAt: NOW - CLOCK_SKEW_MS - 1 }, answers })).toBeNull();
    expect(funnelAudienceOf({ audience: { id: "a", createdAt: NOW }, answers: {} })).toBeNull();
  });
});
