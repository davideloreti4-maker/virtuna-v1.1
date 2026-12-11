/** @vitest-environment happy-dom */
/**
 * usePrepared (plan funnel v3 part 1, Task 13): the anonymous session, the lead writes and the prepared checkout, run
 * for real with the real local storage (the kept answers, the picked plan). Stand-ins only at the edges: the Supabase
 * sign-in (`ensureAnonymousSession`), Whop's script loader and `fetch`.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

const ensureAnonymousSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: () => ensureAnonymousSession() }));
vi.mock("@/lib/analytics/funnel-sink", () => ({ funnelSessionId: () => "11111111-1111-4111-8111-111111111111" }));
const loadWhop = vi.hoisted(() => vi.fn((): unknown => ({})));
vi.mock("@whop/elements", () => ({ loadWhop: () => loadWhop() }));

import { FUNNEL_V3_ANSWERS_KEY } from "@/lib/funnel-v3/answers";

import { usePrepared } from "../use-prepared";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  ensureAnonymousSession.mockReset();
  loadWhop.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
});

const ok204 = () => new Response(null, { status: 204 });
const okCheckout = (id = "ch_1") => Response.json({ checkoutConfigId: id, trialApplied: true, planId: "starter" });
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_V3_ANSWERS_KEY) ?? "null");
const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("usePrepared", () => {
  it("one session for many taps; lead writes wait for it, in order, with the funnel session id", async () => {
    let resolve!: (v: unknown) => void;
    ensureAnonymousSession.mockReturnValue(new Promise((r) => (resolve = r)));
    fetchMock.mockResolvedValue(ok204());
    const { result } = renderHook(() => usePrepared({}));
    act(() => {
      result.current.ensureSession();
      result.current.ensureSession();
      result.current.writeLead({ goal: "grow" });
      result.current.writeLead({ handle: "sierra", platform: "tiktok" });
    });
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => resolve({ ok: true, userId: "u1", created: true }));
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(bodies).toEqual([
      { goal: "grow", funnelSessionId: "11111111-1111-4111-8111-111111111111" },
      { handle: "sierra", platform: "tiktok", funnelSessionId: "11111111-1111-4111-8111-111111111111" },
    ]);
    expect(result.current.session).toBe("ready");
    // The lead route's CSRF guard admits only a same-origin JSON post.
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe("/api/funnel/lead");
      expect(init).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json" } });
    }
  });
  it("prepares the checkout once, after the session; loads Whop's script", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: "u1", created: false });
    fetchMock.mockImplementation(async (url: string) => (url === "/api/whop/checkout" ? okCheckout() : ok204()));
    const { result } = renderHook(() => usePrepared({ goal: "grow", noAccount: true }));
    await act(async () => void (await result.current.prepareCheckout()));
    await act(async () => void (await result.current.prepareCheckout()));
    const checkoutCalls = fetchMock.mock.calls.filter((c) => c[0] === "/api/whop/checkout");
    expect(checkoutCalls).toHaveLength(1);
    expect(JSON.parse(checkoutCalls[0]![1].body)).toEqual({ planId: "starter", trial: true, funnel: "v3" });
    expect(result.current.checkout).toEqual({ id: "ch_1", trialApplied: true, planId: "starter" });
    expect(loadWhop).toHaveBeenCalledTimes(1);
  });
  it("a failed preparation is tried again on the next call", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: "u1", created: false });
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 500 })).mockResolvedValueOnce(okCheckout());
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.checkoutState).toBe("failed");
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.checkout?.id).toBe("ch_1");
  });
  // Final review: Back from Home after paying reloads the locked screen; the checkout route answers 409 to a caller
  // who already pays, and the visitor is taken to Home in this page's place (Back does not come here again).
  it("a caller who already pays (409): Home replaces this page, and nothing is said as failed", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: false });
    fetchMock.mockResolvedValue(Response.json({ error: "already_paying" }, { status: 409 }));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const replace = vi.fn();
    const location = vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, replace } as Location);
    const { result } = renderHook(() => usePrepared({}));
    let settled = false;
    await act(async () => {
      void result.current.prepareCheckout().then(() => (settled = true));
    });
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith("/home"));
    location.mockRestore();
    // The page is leaving: the preparation never settles, so neither screen draws the failed sentence meanwhile.
    await act(async () => {});
    expect(settled).toBe(false);
    expect(result.current.checkoutState).toBe("pending");
    expect(result.current.checkout).toBeNull();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("a failed session is said, and retry asks again", async () => {
    ensureAnonymousSession.mockResolvedValueOnce({ ok: false, error: "x" }).mockResolvedValueOnce({ ok: true, userId: "u1", created: true });
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => result.current.ensureSession());
    expect(result.current.session).toBe("failed");
    await act(async () => result.current.retry());
    expect(result.current.session).toBe("ready");
  });

  it("nothing runs on mount: no session, no request, no script", () => {
    renderHook(() => usePrepared({ goal: "grow", handle: "sierra", platform: "tiktok" }));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(loadWhop).not.toHaveBeenCalled();
  });

  it("the checkout is for the plan picked on the landing", async () => {
    localStorage.setItem("attila.plan.v1", JSON.stringify({ plan: "pro", annual: false }));
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: true });
    fetchMock.mockResolvedValue(Response.json({ checkoutConfigId: "ch_pro", trialApplied: false, planId: "pro" }));
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => void (await result.current.prepareCheckout()));
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ planId: "pro", trial: true, funnel: "v3" });
    expect(result.current.checkout).toEqual({ id: "ch_pro", trialApplied: false, planId: "pro" });
  });

  it("renewCheckout makes a new one (Whop refused the prepared session)", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: false });
    fetchMock.mockResolvedValueOnce(okCheckout("ch_1")).mockResolvedValueOnce(okCheckout("ch_2"));
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.checkout?.id).toBe("ch_1");
    let renewed: unknown;
    await act(async () => void (renewed = await result.current.renewCheckout()));
    expect(renewed).toMatchObject({ id: "ch_2" });
    expect(result.current.checkout?.id).toBe("ch_2");
    expect(result.current.checkoutState).toBe("ready");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(loadWhop).toHaveBeenCalledTimes(1);
  });

  it("a renewal in flight wins over the preparation it replaced, whichever answers last", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: false });
    let first!: (r: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise((r) => (first = r))).mockResolvedValueOnce(okCheckout("ch_2"));
    const { result } = renderHook(() => usePrepared({}));
    let replaced: unknown = "unset";
    await act(async () => {
      const old = result.current.prepareCheckout().then((v) => (replaced = v));
      await result.current.renewCheckout();
      first(okCheckout("ch_1"));
      await old;
    });
    expect(replaced).toBeNull();
    expect(result.current.checkout?.id).toBe("ch_2");
    expect(result.current.checkoutState).toBe("ready");
  });

  it("a plan picked in the sheet (renewCheckout(plan)): shown as the plan at once, asked of Whop, kept for every later preparation", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: false });
    let answerPro!: (r: Response) => void;
    fetchMock
      .mockResolvedValueOnce(okCheckout("ch_1"))
      .mockReturnValueOnce(new Promise((r) => (answerPro = r)))
      .mockResolvedValueOnce(new Response("no", { status: 500 }))
      .mockResolvedValueOnce(okCheckout("ch_3"));
    const { result } = renderHook(() => usePrepared({}));
    expect(result.current.plan).toBeNull();
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.plan).toBe("starter");
    let renewal!: Promise<unknown>;
    act(() => void (renewal = result.current.renewCheckout("pro")));
    // While Whop is asked: the plan is Pro, no checkout (the Creator one is let go).
    expect(result.current.plan).toBe("pro");
    expect(result.current.checkout).toBeNull();
    await act(async () => {
      answerPro(Response.json({ checkoutConfigId: "ch_pro", trialApplied: true }));
      await renewal;
    });
    expect(result.current.checkout).toEqual({ id: "ch_pro", trialApplied: true, planId: "pro" });
    // Whop refused it: the renewal with no plan keeps Pro (the kept pick on the landing was none).
    await act(async () => void (await result.current.renewCheckout()));
    await act(async () => void (await result.current.prepareCheckout()));
    const plans = fetchMock.mock.calls.filter((c) => c[0] === "/api/whop/checkout").map((c) => JSON.parse(c[1].body).planId);
    expect(plans).toEqual(["starter", "pro", "pro", "pro"]);
    expect(result.current.checkout).toEqual({ id: "ch_3", trialApplied: true, planId: "pro" });
  });

  it("a plan picked with no working store still reaches Whop", async () => {
    const blocked = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    onTestFinished(() => blocked.mockRestore());
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: false });
    fetchMock.mockImplementation(async () => okCheckout("ch_x"));
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => void (await result.current.renewCheckout("studio")));
    expect(JSON.parse(fetchMock.mock.calls.at(-1)![1].body)).toEqual({ planId: "studio", trial: true, funnel: "v3" });
    expect(result.current.checkout?.planId).toBe("studio");
  });

  it("no session, no checkout: the preparation fails without asking Whop, and is tried again later", async () => {
    ensureAnonymousSession.mockResolvedValueOnce({ ok: false, error: "x" }).mockResolvedValueOnce({ ok: true, userId: USER_A, created: true });
    fetchMock.mockResolvedValue(okCheckout());
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => void (await result.current.prepareCheckout()));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.checkoutState).toBe("failed");
    expect(result.current.session).toBe("failed");
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.checkout?.id).toBe("ch_1");
    expect(result.current.session).toBe("ready");
  });

  it("Whop's script failing to load is logged, never thrown into the page", async () => {
    loadWhop.mockImplementationOnce(() => Promise.reject(new Error("blocked")));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: true });
    fetchMock.mockResolvedValue(okCheckout());
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.checkout?.id).toBe("ch_1");
    expect(warn).toHaveBeenCalledWith("[funnel-v3] Whop's script not preloaded", expect.any(Error));
    warn.mockRestore();
  });

  it("a sign-in that throws is a failed session; a later lead write asks again, and goes", async () => {
    ensureAnonymousSession.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ ok: true, userId: USER_A, created: true });
    fetchMock.mockResolvedValue(ok204());
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => result.current.writeLead({ goal: "grow" }));
    expect(result.current.session).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => result.current.writeLead({ goal: "grow", handle: "sierra", platform: "tiktok" }));
    expect(result.current.session).toBe("ready");
    expect(fetchMock.mock.calls.map((c) => JSON.parse(c[1].body))).toEqual([
      { goal: "grow", handle: "sierra", platform: "tiktok", funnelSessionId: "11111111-1111-4111-8111-111111111111" },
    ]);
    error.mockRestore();
  });

  it("a session for user A tags the answers kept with no user, and hands them back", async () => {
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", handle: "sierra", platform: "tiktok" }));
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: true });
    const onAnswers = vi.fn();
    const { result } = renderHook(() => usePrepared({}, onAnswers));
    await act(async () => result.current.ensureSession());
    const tagged = { userId: USER_A, goal: "grow", handle: "sierra", platform: "tiktok" };
    expect(kept()).toEqual(tagged);
    expect(onAnswers).toHaveBeenCalledTimes(1);
    expect(onAnswers).toHaveBeenCalledWith(tagged);
  });

  it("answers kept for user B are cleared when user A's session resolves", async () => {
    localStorage.setItem(
      FUNNEL_V3_ANSWERS_KEY,
      JSON.stringify({ userId: USER_B, goal: "sell", handle: "bea", platform: "instagram", email: "bea@example.com" }),
    );
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: true });
    const onAnswers = vi.fn();
    const { result } = renderHook(() => usePrepared({}, onAnswers));
    await act(async () => result.current.ensureSession());
    expect(kept()).toEqual({ userId: USER_A });
    expect(onAnswers).toHaveBeenCalledWith({ userId: USER_A });
  });

  // Final review: with no local storage the tag kept only the id, and the flow went back to the goal.
  it("no local storage, or one that throws: the session's tag keeps the flow's answers", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: true });
    const answers = { goal: "grow" as const, handle: "sierra", platform: "tiktok" as const };
    const blocked = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    onTestFinished(() => blocked.mockRestore());
    const onA = vi.fn();
    const a = renderHook(() => usePrepared(answers, onA));
    await act(async () => a.result.current.ensureSession());
    expect(onA).toHaveBeenCalledWith({ ...answers, userId: USER_A });
    blocked.mockRestore();
    const deny = () => {
      throw new Error("SecurityError");
    };
    const throwing = vi
      .spyOn(window, "localStorage", "get")
      .mockReturnValue({ getItem: deny, setItem: deny, removeItem: deny, clear: deny, key: deny, length: 0 } as unknown as Storage);
    onTestFinished(() => throwing.mockRestore());
    const onB = vi.fn();
    const b = renderHook(() => usePrepared({ goal: "sell", noAccount: true }, onB));
    await act(async () => b.result.current.ensureSession());
    expect(onB).toHaveBeenCalledWith({ goal: "sell", noAccount: true, userId: USER_A });
  });

  it("answers kept for the same user stay as they are", async () => {
    const mine = { userId: USER_A, goal: "grow", noAccount: true, email: "a@example.com" };
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify(mine));
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: USER_A, created: false });
    const onAnswers = vi.fn();
    const { result } = renderHook(() => usePrepared({}, onAnswers));
    await act(async () => result.current.ensureSession());
    expect(kept()).toEqual(mine);
    expect(onAnswers).toHaveBeenCalledWith(mine);
  });
});
