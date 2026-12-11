/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";

/**
 * The reveal and what follows the payment (spec 2026-12-07 handle-first, §1 screen 5, §3 "Slow webhook"). The audience
 * page is stood in for by the `render` prop (its own locked drawing is tested in audience-screen.test.tsx). Faked at
 * the edges only: Whop's checkout, Next's router and the network (`fetch`: the facts' route, the plan's route
 * `/api/subscription`, the build). The kept answers, `funnelStep`, Whop's return, the 25 s plan poll (`waitForPlan`)
 * and the cards run.
 */
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/app/checkout-modal", () => ({
  CheckoutModal: (p: { open: boolean; returnUrl?: string; funnelAudienceId?: string; onClose(): void; onComplete(): void }) =>
    p.open ? (
      <div role="dialog" aria-label="checkout" data-return={p.returnUrl} data-audience={p.funnelAudienceId}>
        <button onClick={p.onClose}>close checkout</button>
        <button onClick={p.onComplete}>pay inside</button>
      </div>
    ) : null,
}));

import type { PageLock } from "@/components/audience-next/locked-card";
import { lockedAction, payFirstAction } from "@/lib/funnel-next/actions";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { PLAN_WAIT } from "@/lib/paywall/open";
import { QUIET_MS, UnlockingCard } from "../cards/unlocking-card";
import { FunnelFlow, type FunnelPlace } from "../funnel-flow";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const W = FUNNEL_WORDS;
const FACTS: ServerFacts = { userId: USER, anonymous: true, hasPlan: false, audience: { id: AUD, createdAt: Date.now() }, latestResult: null, freeBuild: "free" };
const page = (lock: PageLock | null) =>
  lock === "pending" ? (
    <p>the audience, locked, no card yet</p>
  ) : lock ? (
    <div>
      {lock.notice && <p>{lock.notice}</p>}
      <button onClick={lock.onUnlock}>{lock.action}</button>
    </div>
  ) : (
    <p>the audience, unlocked</p>
  );
const place: FunnelPlace = { kind: "audience", audienceId: AUD, isOwn: true, render: page };
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!);
const keep = (answers: Record<string, unknown>) => localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(answers));

/** The facts' route's answer, and the plan's (`GET /api/subscription`: a trial once the webhook landed). */
let state: ServerFacts;
let planOn: boolean;
let stateReads: number;
let planReads: number;
let tests: number;
const LATEST = "https://www.tiktok.com/@nia.tests/video/7310000000000000000";
const THREAD = "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const posted: unknown[] = [];

beforeEach(() => {
  state = FACTS;
  planOn = false;
  stateReads = 0;
  planReads = 0;
  tests = 0;
  posted.length = 0;
  localStorage.clear();
  keep({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow", audienceId: AUD, buildStartedAt: Date.now() - 90_000 });
  window.history.replaceState(null, "", `/audience/${AUD}?funnel=1`);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/funnel/state") {
      stateReads += 1;
      return new Response(JSON.stringify(state));
    }
    if (url === "/api/subscription") {
      planReads += 1;
      return new Response(JSON.stringify({ tier: "free", isTrial: planOn, usage: { enforced: true } }));
    }
    if (url === "/api/audiences/calibrate") {
      posted.push(JSON.parse(String(init?.body)));
      // The stream closes with no word (a lost connection): the build may still run on the server.
      return new Response("", { headers: { "Content-Type": "text/event-stream" } });
    }
    // The first Test, once the plan is on a saved account (the own path): the latest post is there, and the Test is
    // still running (its answer would read the facts again).
    if (url.startsWith("/api/account-posts/latest")) return new Response(JSON.stringify({ url: LATEST, coverUrl: null, postedAt: null }));
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: THREAD }));
    if (url === `/api/threads/${THREAD}`) return new Response("{}");
    if (url === "/api/analyze") {
      tests += 1;
      return new Promise<Response>(() => {});
    }
    return new Response("{}", { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  router.replace.mockReset();
});

describe("the reveal", () => {
  it("own path: the page locks with 'Your latest post, played to them — $1', which opens the white checkout back here", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    const checkout = await screen.findByRole("dialog", { name: "checkout" });
    expect(checkout.getAttribute("data-return")).toBe(`${window.location.origin}/audience/${AUD}?funnel=paid`);
    expect(checkout.getAttribute("data-audience")).toBe(AUD);
    // No card over the page: the page locks itself.
    expect(document.querySelector("[data-funnel-card]")).toBeNull();
  });
  it("creator path: 'Test your first video on them — $1'", async () => {
    keep({ ...kept(), isOwn: false });
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByRole("button", { name: lockedAction(false) })).toBeTruthy();
  });
  it("closing the checkout is not a failed payment: no sentence", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    fireEvent.click(await screen.findByRole("button", { name: "close checkout" }));
    expect(await screen.findByRole("button", { name: lockedAction(true) })).toBeTruthy();
    expect(screen.queryByText(W.reveal.paymentFailed)).toBeNull();
  });
  it("Whop failed or canceled: the reveal with one sentence, and the marks leave the address", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&payment=pay_1&status=failed`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.reveal.paymentFailed)).toBeTruthy();
    expect(screen.getByRole("button", { name: lockedAction(true) })).toBeTruthy();
    expect(window.location.search).toBe("?funnel=1");
    expect(kept().paidAt).toBeUndefined();
  });
  it("the sentence goes once a new checkout opens, and a closed one does not bring it back", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&status=canceled`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.reveal.paymentFailed)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: lockedAction(true) }));
    await screen.findByRole("dialog", { name: "checkout" });
    expect(screen.queryByText(W.reveal.paymentFailed)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "close checkout" }));
    await screen.findByRole("button", { name: lockedAction(true) });
    expect(screen.queryByText(W.reveal.paymentFailed)).toBeNull();
  });
});

describe("after paying", () => {
  it("Whop succeeded before the webhook: 'Unlocking your trial…', paidAt kept, and a reload never shows the price", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&payment=pay_1&status=succeeded`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    expect(kept()).toMatchObject({ userId: USER, paidAt: expect.any(Number), audienceId: AUD });
    expect(window.location.search).toBe("?funnel=1");
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
    cleanup();
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
    expect(screen.queryByText(/\$/)).toBeNull();
  });
  it("paid inside the modal: the same", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    fireEvent.click(await screen.findByRole("button", { name: "pay inside" }));
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    expect(kept()).toMatchObject({ userId: USER, paidAt: expect.any(Number) });
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
  });
  it("the unlocking card takes the focus on its title, over the page (the page behind it unlocked, inert)", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&status=succeeded`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    const title = await screen.findByRole("heading", { name: W.unlocking.title });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByRole("dialog").getAttribute("data-funnel-card")).toBe("unlocking");
    expect(screen.getByText("the audience, unlocked").closest("[inert]")).not.toBeNull();
  });
  it("the plan lands: the facts are read again, the page unlocks, and the first Test runs", async () => {
    planOn = true;
    state = { ...FACTS, hasPlan: true, anonymous: false };
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&status=succeeded`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    expect(await screen.findByText("the audience, unlocked", {}, { timeout: 3_000 })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(W.unlocking.title)).toBeNull());
    // Saved already (signed in): no account card; the Test's card over the unlocked page until the result.
    expect(await screen.findByRole("heading", { name: W.testing.title(true) })).toBeTruthy();
    await waitFor(() => expect(tests).toBe(1));
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
    expect(planReads).toBe(1);
    expect(stateReads).toBe(1);
  });
  it("a slow webhook: after the 25 s check, one quiet sentence, and the page keeps checking until the plan lands", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&status=succeeded`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    const region = () => document.querySelector('[data-funnel-card="unlocking"] [data-unlocking-still]')!;
    // A polite live region, in the card from the start, empty until there is something to say.
    expect(region().getAttribute("role")).toBe("status");
    expect(region().textContent).toBe("");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs);
    });
    expect(region().textContent).toBe(W.unlocking.still);
    const checked = planReads;
    expect(checked).toBeGreaterThan(1);
    expect(stateReads).toBe(0);
    // The webhook lands: the next quiet check sees the plan, the facts are read again, and the page unlocks.
    planOn = true;
    state = { ...FACTS, hasPlan: true, anonymous: false };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(planReads).toBeGreaterThan(checked);
    await waitFor(() => expect(screen.getByText("the audience, unlocked")).toBeTruthy());
    expect(screen.queryByText(W.unlocking.title)).toBeNull();
    expect(stateReads).toBe(1);
  });
  it("leaving the page stops the checks", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&status=succeeded`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    cleanup();
    const reads = planReads;
    await vi.advanceTimersByTimeAsync(2 * PLAN_WAIT.totalMs);
    expect(planReads).toBe(reads);
  });
  it("a signed-in buyer with the plan sees the audience unlocked (no price) under the Test's card", async () => {
    keep({ ...kept(), paidAt: Date.now() - 60_000 });
    render(<FunnelFlow facts={{ ...FACTS, anonymous: false, hasPlan: true }} place={place} />);
    expect(await screen.findByText("the audience, unlocked")).toBeTruthy();
    expect((await screen.findByRole("dialog")).getAttribute("data-funnel-card")).toBe("testing");
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
  });
});

describe("paid first on the build page", () => {
  const payFirst: ServerFacts = { ...FACTS, audience: null, freeBuild: "pay-first" };
  beforeEach(() => {
    keep({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "sell" });
    window.history.replaceState(null, "", "/audience/new?funnel=1");
    state = payFirst;
  });

  it("'Unlocking your trial…' until the plan lands; then the facts are read again and the build runs", async () => {
    render(<FunnelFlow facts={payFirst} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") }));
    fireEvent.click(await screen.findByRole("button", { name: "pay inside" }));
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    await waitFor(() => expect(stateReads).toBe(1));
    expect(posted).toEqual([]);
    planOn = true;
    state = { ...payFirst, hasPlan: true, freeBuild: "free" };
    await waitFor(() => expect(posted).toEqual([expect.objectContaining({ handle: "nia.tests", type: "personal", goalIntent: "sell" })]), { timeout: 3_000 });
    expect(screen.queryByText(W.unlocking.title)).toBeNull();
  });
});

describe("locked from the first frame (a funnel visitor: anonymous, no plan)", () => {
  // Only the funnel makes anonymous sessions: such a visitor on an audience page is in the funnel.
  it("the server's render (no kept answers read yet): the page locked, no card", () => {
    const html = renderToString(<FunnelFlow facts={FACTS} place={place} />);
    expect(html).toContain("the audience, locked, no card yet");
    expect(html).not.toContain("the audience, unlocked");
    expect(html).not.toContain(lockedAction(true));
  });
  it.each([
    ["a signed-in visitor without a plan (the flash there is accepted)", { ...FACTS, anonymous: false }],
    ["an anonymous buyer with the plan", { ...FACTS, hasPlan: true }],
  ])("%s: the server's render is the page as it is", (_case, facts) => {
    const html = renderToString(<FunnelFlow facts={facts} place={place} />);
    expect(html).toContain("the audience, unlocked");
    expect(html).not.toContain("no card yet");
  });
  it("then the kept answers are read: the card joins", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByRole("button", { name: lockedAction(true) })).toBeTruthy();
    expect(screen.queryByText("the audience, locked, no card yet")).toBeNull();
  });
  it("no kept answers for this user: still the locked card, with the own path's words, opening the checkout back here", async () => {
    localStorage.clear();
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    const checkout = await screen.findByRole("dialog", { name: "checkout" });
    expect(checkout.getAttribute("data-return")).toBe(`${window.location.origin}/audience/${AUD}?funnel=paid`);
    expect(checkout.getAttribute("data-audience")).toBe(AUD);
    expect(router.replace).not.toHaveBeenCalled();
  });
  it("answers kept for another user count as none: the same card", async () => {
    keep({ ...kept(), userId: "0d9e8f7a-6b5c-4d3e-8f1a-2b3c4d5e6f70" });
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByRole("button", { name: lockedAction(true) })).toBeTruthy();
  });
  it("no kept answers, paid inside the modal: 'Unlocking your trial…', never the price again", async () => {
    localStorage.clear();
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    fireEvent.click(await screen.findByRole("button", { name: "pay inside" }));
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
    expect(kept()).toMatchObject({ userId: USER, paidAt: expect.any(Number) });
  });
  it("no kept answers, Whop's succeeded return: 'Unlocking your trial…'; the plan lands: the page unlocks under 'Save your account'", async () => {
    localStorage.clear();
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&status=succeeded`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.unlocking.title)).toBeTruthy();
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
    planOn = true;
    state = { ...FACTS, hasPlan: true };
    expect(await screen.findByText("the audience, unlocked", {}, { timeout: 3_000 })).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(W.unlocking.title)).toBeNull());
    // Still anonymous: the save comes before anything else (Task 16).
    expect(screen.getByRole("heading", { name: W.account.title })).toBeTruthy();
    expect(screen.getByText("the audience, unlocked").closest("[inert]")).not.toBeNull();
  });
  it("a signed-in visitor without a plan and no kept answers: the page as it is (today's behaviour)", async () => {
    localStorage.clear();
    render(<FunnelFlow facts={{ ...FACTS, anonymous: false }} place={place} />);
    expect(await screen.findByText("the audience, unlocked")).toBeTruthy();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
  });
});

describe("no kept answers: what the server's read says", () => {
  beforeEach(() => localStorage.clear());

  it("a creator's audience (a target read): the creator path's words", async () => {
    render(<FunnelFlow facts={FACTS} place={{ ...place, isOwn: false }} />);
    expect(await screen.findByRole("button", { name: lockedAction(false) })).toBeTruthy();
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
  });
  it("their own audience (a personal read): the own path's words", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByRole("button", { name: lockedAction(true) })).toBeTruthy();
  });
  it("Whop failed or canceled: the reveal says so once; the marks leave the address; a new checkout drops it for good", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&payment=pay_1&status=canceled`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(W.reveal.paymentFailed)).toBeTruthy();
    expect(window.location.search).toBe("?funnel=1");
    fireEvent.click(screen.getByRole("button", { name: lockedAction(true) }));
    await screen.findByRole("dialog", { name: "checkout" });
    expect(screen.queryByText(W.reveal.paymentFailed)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "close checkout" }));
    await screen.findByRole("button", { name: lockedAction(true) });
    expect(screen.queryByText(W.reveal.paymentFailed)).toBeNull();
  });
});

describe("the unlocking card's checks", () => {
  it("after the 25 s check, one quiet read every QUIET_MS, not another burst", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<UnlockingCard onLanded={() => {}} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs + 1);
    });
    const first = planReads;
    expect(first).toBeGreaterThan(3); // the 25 s check backs off from PLAN_WAIT.firstMs
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(planReads - first).toBe(Math.floor(60_000 / QUIET_MS));
  });
  describe("a hidden tab", () => {
    /** The page's visibility, as the browser reports it, and its event. */
    const setHidden = (hidden: boolean) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hidden ? "hidden" : "visible") });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    afterEach(() => {
      delete (document as unknown as Record<string, unknown>).hidden;
      delete (document as unknown as Record<string, unknown>).visibilityState;
    });

    it("makes no quiet read while hidden; shown again, it reads at once, then every QUIET_MS", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const onLanded = vi.fn();
      render(<UnlockingCard onLanded={onLanded} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs + 1);
      });
      const first = planReads;
      act(() => setHidden(true));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(planReads).toBe(first);
      // The webhook landed while the tab was away: the read on return finds it.
      planOn = true;
      await act(async () => {
        setHidden(false);
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(planReads).toBe(first + 1);
      expect(onLanded).toHaveBeenCalledTimes(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3 * QUIET_MS);
      });
      expect(planReads).toBe(first + 4);
    });

    it("the 25 s check still runs in a hidden tab; only the quiet reads after it wait", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      setHidden(true);
      render(<UnlockingCard onLanded={() => {}} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs + 1);
      });
      const first = planReads;
      expect(first).toBeGreaterThan(3);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(planReads).toBe(first);
    });

    it("hidden and gone: no timer and no listener left behind", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { unmount } = render(<UnlockingCard onLanded={() => {}} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs + 1);
      });
      act(() => setHidden(true));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(QUIET_MS + 1);
      });
      unmount();
      expect(vi.getTimerCount()).toBe(0);
      const before = planReads;
      await act(async () => {
        setHidden(false);
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(planReads).toBe(before);
    });
  });

  it("leaves no timer behind once it is gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { unmount } = render(<UnlockingCard onLanded={() => {}} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs + 1);
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
