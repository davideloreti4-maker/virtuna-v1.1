import { describe, expect, it } from "vitest";
import { CLOCK_SKEW_MS, RESUME_BUILD_MS, RESUME_TEST_MS, funnelAudienceOf, funnelStep, type FunnelFacts } from "../step";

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
  it("paid but the plan has not landed: unlocking (a succeeded return or a kept paidAt, never the price again)", () => {
    expect(funnelStep({ ...ready, returned: "succeeded" }).stage).toBe("unlocking");
    expect(funnelStep({ ...ready, answers: { ...ready.answers, paidAt: NOW - 1_000 } }).stage).toBe("unlocking");
  });
  it("own path: the plan landed, an anonymous buyer saves the account while the Test runs, then it runs on", () => {
    expect(funnelStep({ ...ready, hasPlan: true }).stage).toBe("account");
    const saved = { ...ready, hasPlan: true, anonymous: false, answers: { ...ready.answers, paidAt: NOW - 60_000 } };
    expect(funnelStep(saved).stage).toBe("testing");
    expect(funnelStep({ ...saved, answers: { ...saved.answers, testStartedAt: NOW - RESUME_TEST_MS } }).stage).toBe("test-failed");
  });
  it("creator path: upload first, then the account", () => {
    const creator = { ...ready, hasPlan: true, answers: { ...ready.answers, isOwn: false } };
    expect(funnelStep(creator).stage).toBe("upload");
    expect(funnelStep({ ...creator, answers: { ...creator.answers, testStartedAt: NOW - 1_000 } }).stage).toBe("account");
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
