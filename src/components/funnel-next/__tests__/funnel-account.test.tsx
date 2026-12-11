/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";

/**
 * Card 7 in the flow (spec 2026-12-07 handle-first, §1 screen 7 and "Pay-first", §3): an anonymous buyer saves the
 * account before anything else; a pay-first buyer's build runs under the save (read here, or polled for), and how it
 * ended without an audience is said there. Faked at the edges only: Next's router, Whop's checkout, the network
 * (`fetch`: the build's stream and the facts' route) and Supabase's browser client. The kept answers, `funnelStep`,
 * the stream reader, the session guard and the cards (the real `claim-code.ts`) run.
 */
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/app/checkout-modal", () => ({ CheckoutModal: () => null }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn(), reload: vi.fn() }));
const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInAnonymously: vi.fn(),
  signOut: vi.fn(),
  refreshSession: vi.fn(),
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  linkIdentity: vi.fn(),
  signInWithOtp: vi.fn(),
  getUser: vi.fn(async () => ({ data: { user: { id: "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a" } } })),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth, from: () => ({ upsert: async () => ({ error: null }) }) }) }));

import type { PageLock } from "@/components/audience-next/locked-card";
import { lockedAction, payFirstAction } from "@/lib/funnel-next/actions";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { RESUME_BUILD_MS } from "@/lib/funnel-next/step";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { goTo, reload } from "@/lib/funnel-next/navigate";
import { FunnelFlow, type FunnelPlace } from "../funnel-flow";
import { FACTS_RETRY_MS, useFunnel } from "../use-funnel";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const W = FUNNEL_WORDS;
const a = W.account;
const POLL_MS = 5_000;
const LATEST = "https://www.tiktok.com/@nia.tests/video/7310000000000000000";
const THREAD = "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
/** An anonymous buyer: the plan is on the anonymous user (the webhook landed), nothing built yet (pay-first). */
const BUYER: ServerFacts = { userId: USER, anonymous: true, hasPlan: true, audience: null, latestResult: null, freeBuild: "free" };
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const PENDING = { data: { user: { id: USER, email: null, new_email: "buyer@example.com", email_change_sent_at: "2026-12-08T10:00:00Z" } }, error: null };
const sse = (...frames: [string, unknown][]) =>
  new Response(frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });
const page = (lock: PageLock | null) =>
  lock === "pending" ? <p>the audience, locked, no card yet</p> : lock ? <button onClick={lock.onUnlock}>{lock.action}</button> : <p>the audience, unlocked</p>;
const onAudience: FunnelPlace = { kind: "audience", audienceId: AUD, isOwn: true, render: page };

let calibrate: () => Response;
/** The facts' route: an answer, or (`hang`) none at all, only its signal ending the request. */
let state: (init?: RequestInit) => Response | Promise<Response>;
const hang = (init?: RequestInit) =>
  new Promise<Response>((_ok, fail) => {
    const signal = init?.signal;
    if (signal?.aborted) return fail(signal.reason);
    signal?.addEventListener("abort", () => fail(signal.reason));
  });
const facts = (f: ServerFacts) => () => new Response(JSON.stringify(f));
const posted: unknown[] = [];
let stateReads = 0;

const keep = (answers: Record<string, unknown>) =>
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "sell", ...answers }));
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!);
const failure = () => document.querySelector("[data-funnel-build-failed]")!;

beforeEach(() => {
  Object.defineProperty(window.navigator, "userAgent", { value: SAFARI, configurable: true });
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/audience/new?funnel=1");
  posted.length = 0;
  stateReads = 0;
  state = facts(BUYER);
  // The stream closes with no word (a lost connection): the build may still run on the server.
  calibrate = () => sse(["evidence", { handle: "nia.tests", displayName: "Nia", videos: [] }]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/audiences/calibrate") {
      posted.push(JSON.parse(String(init?.body)));
      return calibrate();
    }
    if (url === "/api/funnel/state") {
      stateReads += 1;
      return state(init);
    }
    // The first Test runs under the save once the audience is made (the own path): the latest post is there, and the
    // Test is still running (its answer would read the facts again).
    if (url.startsWith("/api/account-posts/latest")) return new Response(JSON.stringify({ url: LATEST, coverUrl: null, postedAt: null }));
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: THREAD }));
    if (url === `/api/threads/${THREAD}`) return new Response("{}");
    if (url === "/api/analyze") return new Promise<Response>(() => {});
    return new Response("{}", { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  router.replace.mockReset();
  vi.mocked(reload).mockReset();
  vi.mocked(goTo).mockReset();
  for (const fn of Object.values(auth)) fn.mockReset();
});

describe("after paying first: the build runs under 'Save your account'", () => {
  it("the plan landed: the build starts, and the save sits on top of it (the build behind, blurred and inert)", async () => {
    keep({ paidAt: Date.now() - 60_000 });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    const title = await screen.findByRole("heading", { name: a.title });
    await waitFor(() => expect(document.activeElement).toBe(title));
    await waitFor(() => expect(posted).toEqual([expect.objectContaining({ handle: "nia.tests", type: "personal", goalIntent: "sell" })]));
    expect(screen.getByRole("dialog").getAttribute("data-funnel-card")).toBe("account");
    expect(document.querySelector("[data-building]")!.closest("[inert]")).not.toBeNull();
    expect(kept().buildStartedAt).toBeGreaterThanOrEqual(kept().paidAt);
    // Running: nothing to say about it yet.
    await waitFor(() => expect(stateReads).toBe(1));
    expect(failure().textContent).toBe("");
  });
  it("a lost stream, or a reload mid-build: no second build; the facts are read every few seconds until the audience shows, then its page opens", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    keep({ paidAt: Date.now() - 120_000, buildStartedAt: Date.now() - 60_000 });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    await screen.findByRole("heading", { name: a.title });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS);
    });
    expect(stateReads).toBe(1);
    expect(posted).toEqual([]);
    state = facts({ ...BUYER, audience: { id: AUD, createdAt: Date.now() } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS);
    });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    expect(posted).toEqual([]);
  });
  it("lost past its time: the build-failed sentence under the save (still open), never a build by itself; Try again builds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    keep({ paidAt: Date.now() - RESUME_BUILD_MS - 120_000, buildStartedAt: Date.now() - RESUME_BUILD_MS - 60_000 });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    await waitFor(() => expect(failure().textContent).toBe(W.buildFailed.lead));
    expect(failure().getAttribute("role")).toBe("alert");
    expect(screen.getByLabelText(a.email)).toBeTruthy();
    // No poll, no build: the time is gone.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * POLL_MS);
    });
    expect(posted).toEqual([]);
    expect(stateReads).toBe(0);
    // A press focuses the button (the test DOM's click does not); it goes as the build starts again.
    const retry = screen.getByRole("button", { name: W.buildFailed.retry });
    retry.focus();
    fireEvent.click(retry);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(failure().textContent).toBe("");
    expect(screen.queryByRole("button", { name: W.buildFailed.retry })).toBeNull();
    // The focus is back on the card, not parked on the dialog.
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: a.title }));
  });
  it("under the save, a failed paid build offers Try again only: no way to the landing before the save; a new handle from the landing still saves first", async () => {
    const paidAt = Date.now() - RESUME_BUILD_MS - 120_000;
    keep({ paidAt, buildStartedAt: Date.now() - RESUME_BUILD_MS - 60_000 });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    await waitFor(() => expect(failure().textContent).toBe(W.buildFailed.lead));
    // Under the save: Try again, and nothing that leaves it (an unsaved paid buyer always reaches the save, ruling 12).
    expect(screen.getByRole("button", { name: W.buildFailed.retry })).toBeTruthy();
    expect(screen.queryByRole("button", { name: W.buildFailed.otherHandle })).toBeNull();
    expect(screen.getByRole("heading", { name: a.title })).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    expect(posted).toEqual([]);
    // A buyer who reached the landing another way and typed another handle (its field keeps the payment):
    // "Save your account" first, nothing built.
    cleanup();
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "other.one", platform: "tiktok", paidAt }));
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    expect(await screen.findByRole("heading", { name: a.title })).toBeTruthy();
    expect(screen.queryByRole("button", { name: W.isItYou.yes })).toBeNull();
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(posted).toEqual([]);
    expect(kept().paidAt).toBe(paidAt);
  });
  it("saved (a member now), the paid build failed: 'Use a different handle' opens the app's build page (the landing would say Open Attila)", async () => {
    const paidAt = Date.now() - RESUME_BUILD_MS - 120_000;
    keep({ paidAt, buildStartedAt: Date.now() - RESUME_BUILD_MS - 60_000 });
    state = facts({ ...BUYER, anonymous: false });
    render(<FunnelFlow facts={{ ...BUYER, anonymous: false }} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.buildFailed.otherHandle }));
    expect(kept()).toEqual({ userId: USER, paidAt });
    expect(goTo).toHaveBeenCalledWith("/audience/new");
  });
  it("a failure that is ours: the route's sentence under the save, with Try again", async () => {
    const said = "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
    calibrate = () => sse(["error", { message: said, retry: true, unreadable: false }]);
    keep({ paidAt: Date.now() - 60_000 });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    await waitFor(() => expect(failure().textContent).toBe(said));
    expect(screen.getByRole("heading", { name: a.title })).toBeTruthy();
    expect(kept().buildStartedAt).toBeUndefined();
    calibrate = () => sse(["done", { audience: { id: AUD }, reveal: null }]);
    fireEvent.click(screen.getByRole("button", { name: W.buildFailed.retry }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    expect(posted).toHaveLength(2);
  });
  it("a 401: the build-failed sentence under the save; the buyer's session is never refreshed, dropped or replaced", async () => {
    calibrate = () => new Response("{}", { status: 401 });
    keep({ paidAt: Date.now() - 60_000 });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    await waitFor(() => expect(failure().textContent).toBe(W.buildFailed.lead));
    expect(posted).toHaveLength(1);
    expect(auth.refreshSession).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(kept().userId).toBe(USER);
    // The save is still there to press.
    expect(screen.getByRole("button", { name: a.send })).toBeTruthy();
  });
});

describe("an anonymous buyer with no kept answers (wiped storage, a live cookie)", () => {
  it("on an audience page: the save over the page (unlocked behind it, inert), never the price", async () => {
    render(<FunnelFlow facts={{ ...BUYER, audience: { id: AUD, createdAt: Date.now() } }} place={onAudience} />);
    expect(await screen.findByRole("heading", { name: a.title })).toBeTruthy();
    expect(screen.getByText("the audience, unlocked").closest("[inert]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });
  it("on the build page: the save, and the page stays (no build drawn behind it)", async () => {
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    expect(await screen.findByRole("heading", { name: a.title })).toBeTruthy();
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(router.replace).not.toHaveBeenCalled();
    expect(document.querySelector("[data-building]")).toBeNull();
    expect(posted).toEqual([]);
  });
  it("saved (a signed-in member now, no funnel answers): the build page becomes today's page", async () => {
    auth.updateUser.mockResolvedValue(PENDING);
    auth.verifyOtp.mockResolvedValue({ error: null });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    fireEvent.change(await screen.findByLabelText(a.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: a.send }));
    fireEvent.change(await screen.findByLabelText(a.code), { target: { value: "123456" } });
    state = facts({ ...BUYER, anonymous: false });
    fireEvent.click(screen.getByRole("button", { name: a.save }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/audience/new"));
    expect(stateReads).toBe(1);
  });
});

describe("a paid build that read nothing (pay-first: a private or missing handle)", () => {
  it("the save first (no creator card before it); then the unreadable card, and a creator build runs with no pay-first card", async () => {
    keep({ paidAt: Date.now() - 120_000, unreadable: true });
    auth.updateUser.mockResolvedValue(PENDING);
    auth.verifyOtp.mockResolvedValue({ error: null });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    expect(await screen.findByRole("heading", { name: a.title })).toBeTruthy();
    expect(screen.queryByText(W.unreadable.lead("nia.tests"))).toBeNull();
    expect(screen.queryByLabelText(W.unreadable.field.label)).toBeNull();
    // nothing builds again by itself under the save
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(posted).toEqual([]);
    fireEvent.change(await screen.findByLabelText(a.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: a.send }));
    fireEvent.change(await screen.findByLabelText(a.code), { target: { value: "123456" } });
    state = facts({ ...BUYER, anonymous: false });
    fireEvent.click(screen.getByRole("button", { name: a.save }));
    expect(await screen.findByText(W.unreadable.lead("nia.tests"))).toBeTruthy();
    expect(screen.queryByRole("heading", { name: a.title })).toBeNull();
    fireEvent.change(screen.getByLabelText(W.unreadable.field.label), { target: { value: "zachking" } });
    fireEvent.click(screen.getByRole("button", { name: W.unreadable.go }));
    await waitFor(() => expect(posted).toEqual([expect.objectContaining({ handle: "zachking", type: "target", platform: "tiktok" })]));
    expect(screen.getByRole("dialog").getAttribute("data-funnel-card")).toBe("building");
    expect(screen.queryByRole("button", { name: payFirstAction(false, "zachking") })).toBeNull();
    expect(kept()).toMatchObject({ handle: "zachking", isOwn: false });
    expect(kept().unreadable).toBeUndefined();
  });
  it("an unpaid visitor's unreadable build: the unreadable card at once (no save to make)", async () => {
    keep({ unreadable: true });
    const visitor: ServerFacts = { ...BUYER, hasPlan: false };
    state = facts(visitor);
    render(<FunnelFlow facts={visitor} place={{ kind: "build" }} />);
    expect(await screen.findByText(W.unreadable.lead("nia.tests"))).toBeTruthy();
    expect(screen.getByLabelText(W.unreadable.field.label)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: a.title })).toBeNull();
  });
});

describe("the save done", () => {
  const made = () => keep({ audienceId: AUD, buildStartedAt: Date.now() - 300_000, paidAt: Date.now() - 120_000 });
  const saveWithCode = async () => {
    fireEvent.change(await screen.findByLabelText(a.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: a.send }));
    fireEvent.change(await screen.findByLabelText(a.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: a.save }));
  };

  it("the email code keeps the user id; the facts are read again, and signed in the card leaves for the Test's", async () => {
    made();
    auth.updateUser.mockResolvedValue(PENDING);
    auth.verifyOtp.mockResolvedValue({ error: null });
    const buyer = { ...BUYER, audience: { id: AUD, createdAt: Date.now() - 200_000 } };
    render(<FunnelFlow facts={buyer} place={onAudience} />);
    state = facts({ ...buyer, anonymous: false });
    await saveWithCode();
    await waitFor(() => expect(screen.queryByRole("heading", { name: a.title })).toBeNull());
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" });
    expect(stateReads).toBe(1);
    // The Test started under the save runs on: its card, over the page unlocked (no lock), until the result.
    expect(screen.getByRole("heading", { name: W.testing.title(true) })).toBeTruthy();
    expect(screen.getByText("the audience, unlocked").closest("[inert]")).not.toBeNull();
    expect(kept()).toMatchObject({ userId: USER, audienceId: AUD, testStartedAt: expect.any(Number) });
  });
  it("an address that has an account: v2's card 7 keeps the plan move off (v2 never writes the buyer email): one sentence, back to the email, nothing signs in", async () => {
    made();
    auth.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    render(<FunnelFlow facts={{ ...BUYER, audience: { id: AUD, createdAt: Date.now() - 200_000 } }} place={onAudience} />);
    fireEvent.change(await screen.findByLabelText(a.email), { target: { value: "member@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: a.send }));
    expect(await screen.findByText(a.taken)).toBeTruthy();
    expect(screen.queryByLabelText(a.code)).toBeNull();
    expect(auth.signInWithOtp).not.toHaveBeenCalled();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalledWith("/api/funnel/restore", expect.anything());
  });
  it("a result ready before the save: still the save first (the result opens after it)", async () => {
    made();
    const buyer = { ...BUYER, audience: { id: AUD, createdAt: Date.now() - 200_000 }, latestResult: { id: "r1", createdAt: Date.now() } };
    render(<FunnelFlow facts={buyer} place={onAudience} />);
    expect(await screen.findByRole("heading", { name: a.title })).toBeTruthy();
  });
  it("a code on its way survives the page moving to the audience the build made", async () => {
    keep({ paidAt: Date.now() - 60_000 });
    auth.updateUser.mockResolvedValue(PENDING);
    auth.verifyOtp.mockResolvedValue({ error: null });
    render(<FunnelFlow facts={BUYER} place={{ kind: "build" }} />);
    fireEvent.change(await screen.findByLabelText(a.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: a.send }));
    await screen.findByLabelText(a.code);
    // The build lands: its audience page opens (a new page, a new card).
    cleanup();
    keep({ paidAt: Date.now() - 60_000, buildStartedAt: Date.now() - 30_000, audienceId: AUD });
    render(<FunnelFlow facts={{ ...BUYER, audience: { id: AUD, createdAt: Date.now() } }} place={onAudience} />);
    fireEvent.change(await screen.findByLabelText(a.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: a.save }));
    await waitFor(() => expect(auth.verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" }));
    expect(auth.updateUser).toHaveBeenCalledTimes(1);
  });
});

describe("Google comes back to the page it was pressed on", () => {
  it.each([
    ["an audience page", onAudience, `/audience/${AUD}?funnel=1`],
    ["the build page", { kind: "build" } as FunnelPlace, FUNNEL_ENTRY],
  ] as const)("%s", async (_case, place, back) => {
    auth.linkIdentity.mockResolvedValue({ data: { provider: "google", url: "https://accounts.google.com/o" }, error: null });
    render(<FunnelFlow facts={{ ...BUYER, audience: { id: AUD, createdAt: Date.now() } }} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: a.google }));
    await waitFor(() =>
      expect(auth.linkIdentity).toHaveBeenCalledWith({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(back)}` },
      }),
    );
  });
});

describe("saved, and the facts do not show it", () => {
  const made = { ...BUYER, audience: { id: AUD, createdAt: Date.now() - 200_000 } };
  const save = async () => {
    auth.updateUser.mockResolvedValue(PENDING);
    auth.verifyOtp.mockResolvedValue({ error: null });
    keep({ audienceId: AUD, buildStartedAt: Date.now() - 300_000, paidAt: Date.now() - 120_000 });
    render(<FunnelFlow facts={made} place={onAudience} />);
    fireEvent.change(await screen.findByLabelText(a.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: a.send }));
    fireEvent.change(await screen.findByLabelText(a.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: a.save }));
  };
  const allWaits = FACTS_RETRY_MS.reduce((x, y) => x + y, 0);

  it("still anonymous after reading again (the same waits): one sentence and Continue, which reloads", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    state = facts(made);
    await save();
    await waitFor(() => expect(stateReads).toBe(1));
    expect(screen.queryByRole("button", { name: a.continue })).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(allWaits);
    });
    await waitFor(() => expect(stateReads).toBe(FACTS_RETRY_MS.length + 1));
    fireEvent.click(await screen.findByRole("button", { name: a.continue }));
    expect(screen.getByText(a.savedStale)).toBeTruthy();
    expect(reload).toHaveBeenCalledTimes(1);
  });
  it("the reads keep failing (503): the same sentence once the waits are spent", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    state = () => new Response(JSON.stringify({ error: "facts_unavailable" }), { status: 503 });
    await save();
    await act(async () => {
      await vi.advanceTimersByTimeAsync((FACTS_RETRY_MS.length + 1) * allWaits + allWaits);
    });
    expect(await screen.findByRole("button", { name: a.continue })).toBeTruthy();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("[funnel] facts not read again"), 503);
  });
  it("leaving the page stops the reads (no read after the page is gone)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    state = facts(made);
    await save();
    await waitFor(() => expect(stateReads).toBe(1));
    cleanup();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(allWaits);
    });
    expect(stateReads).toBe(1);
  });
  it("a later read shows the account: the card leaves, nothing said", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reads = [facts(made), facts({ ...made, anonymous: false })];
    state = () => reads.shift()!();
    await save();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(FACTS_RETRY_MS[0]);
    });
    await waitFor(() => expect(screen.queryByRole("heading", { name: a.title })).toBeNull());
    expect(stateReads).toBe(2);
    expect(screen.queryByRole("button", { name: a.continue })).toBeNull();
    reads = [];
  });
});

describe("back from a Google link that failed or was cancelled (the callback's link=failed)", () => {
  it("the save card says so, the focus in the email field, the mark gone", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=1&link=failed`);
    keep({ audienceId: AUD, buildStartedAt: Date.now() - 300_000, paidAt: Date.now() - 120_000 });
    render(<FunnelFlow facts={{ ...BUYER, audience: { id: AUD, createdAt: Date.now() - 200_000 } }} place={onAudience} />);
    const email = await screen.findByLabelText(a.email);
    await waitFor(() => expect(document.activeElement).toBe(email));
    expect(screen.getByText(a.googleFailed)).toBeTruthy();
    expect(window.location.search).toBe("?funnel=1");
  });
});

describe("a facts read that hangs", () => {
  /** `AbortSignal.timeout` on the test's clock (the browser's own runs outside it). */
  const timeoutOnTheClock = () =>
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms: number) => {
      const clock = new AbortController();
      setTimeout(() => clock.abort(new DOMException("signal timed out", "TimeoutError")), ms);
      return clock.signal;
    });
  /** A browser without `AbortSignal.timeout` (Safari before 16); gives back the one it hid (own or inherited). */
  const withoutTimeout = () => {
    const own = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true, writable: true });
    return () => {
      if (own) Object.defineProperty(AbortSignal, "timeout", own);
      else delete (AbortSignal as { timeout?: unknown }).timeout;
    };
  };

  it("is given up after five seconds, counted as no answer, and asked again after the wait", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const timeout = timeoutOnTheClock();
    let reads = [hang, facts({ ...BUYER, anonymous: false })];
    state = (init) => reads.shift()!(init);
    const { result } = renderHook(() => useFunnel(BUYER));
    let read: Promise<{ anonymous: boolean }> | null = null;
    act(() => {
      read = result.current.refresh();
    });
    expect(timeout).toHaveBeenCalledWith(5_000);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000 + FACTS_RETRY_MS[0]);
    });
    expect(stateReads).toBe(2);
    expect((await read!).anonymous).toBe(false);
    reads = [];
  });
  it("a browser without AbortSignal.timeout (iOS 15 and older) gives up after the same five seconds", async () => {
    const giveBack = withoutTimeout();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      let reads = [hang, facts({ ...BUYER, anonymous: false })];
      state = (init) => reads.shift()!(init);
      const { result } = renderHook(() => useFunnel(BUYER));
      let read: Promise<{ anonymous: boolean }> | null = null;
      act(() => {
        read = result.current.refresh();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_999);
      });
      expect(stateReads).toBe(1);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1 + FACTS_RETRY_MS[0]);
      });
      expect(stateReads).toBe(2);
      expect((await read!).anonymous).toBe(false);
      reads = [];
    } finally {
      giveBack();
    }
    expect(typeof AbortSignal.timeout).toBe("function");
  });
  it("saved, and every read hangs: the card ends on its sentence and Continue, not busy for good", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    timeoutOnTheClock();
    auth.updateUser.mockResolvedValue(PENDING);
    auth.verifyOtp.mockResolvedValue({ error: null });
    keep({ audienceId: AUD, buildStartedAt: Date.now() - 300_000, paidAt: Date.now() - 120_000 });
    state = hang;
    render(<FunnelFlow facts={{ ...BUYER, audience: { id: AUD, createdAt: Date.now() - 200_000 } }} place={onAudience} />);
    fireEvent.change(await screen.findByLabelText(a.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: a.send }));
    fireEvent.change(await screen.findByLabelText(a.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: a.save }));
    // Each read again: three tries of five seconds with the waits between; three reads again with the same waits.
    const waits = FACTS_RETRY_MS.reduce((x, y) => x + y, 0);
    const oneRead = (FACTS_RETRY_MS.length + 1) * 5_000 + waits;
    await act(async () => {
      await vi.advanceTimersByTimeAsync((FACTS_RETRY_MS.length + 1) * oneRead + waits);
    });
    expect(await screen.findByRole("button", { name: a.continue })).toBeTruthy();
    expect(stateReads).toBe((FACTS_RETRY_MS.length + 1) ** 2);
  });
});
