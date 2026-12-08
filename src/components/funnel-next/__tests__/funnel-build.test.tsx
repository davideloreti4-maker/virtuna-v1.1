/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";

/**
 * The build page under the funnel's cards (spec 2026-12-07 handle-first, §1 screens 2–4, §3). The network
 * (`fetch`: the build's stream and the state route), Next's router, Whop's checkout and the Supabase browser client
 * are the faked edges; the kept answers, `funnelStep`, the stream reader, the anonymous sign-in and the cards run.
 */
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/app/checkout-modal", () => ({
  CheckoutModal: ({
    open,
    returnUrl,
    funnelAudienceId,
    onComplete,
    onClose,
  }: {
    open: boolean;
    returnUrl?: string;
    funnelAudienceId?: string;
    onComplete?: () => void;
    onClose: () => void;
  }) =>
    open ? (
      <div role="dialog" aria-label="checkout" data-return={returnUrl} data-audience={funnelAudienceId ?? ""}>
        <button type="button" onClick={onComplete}>
          whop-paid
        </button>
        <button type="button" onClick={onClose}>
          whop-close
        </button>
      </div>
    ) : null,
}));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn(), reload: vi.fn() }));
const auth = vi.hoisted(() => ({ getSession: vi.fn(), signInAnonymously: vi.fn(), signOut: vi.fn(), refreshSession: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth }) }));

import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";

import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { payFirstAction } from "@/lib/funnel-next/actions";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import { goTo } from "@/lib/funnel-next/navigate";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { PAY_FIRST_REFUSAL } from "@/lib/funnel-next/ip-bucket";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { formatCount } from "@/lib/result/count";
import { FunnelFlow } from "../funnel-flow";
import { FACTS_RETRY_MS, useFunnel } from "../use-funnel";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const NEW_USER = "0d9e8f7a-6b5c-4d3e-8f1a-2b3c4d5e6f70";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const W = FUNNEL_WORDS;
const FACTS: ServerFacts = { userId: USER, anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free" };
const sse = (...frames: [string, unknown][]) =>
  new Response(frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });
const DONE: [string, unknown] = ["done", { audience: { id: AUD }, reveal: null }];

let calibrate: () => Response;
/** The state route's answer: the facts, or a status of its own (a 503 is "ask again"). */
let state: () => Response;
const facts = (f: ServerFacts) => () => new Response(JSON.stringify(f));
const posted: unknown[] = [];
let stateReads = 0;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok" }));
  window.history.replaceState(null, "", "/audience/new?funnel=1");
  state = facts(FACTS);
  posted.length = 0;
  stateReads = 0;
  calibrate = () =>
    sse(
      ["evidence", { handle: "nia.tests", displayName: "Nia", avatarUrl: "https://x.example/a.jpg", followerCount: 12400, videos: [{ coverUrl: "https://x.example/c.jpg", views: 5 }] }],
      DONE,
    );
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/audiences/calibrate") {
      posted.push(JSON.parse(String(init?.body)));
      return calibrate();
    }
    if (url === "/api/funnel/state") {
      stateReads += 1;
      return state();
    }
    return new Response("{}", { status: 404 });
  });
  auth.getSession.mockResolvedValue({ data: { session: null } });
  auth.signOut.mockResolvedValue({ error: null });
  auth.signInAnonymously.mockResolvedValue({ data: { user: { id: NEW_USER } }, error: null });
  // No session to refresh (the cookie is gone): what supabase-js answers then.
  auth.refreshSession.mockResolvedValue({ data: { session: null, user: null }, error: new AuthSessionMissingError() });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  router.replace.mockReset();
  vi.mocked(goTo).mockReset();
  auth.getSession.mockReset();
  auth.signOut.mockReset();
  auth.signInAnonymously.mockReset();
  auth.refreshSession.mockReset();
});

const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!);
const keep = (answers: Record<string, unknown>) => localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok", ...answers }));
/** The read again that ends every build (and its state) lands inside act: no update after the test's last line. */
const settled = async (reads: number) => {
  await waitFor(() => expect(stateReads).toBe(reads));
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
};
/** Cards 2 and 3. The goal's press starts the build: what its answer sets in the next ticks lands inside act. */
const cards23 = async (goal: string = W.lens.views) => {
  fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
  const lens = await screen.findByRole("button", { name: goal });
  await act(async () => {
    fireEvent.click(lens);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe("the build page under the cards", () => {
  it("cards 2 and 3 first; the build starts with the goal they chose; card 4 shows the account over the blurred, inert app", async () => {
    calibrate = () => sse(["evidence", { handle: "nia.tests", displayName: "Nia", avatarUrl: "https://x.example/a.jpg", followerCount: 12400, videos: [] }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    expect(posted).toEqual([]);
    fireEvent.click(await screen.findByRole("button", { name: W.lens.sales }));
    await waitFor(() => expect(posted).toEqual([{ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "sell", name: "@nia.tests", nicheFallback: false }]));
    expect(kept()).toMatchObject({ userId: USER, isOwn: true, lens: "sell", buildStartedAt: expect.any(Number) });
    expect(await screen.findByText("Nia")).toBeTruthy();
    expect(screen.getByText(`${formatCount(12400)} ${W.building.followers}`)).toBeTruthy();
    expect(document.querySelector("[data-building]")!.closest("[inert]")).not.toBeNull();
    // The stream closed with no outcome (lost): the backdrop still draws the build, never a failure behind the card.
    expect(document.querySelector("[data-building]")!.getAttribute("data-building")).toBe("running");
    expect(screen.getByRole("dialog").getAttribute("data-funnel-card")).toBe("building");
    // the steps are theirs to read about: "your" on the own path (the server's own names)
    const steps = within(screen.getByRole("dialog")).getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual(["Reading your followers", "Watching your videos", "Building your audience profile"]);
  });
  it("a creator they look up to is a target build, named as theirs, its steps theirs too", async () => {
    calibrate = () => sse(["evidence", { handle: "nia.tests", displayName: "Nia", avatarUrl: null, followerCount: 12400, videos: [] }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.no }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    await waitFor(() => expect(posted[0]).toMatchObject({ type: "target", handle: "nia.tests", goalIntent: "grow" }));
    expect(await screen.findByRole("heading", { name: W.building.title("nia.tests", false) })).toBeTruthy();
    const steps = within(screen.getByRole("dialog")).getAllByRole("listitem").map((li) => li.textContent);
    expect(steps).toEqual(["Reading their followers", "Watching their videos", "Building their audience profile"]);
  });
  it("the audience made: kept here, the facts read again, and the audience page opens", async () => {
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    state = facts({ ...FACTS, audience: { id: AUD, createdAt: Date.now() } });
    await cards23();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    expect(kept().audienceId).toBe(AUD);
    await waitFor(() => expect(stateReads).toBeGreaterThan(0));
  });
  it("an unreadable own handle: one sentence, then a creator's @ builds their audience instead", async () => {
    calibrate = () => sse(["fallback", { reason: "thin", message: "m" }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByText(W.unreadable.lead("nia.tests"))).toBeTruthy();
    expect(screen.getByText(W.unreadable.offer)).toBeTruthy();
    expect(kept().buildStartedAt).toBeUndefined();
    // The creator's field speaks its own words, never the own handle's.
    const field = screen.getByLabelText(W.unreadable.field.label);
    expect(field.getAttribute("placeholder")).toBe(W.unreadable.field.placeholder);
    fireEvent.change(field, { target: { value: "not a handle!" } });
    fireEvent.click(screen.getByRole("button", { name: W.unreadable.go }));
    expect(await screen.findByText(W.unreadable.field.invalid)).toBeTruthy();
    expect(posted).toHaveLength(1);
    calibrate = () => sse(DONE);
    fireEvent.change(field, { target: { value: "@ZachKing" } });
    fireEvent.click(screen.getByRole("button", { name: W.unreadable.go }));
    await waitFor(() => expect(posted[1]).toMatchObject({ handle: "zachking", type: "target", goalIntent: "grow" }));
    expect(kept()).toMatchObject({ userId: USER, handle: "zachking", isOwn: false });
    expect(kept().unreadable).toBeUndefined();
  });
  it("a failure that is ours: the route's sentence and Try again", async () => {
    const said = "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
    calibrate = () => sse(["error", { message: said, retry: true, unreadable: false }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByText(said)).toBeTruthy();
    expect(kept().buildStartedAt).toBeUndefined();
    expect(screen.getByRole("button", { name: W.buildFailed.otherHandle })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.buildFailed.retry }));
    await waitFor(() => expect(posted).toHaveLength(2));
  });
  it("a failure with no sentence: the build-failed card and Try again", async () => {
    calibrate = () => new Response("{}", { status: 500 });
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByText(W.buildFailed.lead)).toBeTruthy();
    expect(screen.getByRole("button", { name: W.buildFailed.otherHandle })).toBeTruthy();
    calibrate = () => sse(DONE);
    fireEvent.click(screen.getByRole("button", { name: W.buildFailed.retry }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    await settled(2);
  });
  it("a handle that keeps failing is no trap: 'Use a different handle' forgets it, keeps the user, and opens the landing", async () => {
    calibrate = () => new Response("{}", { status: 500 });
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByText(W.buildFailed.lead)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.buildFailed.otherHandle }));
    expect(kept()).toEqual({ userId: USER });
    expect(goTo).toHaveBeenCalledWith("/");
    expect(posted).toHaveLength(1);
  });
  it("pay-first: no build before paying; cards 2–3, then the pay-first card opens the white checkout back to the build page", async () => {
    render(<FunnelFlow facts={{ ...FACTS, freeBuild: "pay-first" }} place={{ kind: "build" }} />);
    await cards23();
    fireEvent.click(await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") }));
    const checkout = await screen.findByRole("dialog", { name: "checkout" });
    expect(checkout.getAttribute("data-return")).toBe(`${window.location.origin}/audience/new?funnel=paid`);
    expect(checkout.getAttribute("data-audience")).toBe("");
    expect(posted).toEqual([]);
  });
  it("pay-first on the creator path names the creator's audience", async () => {
    render(<FunnelFlow facts={{ ...FACTS, freeBuild: "pay-first" }} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.no }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    expect(await screen.findByRole("button", { name: payFirstAction(false, "nia.tests") })).toBeTruthy();
  });
  it("a 402 from the build (another tab spent the free builds) turns into the pay-first card, whatever the facts say next", async () => {
    calibrate = () => new Response(JSON.stringify(PAY_FIRST_REFUSAL), { status: 402 });
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") })).toBeTruthy();
    await waitFor(() => expect(stateReads).toBeGreaterThan(0)); // the facts still say "free": the 402 stands
    expect(screen.getByRole("button", { name: payFirstAction(true, "nia.tests") })).toBeTruthy();
    expect(kept().buildStartedAt).toBeUndefined();
    // Nothing behind the card blames the handle.
    expect(screen.queryByText(AUDIENCE_STRINGS.accountNotFound)).toBeNull();
  });
});

describe("paying first", () => {
  /** A visitor whose pre-payment try is kept (an earlier attempt), now over the free builds. */
  const payFirst = { ...FACTS, freeBuild: "pay-first" as const };
  beforeEach(() => keep({ isOwn: true, lens: "sell", buildStartedAt: Date.now() - 10 * 60_000 }));

  it("the payment is kept, the old try's time goes, and the build starts once the plan has landed", async () => {
    state = facts({ ...payFirst, hasPlan: true, freeBuild: "free" });
    render(<FunnelFlow facts={payFirst} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") }));
    fireEvent.click(await screen.findByRole("button", { name: "whop-paid" }));
    await waitFor(() => expect(posted).toEqual([expect.objectContaining({ handle: "nia.tests", type: "personal", goalIntent: "sell" })]));
    expect(kept()).toMatchObject({ paidAt: expect.any(Number), buildStartedAt: expect.any(Number) });
    expect(kept().buildStartedAt).toBeGreaterThanOrEqual(kept().paidAt);
  });
  it("before the plan lands, nothing is built (the route would refuse it again)", async () => {
    render(<FunnelFlow facts={payFirst} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") }));
    fireEvent.click(await screen.findByRole("button", { name: "whop-paid" }));
    await waitFor(() => expect(stateReads).toBe(1));
    expect(kept()).toMatchObject({ paidAt: expect.any(Number) });
    expect(kept().buildStartedAt).toBeUndefined();
    expect(posted).toEqual([]);
  });
  it("Whop's succeeded return keeps the payment and cleans the address; with the plan on, the build runs", async () => {
    window.history.replaceState(null, "", "/audience/new?funnel=paid&payment=pay_1&status=succeeded");
    render(<FunnelFlow facts={{ ...FACTS, hasPlan: true }} place={{ kind: "build" }} />);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(kept().paidAt).toEqual(expect.any(Number));
    expect(window.location.pathname + window.location.search).toBe("/audience/new?funnel=1");
  });
  it("a failed payment says so once, on the pay-first card", async () => {
    window.history.replaceState(null, "", "/audience/new?funnel=paid&status=failed");
    render(<FunnelFlow facts={payFirst} place={{ kind: "build" }} />);
    expect(await screen.findByText(W.reveal.paymentFailed)).toBeTruthy();
    expect(screen.getByRole("button", { name: payFirstAction(true, "nia.tests") })).toBeTruthy();
  });
});

describe("the facts read again (GET /api/funnel/state)", () => {
  const payFirst = { ...FACTS, freeBuild: "pay-first" as const };
  beforeEach(() => keep({ isOwn: true, lens: "grow" }));

  it("a 503 is asked again after a short wait, never read as nothing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let answers = [() => new Response(JSON.stringify({ error: "facts_unavailable" }), { status: 503 }), facts({ ...payFirst, hasPlan: true, freeBuild: "free" })];
    state = () => answers.shift()!();
    render(<FunnelFlow facts={payFirst} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") }));
    fireEvent.click(await screen.findByRole("button", { name: "whop-paid" }));
    await waitFor(() => expect(stateReads).toBe(1));
    expect(posted).toEqual([]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FACTS_RETRY_MS[0]);
    });
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(stateReads).toBeGreaterThanOrEqual(2);
    answers = [];
  });
  it("a 503 that stays keeps the last facts: the card stays, the page does not leave", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state = () => new Response(JSON.stringify({ error: "facts_unavailable" }), { status: 503 });
    calibrate = () => new Response(JSON.stringify(PAY_FIRST_REFUSAL), { status: 402 });
    keep({});
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FACTS_RETRY_MS.reduce((a, b) => a + b, 0));
    });
    await waitFor(() => expect(stateReads).toBe(FACTS_RETRY_MS.length + 1));
    expect(screen.getByRole("button", { name: payFirstAction(true, "nia.tests") })).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("[funnel] facts not read again"), 503);
  });
});

describe("a build refused for want of a session (401)", () => {
  // The calibrate route answers 401 on any getUser() failure, a passing auth hiccup included: the session is never
  // dropped on a guess, and a buyer's never at all.
  const refusal = () => ({ data: { session: null, user: null }, error: new AuthApiError("Invalid Refresh Token: Refresh Token Not Found", 400, "refresh_token_not_found") });
  const untouched = () => {
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  };

  it("unpaid, the session refreshes: the build is sent again as the same user", async () => {
    let answers = [() => new Response("{}", { status: 401 }), () => sse(DONE)];
    calibrate = () => answers.shift()!();
    auth.refreshSession.mockResolvedValue({ data: { session: { user: { id: USER } }, user: { id: USER } }, error: null });
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    expect(posted).toHaveLength(2);
    expect(auth.refreshSession).toHaveBeenCalledTimes(1);
    untouched();
    expect(kept()).toMatchObject({ userId: USER, audienceId: AUD });
    answers = [];
    await settled(1);
  });
  it.each([
    ["refuses the session (a 4xx)", refusal],
    ["has no session to refresh (the cookie is gone)", () => ({ data: { session: null, user: null }, error: new AuthSessionMissingError() })],
  ])("unpaid, the sign-in service %s: dropped, a new anonymous session made, the answers moved, the build sent again once", async (_case, refreshed) => {
    let answers = [() => new Response("{}", { status: 401 }), () => sse(DONE)];
    calibrate = () => answers.shift()!();
    auth.refreshSession.mockResolvedValue(refreshed());
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    expect(posted).toHaveLength(2);
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(kept()).toMatchObject({ userId: NEW_USER, handle: "nia.tests", isOwn: true, lens: "grow", audienceId: AUD });
    answers = [];
    await settled(1);
  });
  it("a new server payload for the same page does not read the kept answers again: those moved to the new session stay", async () => {
    let answers = [() => new Response("{}", { status: 401 }), () => sse(["evidence", { handle: "nia.tests", displayName: "Nia", videos: [] }])];
    calibrate = () => answers.shift()!();
    auth.refreshSession.mockResolvedValue(refusal());
    const { rerender } = render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    await waitFor(() => expect(kept().userId).toBe(NEW_USER));
    await settled(1);
    rerender(<FunnelFlow facts={{ ...FACTS }} place={{ kind: "build" }} />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(kept()).toMatchObject({ userId: NEW_USER, handle: "nia.tests", isOwn: true, lens: "grow" });
    expect(router.replace).not.toHaveBeenCalledWith("/audience/new");
    answers = [];
  });
  it.each([
    ["unreachable (a network error)", () => new AuthRetryableFetchError("Failed to fetch", 0)],
    ["failing (a 5xx)", () => new AuthApiError("Internal Server Error", 500, undefined)],
    ["busy (a 429)", () => new AuthApiError("Request rate limit reached", 429, "over_request_rate_limit")],
  ])("unpaid, the sign-in service %s: the build-failed card, the session untouched", async (_case, error) => {
    calibrate = () => new Response("{}", { status: 401 });
    auth.refreshSession.mockResolvedValue({ data: { session: null, user: null }, error: error() });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByText(W.buildFailed.lead)).toBeTruthy();
    expect(posted).toHaveLength(1);
    untouched();
    expect(kept().userId).toBe(USER);
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("[funnel] session not refreshed"), expect.anything());
    await settled(1);
  });
  it("a second 401 shows the build-failed card", async () => {
    calibrate = () => new Response("{}", { status: 401 });
    auth.refreshSession.mockResolvedValue(refusal());
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByText(W.buildFailed.lead)).toBeTruthy();
    expect(posted).toHaveLength(2);
    expect(auth.signInAnonymously).toHaveBeenCalledTimes(1);
    await settled(1);
  });
  it("a payment kept here: the buyer's session is never refreshed, dropped or replaced; the build-failed card", async () => {
    // Paid more than the grace ago with no plan yet: the cards run as unpaid, but the session may hold the plan.
    keep({ isOwn: true, lens: "grow", paidAt: Date.now() - 40 * 60_000 });
    calibrate = () => new Response("{}", { status: 401 });
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.buildFailed.retry }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(await screen.findByText(W.buildFailed.lead)).toBeTruthy();
    expect(auth.refreshSession).not.toHaveBeenCalled();
    untouched();
    expect(kept().userId).toBe(USER);
    await settled(1);
  });
  it("the plan on the anonymous buyer (the build after paying): nothing refreshed, dropped or replaced", async () => {
    const paid = { ...FACTS, hasPlan: true };
    keep({ isOwn: true, lens: "grow", paidAt: Date.now() - 60_000 });
    state = facts(paid);
    calibrate = () => new Response("{}", { status: 401 });
    render(<FunnelFlow facts={paid} place={{ kind: "build" }} />);
    await waitFor(() => expect(posted).toHaveLength(1));
    await settled(1);
    expect(posted).toHaveLength(1);
    expect(auth.refreshSession).not.toHaveBeenCalled();
    untouched();
    expect(kept().userId).toBe(USER);
  });
  it("a payment another tab recorded counts too: the session is never refreshed, dropped or replaced", async () => {
    // The 401 arrives after another tab (Whop's return there) kept a payment for this user: this page never rendered it.
    calibrate = () => {
      localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...kept(), paidAt: Date.now() }));
      return new Response("{}", { status: 401 });
    };
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    await settled(1);
    expect(posted).toHaveLength(1);
    expect(auth.refreshSession).not.toHaveBeenCalled();
    untouched();
    expect(kept()).toMatchObject({ userId: USER, paidAt: expect.any(Number) });
  });
  it("a refresh that throws (not an auth error) ends as the build-failed card, and Try again works", async () => {
    let answers = [() => new Response("{}", { status: 401 }), () => sse(DONE)];
    calibrate = () => answers.shift()!();
    auth.refreshSession.mockRejectedValue(new TypeError("Cannot read properties of undefined (reading 'refresh_token')"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    fireEvent.click(await screen.findByRole("button", { name: W.buildFailed.retry }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    expect(posted).toHaveLength(2);
    untouched();
    expect(logged).toHaveBeenCalledWith(expect.stringContaining("[funnel] the build did not run"), expect.any(TypeError));
    answers = [];
    await settled(2);
  });
  it("a signed-in account is never swapped for an anonymous one: the build-failed card", async () => {
    calibrate = () => new Response("{}", { status: 401 });
    render(<FunnelFlow facts={{ ...FACTS, anonymous: false }} place={{ kind: "build" }} />);
    await cards23();
    expect(await screen.findByText(W.buildFailed.lead)).toBeTruthy();
    expect(posted).toHaveLength(1);
    expect(auth.refreshSession).not.toHaveBeenCalled();
    untouched();
    await settled(1);
  });
});

describe("focus and announcements", () => {
  it("each new card takes the focus on its title: card 3 after card 2, the unreadable card after the build", async () => {
    calibrate = () => sse(["fallback", { reason: "thin", message: "m" }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    const card2 = await screen.findByRole("heading", { name: W.isItYou.title("nia.tests") });
    await waitFor(() => expect(document.activeElement).toBe(card2));
    fireEvent.click(screen.getByRole("button", { name: W.isItYou.yes }));
    const card3 = await screen.findByRole("heading", { name: W.lens.title });
    await waitFor(() => expect(document.activeElement).toBe(card3));
    fireEvent.click(screen.getByRole("button", { name: W.lens.views }));
    const unreadable = await screen.findByRole("heading", { name: W.unreadable.offer });
    await waitFor(() => expect(document.activeElement).toBe(unreadable));
    // Why the build stopped is said, not only shown: the lead is an alert (the focused title is the next step).
    expect(screen.getByText(W.unreadable.lead("nia.tests")).getAttribute("role")).toBe("alert");
    await settled(1);
  });
  it("a card with no title takes the focus on its action: the build-failed card's Try again", async () => {
    calibrate = () => new Response("{}", { status: 500 });
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    const retry = await screen.findByRole("button", { name: W.buildFailed.retry });
    await waitFor(() => expect(document.activeElement).toBe(retry));
    await settled(1);
  });
  it("Try again after the route's sentence keeps the focus in the card: the building title", async () => {
    const said = "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
    calibrate = () => sse(["error", { message: said, retry: true, unreadable: false }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await cards23();
    await screen.findByText(said);
    calibrate = () => sse(["evidence", { handle: "nia.tests", displayName: "Nia", videos: [] }]);
    // A press focuses the button (the test DOM's click does not): then the button goes as the build starts again.
    const retry = screen.getByRole("button", { name: W.buildFailed.retry });
    retry.focus();
    expect(document.activeElement).toBe(retry);
    await act(async () => {
      fireEvent.click(retry);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const title = await screen.findByRole("heading", { name: W.building.title("nia.tests", true) });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.queryByText(said)).toBeNull();
    await settled(2);
  });
  it("the pay-first card takes the focus on its one action", async () => {
    render(<FunnelFlow facts={{ ...FACTS, freeBuild: "pay-first" }} place={{ kind: "build" }} />);
    await cards23();
    const pay = await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") });
    await waitFor(() => expect(document.activeElement).toBe(pay));
  });
  it("the payment-failed notice is said once: a closed second checkout does not bring it back", async () => {
    keep({ isOwn: true, lens: "grow", buildStartedAt: Date.now() - 10 * 60_000 });
    window.history.replaceState(null, "", "/audience/new?funnel=paid&status=failed");
    render(<FunnelFlow facts={{ ...FACTS, freeBuild: "pay-first" }} place={{ kind: "build" }} />);
    await waitFor(() => expect(document.querySelector("[data-funnel-notice]")!.textContent).toBe(W.reveal.paymentFailed));
    fireEvent.click(screen.getByRole("button", { name: payFirstAction(true, "nia.tests") }));
    fireEvent.click(await screen.findByRole("button", { name: "whop-close" }));
    await screen.findByRole("button", { name: payFirstAction(true, "nia.tests") });
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(document.querySelector("[data-funnel-notice]")!.textContent).toBe("");
    expect(screen.queryByText(W.reveal.paymentFailed)).toBeNull();
  });
  it("the payment-failed notice is a live region in the card before its words arrive", async () => {
    keep({ isOwn: true, lens: "grow", buildStartedAt: Date.now() - 10 * 60_000 });
    window.history.replaceState(null, "", "/audience/new?funnel=paid&status=failed");
    render(<FunnelFlow facts={{ ...FACTS, freeBuild: "pay-first" }} place={{ kind: "build" }} />);
    // The card is up as render returns (its answers are read in the mount effect, inside render's act): no wait here,
    // so the region is read before the notice's delay can run out.
    screen.getByRole("dialog");
    const region = document.querySelector("[data-funnel-notice]")!;
    expect(region.getAttribute("role")).toBe("status");
    expect(region.textContent).toBe("");
    await waitFor(() => expect(region.textContent).toBe(W.reveal.paymentFailed));
    expect(document.querySelector("[data-funnel-notice]")).toBe(region);
  });
});

describe("useFunnel: Whop's failed return", () => {
  it("is shown on the stage it was read for; a later stage (the audience made: the reveal) never shows it again", async () => {
    keep({ isOwn: true, lens: "grow", buildStartedAt: Date.now() - 10 * 60_000 });
    window.history.replaceState(null, "", "/audience/new?funnel=paid&status=failed");
    const { result } = renderHook(() => useFunnel({ ...FACTS, freeBuild: "pay-first" }));
    await waitFor(() => expect(result.current.view).toMatchObject({ stage: "pay-first", notice: "payment-failed" }));
    act(() => result.current.answer({ audienceId: AUD }));
    expect(result.current.view).toMatchObject({ stage: "reveal", notice: null });
  });
});

describe("card 1: the platform, when the landing's field could not tell (owner 2026-12-08: asked after the @)", () => {
  /** What the field keeps for a bare @: the handle, no platform. */
  const bare = (handle = "nia.tests") => localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle }));

  it("asks where the handle is first, its title focused; TikTok, then 'Is @x you?'", async () => {
    bare();
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    const title = await screen.findByRole("heading", { name: W.platform.title("nia.tests") });
    expect(title.textContent).toBe("Is @nia.tests on TikTok or Instagram?");
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(screen.getByRole("dialog").getAttribute("data-funnel-card")).toBe("platform");
    expect(screen.queryByRole("button", { name: W.isItYou.yes })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: W.platform.tiktok }));
    expect(kept()).toEqual({ userId: USER, handle: "nia.tests", platform: "tiktok" });
    const card2 = await screen.findByRole("heading", { name: W.isItYou.title("nia.tests") });
    await waitFor(() => expect(document.activeElement).toBe(card2));
    expect(posted).toEqual([]);
  });
  it("its two answers are equal, side by side, drawn as the lens card's two (neither site is the filled default)", async () => {
    bare();
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    const tiktok = await screen.findByRole("button", { name: W.platform.tiktok });
    const instagram = screen.getByRole("button", { name: W.platform.instagram });
    expect(tiktok.className).toBe(instagram.className);
    const drawn = [tiktok.className, tiktok.parentElement!.className];
    fireEvent.click(tiktok);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    const views = await screen.findByRole("button", { name: W.lens.views });
    expect(drawn).toEqual([views.className, views.parentElement!.className]);
  });
  it("Instagram is kept, and the build carries it", async () => {
    bare();
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.platform.instagram }));
    expect(kept()).toEqual({ userId: USER, handle: "nia.tests", platform: "instagram" });
    await cards23();
    await waitFor(() =>
      expect(posted).toEqual([{ handle: "nia.tests", type: "personal", platform: "instagram", goalIntent: "grow", name: "@nia.tests", nicheFallback: false }]),
    );
    expect(kept()).toMatchObject({ platform: "instagram", isOwn: true, lens: "grow" });
    await settled(1);
  });
  it("a platform a pasted link named: straight to 'Is @x you?', never this card", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "zachking", platform: "instagram" }));
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    expect(await screen.findByRole("heading", { name: W.isItYou.title("zachking") })).toBeTruthy();
    expect(screen.queryByRole("button", { name: W.platform.instagram })).toBeNull();
    await cards23();
    await waitFor(() => expect(posted[0]).toMatchObject({ handle: "zachking", platform: "instagram" }));
    await settled(1);
  });
  it("a reload on the card opens it again, the page stays, nothing is answered for them", async () => {
    bare();
    const first = render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await screen.findByRole("heading", { name: W.platform.title("nia.tests") });
    first.unmount();
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    expect(await screen.findByRole("heading", { name: W.platform.title("nia.tests") })).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
    expect(kept()).toEqual({ userId: USER, handle: "nia.tests" });
  });
  it("'Use a different handle' forgets the platform too: the next bare @ is asked again", async () => {
    calibrate = () => new Response("{}", { status: 500 });
    bare();
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.platform.instagram }));
    await cards23();
    fireEvent.click(await screen.findByRole("button", { name: W.buildFailed.otherHandle }));
    expect(kept()).toEqual({ userId: USER });
    expect(goTo).toHaveBeenCalledWith("/");
    await settled(1);
    cleanup();
    // the landing keeps the next bare @ as it does the first
    bare("other.one");
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    expect(await screen.findByRole("heading", { name: W.platform.title("other.one") })).toBeTruthy();
  });
});

describe("not in the funnel", () => {
  it("no handle kept: the build page becomes today's /audience/new", async () => {
    localStorage.clear();
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/audience/new"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("every write carries this page's user: answers another tab kept for someone else are never merged into", async () => {
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    const yes = await screen.findByRole("button", { name: W.isItYou.yes });
    // Another tab, another account, writes its own answers (with its payment) after this page read them.
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: NEW_USER, handle: "someone", platform: "tiktok", paidAt: Date.now() }));
    fireEvent.click(yes);
    expect(kept()).toEqual({ userId: USER, isOwn: true });
  });
  it("answers kept for another user are cleared, not shown", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: NEW_USER, handle: "someone", platform: "tiktok" }));
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/audience/new"));
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
});
