/** @vitest-environment happy-dom */
/**
 * The first-run provider (spec part 2, D4 "the browser runs it"). Real: the provider, the read hook, the plan wait,
 * the view rules, runFirstTest, latestPostUrl, the held store, the claim, the events (`__funnelBuffer`), the toasts, the
 * shell's store (whether a chat is open on Home). Stood in for: the network (`fetch`, by address), the router and its
 * path, and Supabase's browser client (the claim's `updateUser`, the upload's storage call).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import type { FirstRunData, FirstRunRead } from "@/lib/funnel-v3/first-run-types";
import { clearHeld, firstRunHoldOn, holdLinkForFirstRun, readHeld, setHeldUser, writeHeld } from "@/lib/funnel-v3/held-test";
import { PLAN_WAIT } from "@/lib/paywall/open";
import { QUIET_MS } from "@/lib/paywall/use-plan-landed";
import { resultHref } from "@/lib/result/href";
import { clearActiveThreadCookie, getActiveThreadCookie, setActiveThreadCookie } from "@/lib/threads/active-thread-cookie";
import { useShellStore } from "@/stores/shell-store";
import { renderWithClient } from "@/test/render-with-client";

const h = vi.hoisted(() => ({
  read: null as unknown,
  calls: [] as Array<{ url: string; method: string; body: unknown }>,
  /** /api/analyze's answers in turn; the last one stays. */
  analyze: [] as Array<{ status: number; body: unknown }>,
  latest: { status: 200, body: {} as unknown },
  plan: true,
  /** The open chat (active-thread cookie) each /api/analyze request went with. */
  cookieAtAnalyze: [] as Array<string | null>,
  /** Set: /api/analyze's request also opens this chat, as the buyer would meanwhile. */
  openDuring: null as string | null,
  /** Set: test_failed is answered only once it resolves (the server is slow). */
  gate: null as Promise<void> | null,
  /** Set: test_started is refused (another tab or device claimed the first Test). */
  refuseStart: false,
  updateUser: vi.fn(async () => ({ data: { user: { id: "u1", new_email: "a@b.co" } }, error: null })),
  upload: vi.fn(async (..._args: unknown[]) => ({ error: null })),
  push: vi.fn(),
  /** The page the buyer is on (`usePathname`). */
  pathname: "/home",
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push, replace: vi.fn(), refresh: vi.fn() }), usePathname: () => h.pathname }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser: h.updateUser, getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
    storage: { from: () => ({ upload: h.upload }) },
  }),
}));

import { FirstRunProvider, useFirstRun } from "../first-run-provider";

const LATEST = "https://www.tiktok.com/@sierra/video/7391234567890123456";
const EXTRA = "https://www.tiktok.com/@sierra/video/7000000000000000001";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? "GET";
  let body: unknown = null;
  try {
    body = init?.body ? JSON.parse(String(init.body)) : null;
  } catch {
    body = String(init?.body); // the analytics beacon's text, say
  }
  h.calls.push({ url, method, body });
  if (url.startsWith("/api/funnel/first-run")) {
    if (method === "GET") return json(h.read);
    // As the server does: a start makes the read say "running"; a failure makes it "ready" again (never once a result
    // is named); a result named makes it "done".
    const { action, resultId } = JSON.parse(String(init!.body)) as { action: string; resultId?: string };
    if (action === "test_failed" && h.gate) await h.gate;
    if (action === "test_started" && h.refuseStart) return json({ error: "already_started" }, 409);
    const read = h.read as FirstRunRead;
    const fr = read.firstRun;
    if (fr && fr.test.resultId === null) {
      if (action === "test_started") fr.test = { ...fr.test, status: "running" };
      if (action === "test_failed") fr.test = { ...fr.test, status: "ready" };
      if (action === "test_done") fr.test = { ...fr.test, status: "done", subject: "latest", resultId: resultId!, headline: "A third leave by 0:03.", completion: 20 };
    }
    return new Response(null, { status: 204 });
  }
  if (url.startsWith("/api/account-posts/latest")) return json(h.latest.body, h.latest.status);
  if (url === "/api/threads/new") return json({ threadId: "t1" });
  if (url.startsWith("/api/threads/")) return json({});
  if (url === "/api/analyze") {
    h.cookieAtAnalyze.push(getActiveThreadCookie());
    if (h.openDuring) setActiveThreadCookie(h.openDuring);
    const answer = (h.analyze.length > 1 ? h.analyze.shift() : h.analyze[0]) ?? { status: 200, body: {} };
    return json(answer.body, answer.status);
  }
  if (url.startsWith("/api/subscription")) return json(h.plan ? { tier: "starter", isTrial: true } : { tier: "free", isTrial: false });
  return json({}, 404);
});

const base: FirstRunData = {
  plan: true, goal: "grow", platform: "tiktok", handle: "sierra", noAccount: false,
  build: { id: "b1", kind: "account", status: "done", step: 3, videosRead: 12, avatarUrl: null, displayName: "Sierra Lane", coverUrl: null, audienceId: "aud-1", handle: "sierra", retrying: false },
  test: { status: "ready", subject: null, resultId: null, headline: null, completion: null, views: null, postedAt: null },
  email: { address: "a@b.co", confirmed: true, pending: false },
};
const readOf = (over: Partial<FirstRunData> = {}, userId = "u1"): FirstRunRead => ({ userId, confirm: null, firstRun: { ...base, ...over } });
const sent = (path: string) => h.calls.filter((c) => c.url.startsWith(path));
const posts = () => sent("/api/funnel/first-run").filter((c) => c.method === "POST");
const actions = () => posts().map((c) => (c.body as { action: string }).action);
const reads = () => sent("/api/funnel/first-run").filter((c) => c.method === "GET");
const analyzed = () => sent("/api/analyze").map((c) => c.body as { input_mode: string; video_url?: string; video_storage_path?: string });
const steps = () => __funnelBuffer().filter((e) => e.event === "funnel_step").map((e) => e.payload.step);

function Probe() {
  const f = useFirstRun();
  return (
    <div>
      <p data-testid="probe">
        {JSON.stringify({
          plan: f.read?.plan ?? null,
          test: f.read?.test.status ?? null,
          failure: f.local.testFailure,
          uploadFirst: f.local.uploadFirst,
          held: f.local.held,
          extra: f.local.extraRunning,
          sheet: f.sheetOpen,
        })}
      </p>
      <button type="button" onClick={f.refresh}>refresh</button>
      <button type="button" onClick={f.retryTest}>retry</button>
      <button type="button" onClick={() => void f.pickVideo(new File(["bytes"], "take.mp4", { type: "video/mp4" }))}>pick</button>
      <button type="button" onClick={f.openResult}>open</button>
    </div>
  );
}
const mount = () => renderWithClient(<FirstRunProvider><Probe /></FirstRunProvider>);
type ProbeView = { plan: boolean | null; test: string | null; failure: string | null; uploadFirst: boolean; held: unknown; extra: boolean; sheet: boolean };
const probe = () => JSON.parse(screen.getByTestId("probe").textContent ?? "{}") as ProbeView;
/** A moment for what would follow (the toast's own clock ticks in it, so inside `act`). */
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

beforeEach(() => {
  document.cookie = "funnel_v3=1; path=/";
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/home");
  h.calls = [];
  h.analyze = [{ status: 200, body: {} }];
  h.latest = { status: 200, body: { url: LATEST, coverUrl: null, postedAt: "2026-12-09T10:00:00.000Z", views: 604 } };
  h.plan = true;
  h.cookieAtAnalyze = [];
  h.openDuring = null;
  h.gate = null;
  h.refuseStart = false;
  h.updateUser.mockClear();
  h.upload.mockClear();
  h.push.mockClear();
  h.pathname = "/home";
  useShellStore.setState({ threadOpen: false });
  __resetFunnel();
  vi.stubGlobal("fetch", fetchStub);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  clearHeld();
  setHeldUser(null);
  clearActiveThreadCookie();
  vi.unstubAllGlobals();
  document.cookie = "funnel_v3=; path=/; max-age=0";
});

describe("FirstRunProvider", () => {
  it("v3 off for this browser: no read at all, every field inert", async () => {
    document.cookie = "funnel_v3=; path=/; max-age=0";
    h.read = readOf();
    mount();
    await settle();
    expect(sent("/api/funnel/first-run")).toEqual([]);
    expect(probe()).toMatchObject({ plan: null, test: null, failure: null });
    expect(firstRunHoldOn()).toBe(false);
  });

  it("without the provider every field is inert", () => {
    renderWithClient(<Probe />);
    expect(probe()).toEqual({ plan: null, test: null, failure: null, uploadFirst: false, held: null, extra: false, sheet: false });
  });

  it("audience ready, no Test yet: runs the first Test once on the latest post, the lead stamped first", async () => {
    h.read = readOf();
    mount();
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(1));
    // The Test's own requests and the lead's stamp, in order (the reads and the analytics beacon left out).
    const flow = h.calls.filter((c) => /^\/api\/(account-posts|threads|analyze)/.test(c.url) || (c.url.startsWith("/api/funnel/first-run") && c.method === "POST"));
    expect(flow.map((c) => `${c.method} ${c.url.split("?")[0]}`)).toEqual([
      "GET /api/account-posts/latest",
      "POST /api/funnel/first-run",
      "POST /api/threads/new",
      "PATCH /api/threads/t1",
      "POST /api/analyze",
    ]);
    expect(sent("/api/analyze")[0]!.body).toMatchObject({ input_mode: "video_url", video_url: LATEST });
    expect(actions()).toEqual(["test_started"]);
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await settle();
    expect(sent("/api/analyze")).toHaveLength(1);
    // A run that answered no id is not a failure: the read says "running" (until its give-up).
    expect(probe()).toMatchObject({ test: "running", failure: null });
  });

  it("the run names its result: test_done with that id, then the read; the hold is off once the Test is sent", async () => {
    h.analyze = [{ status: 200, body: { id: "r1" } }];
    h.read = readOf();
    mount();
    await waitFor(() => expect(actions()).toEqual(["test_started", "test_done"]));
    expect(posts()[1]!.body).toEqual({ action: "test_done", resultId: "r1" });
    const doneAt = h.calls.indexOf(posts()[1]!);
    await waitFor(() => expect(h.calls.slice(doneAt + 1).some((c) => c.method === "GET" && c.url.startsWith("/api/funnel/first-run"))).toBe(true));
    await waitFor(() => expect(probe().test).toBe("done"));
    expect(firstRunHoldOn()).toBe(false);
    // On Home the card turns into the result, which says it: no toast.
    await settle();
    expect(screen.queryByText("Your first result is in")).toBeNull();
    expect(steps()).toEqual(["home_first_run", "first_test_sent"]);
  });

  it("a latest post that is a photo: test_failed, the card becomes the upload for good, no second run", async () => {
    h.read = readOf();
    h.analyze = [{ status: 422, body: { cause: "postIsPhoto" } }];
    mount();
    await waitFor(() => expect(probe().failure).toBe("untestable"));
    expect(probe().uploadFirst).toBe(true);
    expect(actions()).toEqual(["test_started", "test_failed"]);
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await settle();
    expect(sent("/api/analyze")).toHaveLength(1);
    // The hold stays on: a Test from the field is then the first Test, at once (never swallowed).
    expect(firstRunHoldOn()).toBe(true);
    h.analyze = [{ status: 200, body: { id: "r1" } }];
    act(() => {
      holdLinkForFirstRun(EXTRA); // as the composer holds a Test from the field
    });
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(2));
    expect(analyzed()[1]).toMatchObject({ input_mode: "video_url", video_url: EXTRA });
  });

  it("no latest post: no_latest, the upload is the first Test, nothing stamped", async () => {
    h.read = readOf();
    h.latest = { status: 404, body: { error: "no_posts" } };
    mount();
    await waitFor(() => expect(probe().failure).toBe("no_latest"));
    expect(probe().uploadFirst).toBe(true);
    expect(actions()).toEqual([]);
    expect(sent("/api/analyze")).toHaveLength(0);
  });

  it("the upload after a refused latest post fails: 'failed', the same video held again; Try again plays that video, not the latest post", async () => {
    h.read = readOf();
    h.analyze = [
      { status: 422, body: { cause: "postIsPhoto" } },
      { status: 500, body: {} },
      { status: 200, body: { id: "r2" } },
    ];
    mount();
    await waitFor(() => expect(probe().failure).toBe("untestable"));

    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(2));
    await waitFor(() => expect(probe().failure).toBe("failed"));
    const second = analyzed()[1]!;
    expect(second).toMatchObject({ input_mode: "video_upload", video_storage_path: expect.stringMatching(/^u1\/[\w-]+\.mp4$/) });
    // Still the upload card (uploadFirst kept); the same video is held for Try again; nothing runs on its own.
    expect(probe().uploadFirst).toBe(true);
    expect(readHeld()).toEqual({ kind: "upload", storagePath: second.video_storage_path, platform: "tiktok" });
    expect(actions()).toEqual(["test_started", "test_failed", "test_started", "test_failed"]);
    await settle();
    expect(sent("/api/analyze")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "retry" }));
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(3));
    expect(analyzed()[2]).toMatchObject({ input_mode: "video_upload", video_storage_path: second.video_storage_path });
    await waitFor(() => expect(actions().slice(-2)).toEqual(["test_started", "test_done"]));
    expect(sent("/api/account-posts/latest")).toHaveLength(1);
    expect(probe().uploadFirst).toBe(true);
  });

  it("an upload that is itself refused: 'failed' (never the latest post's line), not held again", async () => {
    setHeldUser("u1");
    writeHeld({ kind: "upload", storagePath: "u1/take.mp4", platform: "tiktok" });
    h.read = readOf({ noAccount: true, platform: null, handle: null, build: { ...base.build!, kind: "described", handle: null } });
    h.analyze = [{ status: 422, body: { cause: "postIsPhoto" } }];
    mount();
    await waitFor(() => expect(probe().failure).toBe("failed"));
    expect(analyzed()[0]).toMatchObject({ input_mode: "video_upload", video_storage_path: "u1/take.mp4" });
    expect(readHeld()).toBeNull();
    expect(probe().uploadFirst).toBe(false);
    expect(sent("/api/account-posts/latest")).toHaveLength(0);
  });

  it("a link from the field as the first video: failed, held again (never the latest post's line)", async () => {
    setHeldUser("u1");
    holdLinkForFirstRun("https://www.tiktok.com/@sierra/video/7000000000000000001");
    h.read = readOf({ noAccount: true, platform: null, handle: null, build: { ...base.build!, kind: "described", handle: null } });
    h.analyze = [{ status: 500, body: {} }];
    mount();
    await waitFor(() => expect(probe().failure).toBe("failed"));
    expect(analyzed()[0]).toMatchObject({ input_mode: "video_url", video_url: "https://www.tiktok.com/@sierra/video/7000000000000000001" });
    expect(readHeld()).toEqual({ kind: "link", url: "https://www.tiktok.com/@sierra/video/7000000000000000001" });
    expect(probe().uploadFirst).toBe(false);
    await settle();
    expect(sent("/api/analyze")).toHaveLength(1);
  });

  it("the hold is on while the audience builds", async () => {
    h.read = readOf({ build: { ...base.build!, status: "running", step: 1, audienceId: null }, test: { ...base.test, status: "waiting" } });
    mount();
    await waitFor(() => expect(firstRunHoldOn()).toBe(true));
    expect(sent("/api/analyze")).toHaveLength(0);
  });

  it("a held video goes right after the first Test, then it is no longer held", async () => {
    setHeldUser("u1");
    holdLinkForFirstRun("https://www.tiktok.com/@sierra/video/7000000000000000001");
    h.read = readOf();
    mount();
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(2));
    expect(analyzed().map((c) => c.video_url)).toEqual([LATEST, "https://www.tiktok.com/@sierra/video/7000000000000000001"]);
    expect(readHeld()).toBeNull();
    expect(await screen.findByText("Your video's result is in")).toBeTruthy();
  });

  it("a Test another account held in this browser never runs on this audience", async () => {
    setHeldUser("u0");
    holdLinkForFirstRun("https://www.tiktok.com/@other/video/7000000000000000009");
    setHeldUser(null);
    h.read = readOf();
    mount();
    await waitFor(() => expect(sent("/api/analyze")).toHaveLength(1));
    await settle();
    expect(analyzed().map((c) => c.video_url)).toEqual([LATEST]);
    expect(window.localStorage.getItem("attila.firstRun.held")).toBeNull();
  });

  it("a video picked while the audience builds is held for it (\"Runs when your audience is ready\")", async () => {
    h.read = readOf({ build: { ...base.build!, status: "running", step: 1, audienceId: null }, test: { ...base.test, status: "waiting" } });
    mount();
    await waitFor(() => expect(firstRunHoldOn()).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "pick" }));
    expect(await screen.findByText("Runs when your audience is ready")).toBeTruthy();
    expect(readHeld()).toMatchObject({ kind: "upload", platform: "tiktok" });
    expect(probe().held).toMatchObject({ kind: "upload" });
    expect(sent("/api/analyze")).toHaveLength(0);
  });

  it("an unconfirmed email: the claim code is asked once", async () => {
    h.read = readOf({ build: { ...base.build!, status: "running", audienceId: null }, test: { ...base.test, status: "waiting" }, email: { address: "a@b.co", confirmed: false, pending: false } });
    mount();
    await waitFor(() => expect(h.updateUser).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await settle();
    expect(h.updateUser).toHaveBeenCalledTimes(1);
    expect(h.updateUser).toHaveBeenCalledWith({ email: "a@b.co" });
  });

  describe("the toasts (design pass 2026-12-11, F5)", () => {
    const result = { test: { ...base.test, status: "done" as const, subject: "latest" as const, resultId: "r1", headline: "A third leave by 0:03.", completion: 20 } };
    const running = { test: { ...base.test, status: "running" as const } };
    /** The first Test is out (another tab's, or before a reload) as this tab first reads; then its result lands. */
    async function lands() {
      await waitFor(() => expect(probe().test).toBe("running"));
      h.read = readOf(result);
      fireEvent.click(screen.getByRole("button", { name: "refresh" }));
      await waitFor(() => expect(probe().test).toBe("done"));
    }

    it("the first result lands off Home: one toast; View stamps it, counts it and goes to the result", async () => {
      h.pathname = "/library";
      h.read = readOf(running);
      mount();
      await lands();
      expect(await screen.findByText("Your first result is in")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "View" }));
      expect(h.push).toHaveBeenCalledWith(resultHref("r1"));
      await waitFor(() => expect(actions()).toEqual(["result_seen"]));
      expect(steps()).toContain("first_result_seen");
    });

    it("it lands on Home: no toast, and it is spent (a later page does not say it)", async () => {
      h.read = readOf(running);
      const first = mount();
      await lands();
      await settle();
      expect(screen.queryByText("Your first result is in")).toBeNull();
      first.unmount();
      h.pathname = "/library";
      mount();
      await waitFor(() => expect(probe().test).toBe("done"));
      await settle();
      expect(screen.queryByText("Your first result is in")).toBeNull();
    });

    it("already in at this tab's first read, the shell taking /home for a chat at that moment (it rehydrates): no toast, and spent", async () => {
      useShellStore.setState({ threadOpen: true });
      h.read = readOf(result);
      const first = mount();
      await waitFor(() => expect(probe().test).toBe("done"));
      await settle();
      expect(screen.queryByText("Your first result is in")).toBeNull();
      act(() => useShellStore.setState({ threadOpen: false }));
      await settle();
      expect(screen.queryByText("Your first result is in")).toBeNull();
      first.unmount();
      // Spent: off Home later, it is not said either.
      h.pathname = "/library";
      mount();
      await waitFor(() => expect(probe().test).toBe("done"));
      await settle();
      expect(screen.queryByText("Your first result is in")).toBeNull();
    });

    it("already in at this tab's first read, off Home: no toast (it did not arrive here)", async () => {
      h.pathname = "/library";
      h.read = readOf(result);
      mount();
      await waitFor(() => expect(probe().test).toBe("done"));
      await settle();
      expect(screen.queryByText("Your first result is in")).toBeNull();
    });

    it("once per result: said off Home, not again on the next page", async () => {
      h.pathname = "/library";
      h.read = readOf(running);
      const first = mount();
      await lands();
      expect(await screen.findByText("Your first result is in")).toBeTruthy();
      first.unmount();
      h.pathname = "/discover";
      h.read = readOf(running);
      mount();
      await lands();
      await settle();
      expect(screen.queryByText("Your first result is in")).toBeNull();
    });

    it("lands on /home with a chat open (the card is not in view): the toast", async () => {
      useShellStore.setState({ threadOpen: true });
      h.read = readOf(running);
      mount();
      await lands();
      expect(await screen.findByText("Your first result is in")).toBeTruthy();
    });

    it("the audience ready: no toast (the first Test starts by itself; Home's ring and status line say it)", async () => {
      h.read = readOf({ test: { ...base.test, status: "running" } });
      h.pathname = "/library";
      mount();
      await waitFor(() => expect(probe().test).toBe("running"));
      await settle();
      expect(screen.queryByText("Your simulated audience is ready")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  it("before the plan: the plan wait asks (not the read's poll); the read follows when it lands; the paying tab's event, no toast", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    window.history.replaceState(null, "", "/home?funnel=paid");
    h.plan = false;
    h.read = readOf({ plan: false, build: null, test: { ...base.test, status: "waiting" } });
    mount();
    await waitFor(() => expect(probe().plan).toBe(false));
    expect(reads().map((c) => c.url)).toEqual(["/api/funnel/first-run?paid=1"]);
    expect(firstRunHoldOn()).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PLAN_WAIT.totalMs + 1);
    });
    expect(reads()).toHaveLength(1);
    const asked = sent("/api/subscription").length;
    expect(asked).toBeGreaterThan(1);

    h.plan = true;
    h.read = readOf({ build: { ...base.build!, status: "queued", step: 0, videosRead: 0, audienceId: null }, test: { ...base.test, status: "waiting" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(QUIET_MS);
    });
    await waitFor(() => expect(probe().plan).toBe(true));
    expect(reads().length).toBeGreaterThanOrEqual(2);
    expect(reads().every((c) => c.url === "/api/funnel/first-run?paid=1")).toBe(true);
    // Counted, never said: the status line says the trial starts, then builds; Whop sends the receipt.
    await waitFor(() => expect(steps()).toEqual(["home_first_run", "trial_ready"]));
    expect(screen.queryByText("Trial started · $1 paid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    // Landed: the plan wait asks no more.
    const after = sent("/api/subscription").length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3 * QUIET_MS);
    });
    expect(sent("/api/subscription").length).toBe(after);
  });

  describe("across reloads, pages and tabs (fix round 1)", () => {
    const waiting = { ...base.test, status: "waiting" as const };
    const building = (over: Partial<NonNullable<FirstRunData["build"]>>) => ({ ...base.build!, ...over });
    const described = { noAccount: true, platform: null, handle: null, build: building({ kind: "described", handle: null }) };

    it.each(["running", "done"] as const)("a Test held on an earlier page goes once the read says the first Test is out (%s)", async (status) => {
      setHeldUser("u1");
      holdLinkForFirstRun(EXTRA);
      h.read = readOf({ test: { ...base.test, status, ...(status === "done" ? { subject: "latest" as const, resultId: "r1" } : {}) } });
      mount();
      await waitFor(() => expect(sent("/api/analyze")).toHaveLength(1));
      expect(analyzed()[0]).toMatchObject({ input_mode: "video_url", video_url: EXTRA });
      expect(readHeld()).toBeNull();
      await settle();
      expect(sent("/api/analyze")).toHaveLength(1);
      expect(sent("/api/account-posts/latest")).toHaveLength(0);
    });

    it("each run leaves the buyer's open chat as it was: the run's own thread only while analyze is asked", async () => {
      setActiveThreadCookie("chat-9");
      setHeldUser("u1");
      holdLinkForFirstRun(EXTRA);
      h.read = readOf();
      mount();
      await waitFor(() => expect(sent("/api/analyze")).toHaveLength(2));
      await waitFor(() => expect(screen.getByText("Your video's result is in")).toBeTruthy());
      expect(h.cookieAtAnalyze).toEqual(["t1", "t1"]);
      expect(getActiveThreadCookie()).toBe("chat-9");
    });

    it("no open chat before a run: none after; a chat the buyer opened during it is kept", async () => {
      h.read = readOf();
      const first = mount();
      await waitFor(() => expect(probe().test).toBe("running"));
      await settle();
      expect(h.cookieAtAnalyze).toEqual(["t1"]);
      expect(getActiveThreadCookie()).toBeNull();
      first.unmount();

      h.read = readOf();
      h.openDuring = "chat-new";
      mount();
      await waitFor(() => expect(probe().test).toBe("running"));
      await settle();
      expect(getActiveThreadCookie()).toBe("chat-new");
    });

    it("Try again clears the failure only once the server answered test_failed: the new start comes after it", async () => {
      h.read = readOf();
      h.analyze = [
        { status: 500, body: {} },
        { status: 200, body: { id: "r1" } },
      ];
      mount();
      await waitFor(() => expect(probe().failure).toBe("failed"));
      let answer!: () => void;
      h.gate = new Promise<void>((r) => (answer = r));
      fireEvent.click(screen.getByRole("button", { name: "retry" }));
      await settle();
      // The server has not answered: nothing starts, the card still says it did not finish.
      expect(actions()).toEqual(["test_started", "test_failed", "test_failed"]);
      expect(probe().failure).toBe("failed");
      expect(sent("/api/analyze")).toHaveLength(1);
      h.gate = null;
      answer();
      await waitFor(() => expect(actions()).toEqual(["test_started", "test_failed", "test_failed", "test_started", "test_done"]));
      expect(sent("/api/analyze")).toHaveLength(2);
    });

    it("a start the server refuses (another tab or device has the first Test): nothing runs here", async () => {
      h.read = readOf();
      h.refuseStart = true;
      mount();
      await waitFor(() => expect(probe().failure).toBe("failed"));
      expect(actions()).toEqual(["test_started"]);
      expect(sent("/api/analyze")).toHaveLength(0);
      expect(steps()).not.toContain("first_test_sent");
    });

    it("a refused start puts a video of theirs back, for Try again", async () => {
      setHeldUser("u1");
      writeHeld({ kind: "upload", storagePath: "u1/take.mp4", platform: "tiktok" });
      h.read = readOf(described);
      h.refuseStart = true;
      mount();
      await waitFor(() => expect(probe().failure).toBe("failed"));
      expect(readHeld()).toEqual({ kind: "upload", storagePath: "u1/take.mp4", platform: "tiktok" });
      await settle();
      expect(actions()).toEqual(["test_started"]);
    });

    it.each([
      ["thin", false, { build: building({ status: "thin", audienceId: null }), test: waiting }],
      ["failed, not retried", false, { build: building({ status: "failed", audienceId: null }), test: waiting }],
      ["retrying", true, { build: building({ status: "running", step: 1, retrying: true, audienceId: null }), test: waiting }],
      ["queued", true, { build: building({ status: "queued", step: 0, audienceId: null }), test: waiting }],
      ["the trial starting (no build row yet)", true, { build: null, test: waiting }],
      ["no account, before the niche", false, { noAccount: true, platform: null, handle: null, build: null, test: waiting }],
      ["ready, the first Test not sent (waiting for their video)", true, described],
      ["ready, the first Test out", false, { test: { ...base.test, status: "running" as const } }],
      ["ready, the first result in", false, { test: { ...base.test, status: "done" as const, subject: "latest" as const, resultId: "r1" } }],
      ["ready, the first Test given up", false, { test: { ...base.test, status: "failed" as const } }],
    ] as Array<[string, boolean, Partial<FirstRunData>]>)("the hold, %s: on %s", async (_, on, over) => {
      h.read = readOf(over);
      mount();
      await waitFor(() => expect(probe().test).not.toBeNull());
      await settle();
      expect(firstRunHoldOn()).toBe(on);
    });

    it("the hold goes off when this tab's first Test failed (Try again first)", async () => {
      h.read = readOf();
      h.analyze = [{ status: 500, body: {} }];
      mount();
      await waitFor(() => expect(probe().failure).toBe("failed"));
      expect(firstRunHoldOn()).toBe(false);
    });

    it("a reload remembers the latest post could not be the first Test: it is not tested again", async () => {
      h.read = readOf();
      h.analyze = [{ status: 422, body: { cause: "postIsPhoto" } }];
      const first = mount();
      await waitFor(() => expect(probe().uploadFirst).toBe(true));
      first.unmount();

      h.calls = [];
      mount();
      await waitFor(() => expect(probe().test).toBe("ready"));
      await settle();
      expect(probe().uploadFirst).toBe(true);
      expect(sent("/api/account-posts/latest")).toHaveLength(0);
      expect(sent("/api/analyze")).toHaveLength(0);
    });

    it("a reload keeps a video of theirs that failed for Try again: never run again on its own", async () => {
      h.read = readOf();
      h.analyze = [
        { status: 422, body: { cause: "postIsPhoto" } },
        { status: 500, body: {} },
        { status: 200, body: { id: "r2" } },
      ];
      const first = mount();
      await waitFor(() => expect(probe().failure).toBe("untestable"));
      fireEvent.click(screen.getByRole("button", { name: "pick" }));
      await waitFor(() => expect(probe().failure).toBe("failed"));
      const video = analyzed()[1]!.video_storage_path;
      first.unmount();

      h.calls = [];
      mount();
      await waitFor(() => expect(probe().test).toBe("ready"));
      await settle();
      expect(probe()).toMatchObject({ failure: "failed", uploadFirst: true });
      expect(sent("/api/analyze")).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: "retry" }));
      await waitFor(() => expect(sent("/api/analyze")).toHaveLength(1));
      expect(analyzed()[0]).toMatchObject({ input_mode: "video_upload", video_storage_path: video });
    });

    it("what this browser kept is this user's and this build's only", async () => {
      window.localStorage.setItem("attila.firstRun.local", JSON.stringify({ userId: "u1", buildId: "b0", uploadFirst: true, failedHeld: true }));
      h.read = readOf();
      mount();
      await waitFor(() => expect(sent("/api/analyze")).toHaveLength(1));
      expect(analyzed()[0]).toMatchObject({ video_url: LATEST });
    });
  });
});
