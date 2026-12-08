/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * The first Test and the result (spec 2026-12-07 handle-first, §1 screen 7; owner ruling 2026-12-08: the save first,
 * then any upload). Faked at the edges only: Next's router, the network (`fetch`: the facts, the latest post, the
 * threads, analyze) and Supabase's browser client (the save's auth calls, the upload's Storage). The kept answers,
 * `funnelStep`, the account card, the upload hook and the cards run.
 */
const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const auth = vi.hoisted(() => ({
  getUser: vi.fn(async () => ({ data: { user: { id: "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a" } } })),
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  linkIdentity: vi.fn(),
}));
/** Supabase Storage's `videos` bucket: what the upload hook writes to. */
const stored = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn(async () => ({ error: null })) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth, from: () => ({ upsert: async () => ({ error: null }) }), storage: { from: () => stored } }),
}));

import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { RESUME_TEST_MS } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { resultHref } from "@/lib/result/href";
import { VIDEO_MAX_BYTES } from "@/lib/video-file";
import { FunnelFlow } from "../funnel-flow";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const THREAD = "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const LATEST = "https://www.tiktok.com/@nia.tests/video/9";
const W = FUNNEL_WORDS;
const PAID: ServerFacts = { userId: USER, anonymous: true, hasPlan: true, audience: { id: AUD, createdAt: Date.now() }, latestResult: null, freeBuild: "free" };
const SAVED: ServerFacts = { ...PAID, anonymous: false };
const PENDING = { data: { user: { id: USER, email: null, new_email: "buyer@example.com", email_change_sent_at: "2026-12-08T10:00:00Z" } }, error: null };
const place = { kind: "audience" as const, audienceId: AUD, isOwn: true, render: () => <p>the audience</p> };
const creatorPlace = { ...place, isOwn: false };
const POLL_MS = 5_000;

let latest: Response;
let facts: ServerFacts;
/** analyze's answer to a body: a Response, or a throw (no answer). */
let analyze: (body: Record<string, unknown>) => Response;
const urls: string[] = [];
const bodies: Record<string, unknown>[] = [];
const keep = (answers: Record<string, unknown>) =>
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!), ...answers }));
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!);
const count = (match: (url: string) => boolean) => urls.filter(match).length;
const tested = () => count((u) => u === "/api/analyze");
const linksSent = () => bodies.filter((b) => b.input_mode === "video_url").length;
const latestReads = () => count((u) => u.startsWith("/api/account-posts/latest"));
const threadsMade = () => count((u) => u === "/api/threads/new");
/** Long enough for the flow's timers (a Test starts from one) to have run. */
const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));
const failedLine = () => screen.queryByText(W.testing.failed);
const pick = async (file = new File(["x"], "clip.mp4", { type: "video/mp4" })) => {
  fireEvent.change(await screen.findByLabelText(W.upload.pick), { target: { files: [file] } });
  return file;
};
/** The account card's save with the email code; the facts read after it say `then`. */
const save = async (then: ServerFacts = SAVED) => {
  fireEvent.change(await screen.findByLabelText(W.account.email), { target: { value: "buyer@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: W.account.send }));
  fireEvent.change(await screen.findByLabelText(W.account.code), { target: { value: "123456" } });
  facts = then;
  fireEvent.click(screen.getByRole("button", { name: W.account.save }));
  await waitFor(() => expect(screen.queryByRole("heading", { name: W.account.title })).toBeNull());
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow", audienceId: AUD, buildStartedAt: Date.now() - 90_000, paidAt: Date.now() - 5_000 }));
  latest = new Response(JSON.stringify({ url: LATEST, coverUrl: null, postedAt: null }));
  facts = PAID;
  analyze = () => new Response("{}");
  urls.length = 0;
  bodies.length = 0;
  auth.updateUser.mockResolvedValue(PENDING);
  auth.verifyOtp.mockResolvedValue({ error: null });
  stored.upload.mockResolvedValue({ data: { path: "x" }, error: null });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    if (url.startsWith("/api/account-posts/latest")) return latest.clone();
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: THREAD }));
    if (url === "/api/funnel/state") return new Response(JSON.stringify(facts));
    if (url === "/api/analyze") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      return analyze(body);
    }
    return new Response("{}");
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  router.push.mockReset();
  router.replace.mockReset();
  stored.upload.mockReset();
  for (const fn of [auth.updateUser, auth.verifyOtp]) fn.mockReset();
  document.cookie = "maven_active_thread=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("after paying: the save first, the Test of the latest post under it", () => {
  it("own path: the latest post is tested on the new audience under 'Save your account', in a thread made the open one", async () => {
    render(<FunnelFlow facts={PAID} place={place} />);
    expect(await screen.findByRole("heading", { name: W.account.title })).toBeTruthy();
    await waitFor(() => expect(urls).toContain("/api/analyze"));
    expect(urls).toContain("/api/account-posts/latest?platform=tiktok");
    expect(urls).toContain(`/api/threads/${THREAD}`);
    expect(bodies[0]).toEqual({ input_mode: "video_url", video_url: LATEST, content_type: "video", thread_id: THREAD });
    expect(document.cookie).toContain(`maven_active_thread=${THREAD}`);
    expect(kept()).toMatchObject({ userId: USER, testThreadId: THREAD, testStartedAt: expect.any(Number) });
    // still the save on screen
    expect(screen.getByRole("heading", { name: W.account.title })).toBeTruthy();
  });
  it("own path, no latest post (404) while the save is up: still the save; after it, the upload card", async () => {
    latest = new Response(JSON.stringify({ error: "no_posts" }), { status: 404 });
    render(<FunnelFlow facts={PAID} place={place} />);
    await waitFor(() => expect(latestReads()).toBe(1));
    await settle();
    expect(screen.getByRole("heading", { name: W.account.title })).toBeTruthy();
    expect(screen.queryByText(W.upload.missingLatest)).toBeNull();
    await save();
    expect(await screen.findByText(W.upload.missingLatest)).toBeTruthy();
    expect(tested()).toBe(0);
  });
  it("creator path: the save, then the upload card, then the Test of that upload, then the result", async () => {
    keep({ isOwn: false });
    render(<FunnelFlow facts={PAID} place={creatorPlace} />);
    expect(await screen.findByRole("heading", { name: W.account.title })).toBeTruthy();
    await settle();
    expect(screen.queryByText(W.upload.creatorLead("nia.tests"))).toBeNull();
    await save();
    expect(await screen.findByText(W.upload.creatorLead("nia.tests"))).toBeTruthy();
    const file = await pick();
    await waitFor(() => expect(tested()).toBe(1));
    const path = stored.upload.mock.calls[0]![0] as string;
    expect(path).toMatch(new RegExp(`^${USER}/.+\\.mp4$`));
    expect(stored.upload.mock.calls[0]![1]).toBe(file);
    expect(bodies[0]).toEqual({ input_mode: "video_upload", video_storage_path: path, content_type: "video", thread_id: THREAD });
    expect(latestReads()).toBe(0);
    expect(await screen.findByText(W.testing.running)).toBeTruthy();
  });
  it("the result made in this funnel opens in the page's place (Back leaves the funnel), and the answers are cleared", async () => {
    const saved = { ...SAVED, latestResult: { id: "res-1", createdAt: Date.now() } };
    keep({ testStartedAt: Date.now() - 10_000 });
    render(<FunnelFlow facts={saved} place={place} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(resultHref("res-1")));
    expect(router.push).not.toHaveBeenCalled();
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
});

describe("the first Test: once, on the audience page", () => {
  it("a result in before the save: the save first, and no Test started for it", async () => {
    render(<FunnelFlow facts={{ ...PAID, latestResult: { id: "res-1", createdAt: Date.now() } }} place={place} />);
    expect(await screen.findByRole("heading", { name: W.account.title })).toBeTruthy();
    await settle();
    expect(latestReads()).toBe(0);
    expect(tested()).toBe(0);
    expect(router.replace).not.toHaveBeenCalled();
  });
  it("on the build page (which opens the audience page at once): no Test from there", async () => {
    render(<FunnelFlow facts={PAID} place={{ kind: "build" }} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    await settle();
    expect(latestReads()).toBe(0);
  });
  it("Instagram: the latest Instagram post is read", async () => {
    keep({ platform: "instagram" });
    latest = new Response(JSON.stringify({ url: "https://www.instagram.com/reel/C9xYz12/", coverUrl: null, postedAt: null }));
    render(<FunnelFlow facts={PAID} place={place} />);
    await waitFor(() => expect(tested()).toBe(1));
    expect(urls).toContain("/api/account-posts/latest?platform=instagram");
    expect(bodies[0]).toMatchObject({ input_mode: "video_url", video_url: "https://www.instagram.com/reel/C9xYz12/" });
  });
});

describe("a Test the server failed: said after the save, kept, Try again in the same thread", () => {
  it("saved: says so; Try again reads the latest post and runs it again, in the same thread (no second thread)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyze = () => new Response("{}", { status: 500 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.getByRole("heading", { name: W.testing.title(true) })).toBeTruthy();
    expect(screen.getByRole("button", { name: W.testing.upload })).toBeTruthy();
    expect(kept()).toMatchObject({ userId: USER, testFailed: true, testThreadId: THREAD });
    analyze = () => new Response("{}");
    fireEvent.click(screen.getByRole("button", { name: W.testing.retry }));
    await waitFor(() => expect(tested()).toBe(2));
    expect(latestReads()).toBe(2);
    expect(threadsMade()).toBe(1);
    expect(count((u) => u === `/api/threads/${THREAD}`)).toBe(2);
    expect(bodies[1]).toMatchObject({ thread_id: THREAD });
    await waitFor(() => expect(screen.getByText(W.testing.running)).toBeTruthy());
    expect(kept().testFailed).toBeUndefined();
  });
  it("kept: a reload shows the failure at once (not 'Testing…' until the Test's time is up), and starts nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyze = () => new Response("{}", { status: 500 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    cleanup();
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: W.testing.retry })).toBeTruthy();
    await settle();
    expect(tested()).toBe(1);
  });
  it("under the save: nothing again by itself; right after the save, the failure and Try again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyze = () => new Response("{}", { status: 500 });
    render(<FunnelFlow facts={PAID} place={place} />);
    await waitFor(() => expect(kept().testFailed).toBe(true));
    await settle();
    expect(screen.getByRole("heading", { name: W.account.title })).toBeTruthy();
    expect(tested()).toBe(1);
    await save();
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: W.testing.retry })).toBeTruthy();
    expect(tested()).toBe(1);
  });
  it("the latest post could not be read (not missing): a failure, not the upload card; Try again reads it again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    latest = new Response("{}", { status: 500 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.queryByText(W.upload.missingLatest)).toBeNull();
    expect(tested()).toBe(0);
    latest = new Response(JSON.stringify({ url: LATEST, coverUrl: null, postedAt: null }));
    fireEvent.click(screen.getByRole("button", { name: W.testing.retry }));
    await waitFor(() => expect(tested()).toBe(1));
  });
});

describe("a Test that got no answer may still run: its result is waited for, never a second Test", () => {
  it("the request dies while the save is up; after the save the poll finds the result, which opens; one Test", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    analyze = () => {
      throw new TypeError("Load failed");
    };
    render(<FunnelFlow facts={PAID} place={place} />);
    await waitFor(() => expect(tested()).toBe(1));
    await settle();
    expect(kept().testStartedAt).toEqual(expect.any(Number));
    expect(kept().testFailed).toBeUndefined();
    await save();
    expect(await screen.findByText(W.testing.running)).toBeTruthy();
    expect(failedLine()).toBeNull();
    facts = { ...SAVED, latestResult: { id: "res-3", createdAt: Date.now() } };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS);
    });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(resultHref("res-3")));
    expect(tested()).toBe(1);
  });
  it("the request dies and no result comes: 'Testing…' until the Test is past its time, then the failure and Try again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    analyze = () => {
      throw new TypeError("Load failed");
    };
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    await waitFor(() => expect(tested()).toBe(1));
    expect(await screen.findByText(W.testing.running)).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RESUME_TEST_MS - 30_000);
    });
    expect(failedLine()).toBeNull();
    expect(screen.queryByRole("button", { name: W.testing.retry })).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000 + 15_000);
    });
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: W.testing.retry })).toBeTruthy();
    expect(tested()).toBe(1);
    expect(kept().testFailed).toBeUndefined();
  });
  it("a gateway's 504 is waited on the same way: no failure shown at once", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    analyze = () => new Response("", { status: 504 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    await waitFor(() => expect(tested()).toBe(1));
    await settle();
    expect(screen.getByText(W.testing.running)).toBeTruthy();
    expect(failedLine()).toBeNull();
  });
});

/** analyze's 422 for a link whose video could not be read, with its cause (run-failure.ts `linkReadFailureCause`). */
const unread = (cause: string | null) => new Response(JSON.stringify({ error: "Couldn’t finish that read. Nothing was charged.", cause }), { status: 422 });

describe("own path: a latest post analyze cannot test (422)", () => {
  it("for good (a photo post), under the save: still the save; after it, the upload card with its own lead; the link is never sent again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyze = (body) => (body.input_mode === "video_url" ? unread("postIsPhoto") : new Response("{}", { status: 500 }));
    render(<FunnelFlow facts={PAID} place={place} />);
    await waitFor(() => expect(kept().latestUntestable).toBe(true));
    await settle();
    expect(screen.getByRole("heading", { name: W.account.title })).toBeTruthy();
    expect(screen.queryByText(W.upload.latestUntestable)).toBeNull();
    await save();
    expect(await screen.findByText(W.upload.latestUntestable)).toBeTruthy();
    // the upload's Test fails too: Try again goes back to the upload, not to the link
    await pick();
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    // already the upload path: Try again is the upload, so no second button for it
    expect(screen.queryByRole("button", { name: W.testing.upload })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: W.testing.retry }));
    expect(await screen.findByText(W.upload.latestUntestable)).toBeTruthy();
    // a reload: still the upload, still no link
    cleanup();
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.upload.latestUntestable)).toBeTruthy();
    await settle();
    expect(linksSent()).toBe(1);
    expect(latestReads()).toBe(1);
    expect(tested()).toBe(2);
  });
  it("for now (the usage cap): the failure and Try again, which sends the same link again (no upload card)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyze = () => unread("upstreamLimit");
    render(<FunnelFlow facts={PAID} place={place} />);
    await waitFor(() => expect(kept().testFailed).toBe(true));
    expect(kept().latestUntestable).toBeUndefined();
    await save();
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.queryByText(W.upload.latestUntestable)).toBeNull();
    analyze = () => new Response("{}");
    fireEvent.click(screen.getByRole("button", { name: W.testing.retry }));
    await waitFor(() => expect(linksSent()).toBe(2));
    expect(bodies.map((b) => b.video_url)).toEqual([LATEST, LATEST]);
    expect(screen.queryByText(W.upload.latestUntestable)).toBeNull();
    expect(await screen.findByText(W.testing.running)).toBeTruthy();
  });
  it("for now, again and again (Instagram's CDN refused, the cap): 'Upload a video instead' leaves the link for good, a reload included", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyze = () => unread("downloadFailed");
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: W.testing.retry })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.testing.upload }));
    expect(await screen.findByText(W.upload.latestUntestable)).toBeTruthy();
    const title = screen.getByRole("heading", { name: W.upload.title });
    await waitFor(() => expect(document.activeElement).toBe(title));
    expect(kept()).toMatchObject({ userId: USER, latestUntestable: true });
    expect(kept().testFailed).toBeUndefined();
    expect(kept().testStartedAt).toBeUndefined();
    cleanup();
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.upload.latestUntestable)).toBeTruthy();
    await settle();
    expect(linksSent()).toBe(1);
    expect(latestReads()).toBe(1);
    // the upload path goes on: the upload, then its Test
    analyze = () => new Response("{}");
    await pick();
    await waitFor(() => expect(tested()).toBe(2));
    expect(bodies[1]).toMatchObject({ input_mode: "video_upload" });
    expect(linksSent()).toBe(1);
  });
});

describe("uploads", () => {
  it("ran past its time on the creator path: Try again goes back to the upload (not to a latest post)", async () => {
    keep({ isOwn: false, testStartedAt: Date.now() - RESUME_TEST_MS - 1_000 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={creatorPlace} />);
    expect(await screen.findByText(W.testing.failed)).toBeTruthy();
    expect(screen.getByRole("heading", { name: W.testing.title(false) })).toBeTruthy();
    // the creator path's Test is already an upload: no second way to one
    expect(screen.queryByRole("button", { name: W.testing.upload })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: W.testing.retry }));
    expect(await screen.findByText(W.upload.creatorLead("nia.tests"))).toBeTruthy();
    await settle();
    expect(latestReads()).toBe(0);
    expect(tested()).toBe(0);
  });
  it("an upload Storage refuses (not for its size): the card says so, no Test; the same video again goes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // supabase-js's StorageApiError, as `upload` returns it (storage-js 2.95.3 lib/common/errors.ts, fetch.ts)
    stored.upload.mockResolvedValueOnce({
      data: null,
      error: { name: "StorageApiError", message: "new row violates row-level security policy", status: 403, statusCode: "403" },
    });
    keep({ isOwn: false });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={creatorPlace} />);
    const file = await pick();
    await waitFor(() => expect(document.querySelector("[data-funnel-upload-failed]")!.textContent).toBe(W.upload.failed));
    expect(tested()).toBe(0);
    await pick(file);
    await waitFor(() => expect(tested()).toBe(1));
    expect(stored.upload).toHaveBeenCalledTimes(2);
  });
  it("a file over the upload limit is never sent: 'too big' in the card, and another file then goes", async () => {
    keep({ isOwn: false });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={creatorPlace} />);
    const big = new File(["x"], "long.mov", { type: "video/quicktime" });
    Object.defineProperty(big, "size", { value: VIDEO_MAX_BYTES + 1 });
    await pick(big);
    const line = () => document.querySelector("[data-funnel-upload-failed]")!;
    await waitFor(() => expect(line().textContent).toBe("That video is over 200 MB. Choose a smaller one."));
    expect(line().getAttribute("role")).toBe("status");
    expect(stored.upload).not.toHaveBeenCalled();
    expect(tested()).toBe(0);
    // the picker is ready for another file, which goes
    expect((screen.getByRole("button", { name: W.upload.pick }) as HTMLButtonElement).disabled).toBe(false);
    const small = await pick();
    await waitFor(() => expect(tested()).toBe(1));
    expect(stored.upload).toHaveBeenCalledTimes(1);
    expect(stored.upload.mock.calls[0]![1]).toBe(small);
  });
  it("Storage refuses the file for its size (413: the project's own cap, below the bucket's): 'too big', not 'didn't finish'", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    keep({ isOwn: false });
    facts = SAVED;
    // Storage's JSON answer, then a 413 with no JSON (a gateway's), as storage-js builds each error
    stored.upload
      .mockResolvedValueOnce({
        data: null,
        error: { name: "StorageApiError", message: "The object exceeded the maximum allowed size", status: 413, statusCode: "413" },
      })
      .mockResolvedValueOnce({ data: null, error: { name: "StorageApiError", message: "HTTP 413 error", status: 413, statusCode: "413" } });
    render(<FunnelFlow facts={SAVED} place={creatorPlace} />);
    const line = () => document.querySelector("[data-funnel-upload-failed]")!.textContent;
    const file = await pick();
    await waitFor(() => expect(line()).toBe(W.upload.tooBig("200 MB")));
    await pick(file);
    await waitFor(() => expect(stored.upload).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(line()).toBe(W.upload.tooBig("200 MB")));
    expect(screen.queryByText(W.upload.failed)).toBeNull();
    expect(tested()).toBe(0);
  });
  it("a reload mid-Test: no second Test; the facts are read every few seconds, and the result opens once", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    keep({ testStartedAt: Date.now() - 20_000 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(W.testing.running)).toBeTruthy();
    facts = { ...SAVED, latestResult: { id: "res-2", createdAt: Date.now() } };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POLL_MS);
    });
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(resultHref("res-2")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(tested()).toBe(0);
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
});
