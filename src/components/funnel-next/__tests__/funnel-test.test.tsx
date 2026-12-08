/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/paywall/open", () => ({ waitForPlan: vi.fn(async () => true) }));
const upload = vi.hoisted(() => vi.fn(async (_file: File, _userId: string) => "u1/abc.mp4"));
vi.mock("@/hooks/use-video-upload", () => ({ useVideoUpload: () => ({ progress: undefined, upload, abort: vi.fn(), reset: vi.fn() }) }));

import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { RESUME_TEST_MS } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { resultHref } from "@/lib/result/href";
import { FunnelFlow } from "../funnel-flow";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const PAID: ServerFacts = { userId: USER, anonymous: true, hasPlan: true, audience: { id: AUD, createdAt: Date.now() }, latestResult: null, freeBuild: "free" };
const place = { kind: "audience" as const, audienceId: AUD, isOwn: true, render: () => <p>the audience</p> };
let latest: Response;
let facts: ServerFacts;
let analyzeStatus: number;
const urls: string[] = [];
const bodies: Record<string, unknown>[] = [];
const keep = (answers: Record<string, unknown>) =>
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!), ...answers }));
const count = (match: (url: string) => boolean) => urls.filter(match).length;
const tested = () => count((u) => u === "/api/analyze");
const latestReads = () => count((u) => u.startsWith("/api/account-posts/latest"));
/** Long enough for the flow's timers (a Test starts from one) to have run. */
const settle = () => act(async () => new Promise((r) => setTimeout(r, 50)));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow", audienceId: AUD, buildStartedAt: Date.now() - 90_000, paidAt: Date.now() - 5_000 }));
  latest = new Response(JSON.stringify({ url: "https://www.tiktok.com/@nia.tests/video/9", coverUrl: null, postedAt: null }));
  facts = PAID;
  analyzeStatus = 200;
  urls.length = 0;
  bodies.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    urls.push(url);
    if (url.startsWith("/api/account-posts/latest")) return latest.clone();
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: "th1" }));
    if (url === "/api/funnel/state") return new Response(JSON.stringify(facts));
    if (url === "/api/analyze") {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response("{}", { status: analyzeStatus });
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
  upload.mockReset();
  upload.mockImplementation(async () => "u1/abc.mp4");
});

describe("after paying: the Test runs while the account is saved", () => {
  it("own path: the latest post is tested on the new audience under 'Save your account'", async () => {
    render(<FunnelFlow facts={PAID} place={place} />);
    expect(await screen.findByRole("heading", { name: FUNNEL_WORDS.account.title })).toBeTruthy();
    await waitFor(() => expect(urls).toContain("/api/analyze"));
    expect(urls).toContain("/api/account-posts/latest?platform=tiktok");
  });
  it("the latest post is missing: the upload card instead", async () => {
    latest = new Response(JSON.stringify({ error: "no_posts" }), { status: 404 });
    render(<FunnelFlow facts={PAID} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.upload.missingLatest)).toBeTruthy();
    expect(urls).not.toContain("/api/analyze");
  });
  it("creator path: 'Upload your video' comes first, then the Test of that upload", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!), isOwn: false }));
    render(<FunnelFlow facts={PAID} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.upload.creatorLead("nia.tests"))).toBeTruthy();
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });
    fireEvent.change(screen.getByLabelText(FUNNEL_WORDS.upload.pick), { target: { files: [file] } });
    await waitFor(() => expect(urls).toContain("/api/analyze"));
    expect(urls.some((u) => u.startsWith("/api/account-posts/latest"))).toBe(false);
  });
  it("the result made in this funnel opens, and the answers are cleared", async () => {
    const saved = { ...PAID, anonymous: false, latestResult: { id: "res-1", createdAt: Date.now() } };
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!), testStartedAt: Date.now() - 10_000 }));
    render(<FunnelFlow facts={saved} place={place} />);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(resultHref("res-1")));
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
});

describe("the first Test: once, on the audience page, and Try again", () => {
  const SAVED: ServerFacts = { ...PAID, anonymous: false };

  it("a result in before the save: the save first, and no Test started for it", async () => {
    render(<FunnelFlow facts={{ ...PAID, latestResult: { id: "res-1", createdAt: Date.now() } }} place={place} />);
    expect(await screen.findByRole("heading", { name: FUNNEL_WORDS.account.title })).toBeTruthy();
    await settle();
    expect(latestReads()).toBe(0);
    expect(tested()).toBe(0);
    expect(router.push).not.toHaveBeenCalled();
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
  it("saved: a Test that did not finish says so; Try again reads the latest post and runs it again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyzeStatus = 500;
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.testing.failed)).toBeTruthy();
    expect(screen.getByRole("heading", { name: FUNNEL_WORDS.testing.title(true) })).toBeTruthy();
    expect(tested()).toBe(1);
    analyzeStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: FUNNEL_WORDS.testing.retry }));
    await waitFor(() => expect(tested()).toBe(2));
    expect(latestReads()).toBe(2);
    await waitFor(() => expect(screen.getByText(FUNNEL_WORDS.testing.running)).toBeTruthy());
    expect(screen.queryByRole("button", { name: FUNNEL_WORDS.testing.retry })).toBeNull();
  });
  it("the latest post could not be read (not missing): the Test did not finish, and Try again reads it again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    latest = new Response("{}", { status: 500 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.testing.failed)).toBeTruthy();
    expect(screen.queryByText(FUNNEL_WORDS.upload.missingLatest)).toBeNull();
    expect(tested()).toBe(0);
    latest = new Response(JSON.stringify({ url: "https://www.tiktok.com/@nia.tests/video/9", coverUrl: null, postedAt: null }));
    fireEvent.click(screen.getByRole("button", { name: FUNNEL_WORDS.testing.retry }));
    await waitFor(() => expect(tested()).toBe(1));
  });
  it("a Test that did not finish under the save: no second Test by itself while the save is up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    analyzeStatus = 500;
    render(<FunnelFlow facts={PAID} place={place} />);
    await waitFor(() => expect(tested()).toBe(1));
    await settle();
    expect(screen.getByRole("heading", { name: FUNNEL_WORDS.account.title })).toBeTruthy();
    expect(tested()).toBe(1);
  });
  it("ran past its time on the creator path: Try again goes back to the upload (not to a latest post)", async () => {
    keep({ isOwn: false, testStartedAt: Date.now() - RESUME_TEST_MS - 1_000 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={{ ...place, isOwn: false }} />);
    expect(await screen.findByText(FUNNEL_WORDS.testing.failed)).toBeTruthy();
    expect(screen.getByRole("heading", { name: FUNNEL_WORDS.testing.title(false) })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: FUNNEL_WORDS.testing.retry }));
    expect(await screen.findByText(FUNNEL_WORDS.upload.creatorLead("nia.tests"))).toBeTruthy();
    await settle();
    expect(latestReads()).toBe(0);
    expect(tested()).toBe(0);
  });
  it("an upload that did not finish: the card says so, no Test; the same video again goes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    upload.mockRejectedValueOnce(new Error("storage refused"));
    keep({ isOwn: false });
    render(<FunnelFlow facts={PAID} place={{ ...place, isOwn: false }} />);
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });
    const picker = await screen.findByLabelText(FUNNEL_WORDS.upload.pick);
    fireEvent.change(picker, { target: { files: [file] } });
    await waitFor(() => expect(document.querySelector("[data-funnel-upload-failed]")!.textContent).toBe(FUNNEL_WORDS.upload.failed));
    expect(tested()).toBe(0);
    fireEvent.change(picker, { target: { files: [file] } });
    await waitFor(() => expect(tested()).toBe(1));
    expect(upload).toHaveBeenCalledWith(file, USER);
  });
  it("a reload mid-Test: no second Test; the facts are read every few seconds, and the result opens once", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    keep({ testStartedAt: Date.now() - 20_000 });
    facts = SAVED;
    render(<FunnelFlow facts={SAVED} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.testing.running)).toBeTruthy();
    facts = { ...SAVED, latestResult: { id: "res-2", createdAt: Date.now() } };
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_000);
    });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(resultHref("res-2")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(tested()).toBe(0);
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
});
