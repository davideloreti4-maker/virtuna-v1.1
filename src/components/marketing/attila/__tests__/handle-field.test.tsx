/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: vi.fn() }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn() }));
vi.mock("@/lib/analytics/funnel-events", () => ({ track: vi.fn() }));
const signOut = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signOut } }) }));

import { track } from "@/lib/analytics/funnel-events";
import { ensureAnonymousSession, type AnonymousSessionResult } from "@/lib/auth/anonymous";
import { goTo } from "@/lib/funnel-next/navigate";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { TRIAL } from "@/lib/pricing";
import { __resetHandleField, HandleField } from "../handle-field";
import { HandleStart } from "../handle-start";
import { ActionWords, StartLink } from "../start-link";
import { WORDS } from "../words";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const OTHER = "0d9e8f7a-6b5c-4d3e-8f1a-2b3c4d5e6f70";
const w = FUNNEL_WORDS.field;
// happy-dom keeps a cookie set with `max-age=0` (as an empty value, which still reads as a session): expire it instead.
const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
const factsBody = (f: Record<string, unknown> = {}) =>
  JSON.stringify({ userId: USER, anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free", ...f });
/** The state route answers with these facts, a fresh response per request. */
const facts = (f: Record<string, unknown>) => vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(factsBody(f)));
const unavailable = () => new Response(JSON.stringify({ error: "facts_unavailable" }), { status: 503 });
const signIn = () => {
  document.cookie = "sb-x-auth-token=abc; path=/";
};
/** the button's words: short, the trial's price (owner 2026-12-08: "Try for $1") */
const goWords = w.go(TRIAL.price);
const button = () => screen.getByRole("button", { name: goWords }) as HTMLButtonElement;
const type = (text: string) => fireEvent.change(screen.getByLabelText(w.label), { target: { value: text } });
const keep = (answers: Record<string, unknown>) => localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(answers));
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY) ?? "null");
/** How the browser says this page was reached (the Navigation Timing entry), or no entry at all. */
const arrived = (type?: string) =>
  vi.spyOn(performance, "getEntriesByType").mockImplementation((t) => (t === "navigation" && type ? [{ type } as unknown as PerformanceEntry] : []));
/** The page shown again from the back/forward cache (happy-dom's PageTransitionEvent is a plain Event). */
const restored = () => window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
/** The real sign-in: round trips, then supabase/ssr writes the session cookie. */
const signsIn = () =>
  vi.mocked(ensureAnonymousSession).mockImplementation(async () => {
    await new Promise((r) => setTimeout(r, 10));
    document.cookie = "sb-x-auth-token=abc; path=/";
    return { ok: true, userId: USER, created: true };
  });

beforeEach(() => {
  localStorage.clear();
  document.cookie = "funnel_v2=1; path=/";
});
afterEach(() => {
  cleanup();
  __resetHandleField();
  vi.restoreAllMocks();
  vi.mocked(ensureAnonymousSession).mockReset();
  vi.mocked(goTo).mockReset();
  vi.mocked(track).mockReset();
  signOut.mockReset();
  for (const c of ["funnel_v2", "sb-x-auth-token"]) document.cookie = `${c}=; ${EXPIRED}`;
});

describe("HandleField with the funnel off", () => {
  it("is today's StartLink, byte for byte, or what `off` names", () => {
    document.cookie = `funnel_v2=; ${EXPIRED}`;
    for (const variant of ["ink", "cream"] as const) {
      const field = render(<HandleField variant={variant} where="hero" />).container.innerHTML;
      cleanup();
      const link = render(<StartLink variant={variant} />).container.innerHTML;
      cleanup();
      expect(field).toBe(link);
    }
    render(<HandleField variant="cream" where="close" off={<p>{"today's close"}</p>} />);
    expect(screen.getByText("today's close")).toBeTruthy();
  });
});

describe("HandleField speaks hero v2", () => {
  it("the button's words are ActionWords' (the arrow drawn, not said)", () => {
    render(<HandleField variant="ink" where="hero" />);
    const go = button();
    expect(goWords).toBe(`Try for ${TRIAL.price}`);
    const words = render(<ActionWords words={goWords} />).container.innerHTML;
    expect(go.innerHTML).toBe(words);
    expect(go.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
  it("the row, the field and the button are HandleStart's (round, 52 px on a phone, 48 px from 960 px)", () => {
    const today = render(<HandleStart variant="cream" where="close" />).container;
    const row = today.querySelector("form")!.className;
    const field = today.querySelector("input")!.parentElement!.className;
    const go = today.querySelector("button")!.className;
    cleanup();
    render(<HandleField variant="cream" where="close" />);
    const input = screen.getByLabelText(w.label);
    expect(input.parentElement!.className).toBe(field);
    expect(input.parentElement!.parentElement!.className).toBe(row);
    expect(button().className).toBe(go);
  });
  it("a member's Open Attila is StartLink's, byte for byte", async () => {
    signIn();
    facts({ anonymous: false, hasPlan: true });
    const open = (await screen.findByRole("link", { name: WORDS.action.open }, { container: render(<HandleField variant="cream" where="close" />).container })).outerHTML;
    cleanup();
    expect(open).toBe(render(<StartLink variant="cream" />).container.innerHTML);
  });
});

describe("HandleField with the funnel on", () => {
  it("the status line is on the page before any error, so the error is announced when it comes", async () => {
    render(<HandleField variant="ink" where="hero" />);
    const status = screen.getByRole("status");
    const input = screen.getByLabelText(w.label);
    expect(status.textContent).toBe("");
    expect(input.getAttribute("aria-invalid")).toBeNull();
    expect(input.getAttribute("aria-describedby")).toBeNull();
    type("two words");
    fireEvent.click(button());
    await waitFor(() => expect(status.textContent).toBe(w.invalid));
    expect(screen.getByRole("status")).toBe(status);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe(status.id);
  });
  it("a field and the button; not a handle: one line, no session", async () => {
    render(<HandleField variant="ink" where="hero" />);
    type("two words");
    fireEvent.click(button());
    expect(await screen.findByText(w.invalid)).toBeTruthy();
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
  it("a handle: an anonymous session on submit, the answers kept for that user, the app opens", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="close" />);
    type("https://www.tiktok.com/@Nia.Tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("landing_start", { where: "close", handle: true });
    expect(kept()).toEqual({ userId: USER, handle: "nia.tests", platform: "tiktok" });
  });
  it("two clicks while the session is being made: one session, one navigation", async () => {
    let release!: (r: AnonymousSessionResult) => void;
    vi.mocked(ensureAnonymousSession).mockReturnValue(new Promise((ok) => (release = ok)));
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    fireEvent.click(button());
    // past the disabled button too (the handler's own guard)
    fireEvent.submit(button().form!);
    release({ ok: true, userId: USER, created: true });
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(goTo).toHaveBeenCalledTimes(1);
  });
  it("landing_start once per page: a retry after a failed sign-in does not count again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(ensureAnonymousSession)
      .mockResolvedValueOnce({ ok: false, error: "Anonymous sign-ins are disabled" })
      .mockResolvedValueOnce({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(track).toHaveBeenCalledTimes(1);
  });
  it("the session could not start: one line, nothing kept", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: false, error: "Anonymous sign-ins are disabled" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    // not the handle's fault: described by the line, not marked invalid
    expect(screen.getByLabelText(w.label).getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByLabelText(w.label).getAttribute("aria-describedby")).toBe(screen.getByRole("status").id);
    expect(goTo).not.toHaveBeenCalled();
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
  it("the hero's field is the page's start (#start, where every start button leads); the close's is not", () => {
    render(
      <>
        <HandleField variant="ink" where="hero" />
        <HandleField variant="cream" where="close" />
      </>,
    );
    expect(document.querySelector('form[data-handle-field="hero"]')).toHaveAttribute("id", "start");
    expect(document.querySelector('form[data-handle-field="close"]')).not.toHaveAttribute("id");
    expect(document.querySelectorAll("#start")).toHaveLength(1);
  });
  it("no platform pill (owner 2026-12-08: asked after the @): the field and the button only, no sign-in under them", () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryAllByRole("radio")).toEqual([]);
    expect(screen.queryByText(FUNNEL_WORDS.platform.tiktok)).toBeNull();
    expect(screen.queryByText(FUNNEL_WORDS.platform.instagram)).toBeNull();
    const form = button().form!;
    expect([...form.querySelectorAll("input, button, a")].map((el) => el.tagName)).toEqual(["INPUT", "BUTTON"]);
  });
  it("a bare handle keeps no platform: the funnel's first card asks it", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    type("@Nia.Tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(kept()).toStrictEqual({ userId: USER, handle: "nia.tests" });
  });
  it("a handle valid on either platform is taken before the platform is known (TikTok's rule, which holds Instagram's)", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    // longer than Instagram's thirty: a TikTok handle still
    type("a".repeat(40));
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(kept()).toStrictEqual({ userId: USER, handle: "a".repeat(40) });
  });
  it.each([
    ["https://www.tiktok.com/@Nia.Tests", "tiktok", "nia.tests"],
    ["tiktok.com/@nia.tests/video/7310000000000000000", "tiktok", "nia.tests"],
    ["https://www.instagram.com/zachking/", "instagram", "zachking"],
    ["instagram.com/ZachKing", "instagram", "zachking"],
  ])("a pasted profile link names the platform: %s keeps %s", async (link, platform, handle) => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    type(link);
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(kept()).toStrictEqual({ userId: USER, handle, platform });
  });
  it("has no 'Sign in' under the field (owner 2026-12-08): the page's header is the way back in", () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.queryByRole("link")).toBeNull();
  });
  it("a member with a plan sees Open Attila", async () => {
    signIn();
    facts({ anonymous: false, hasPlan: true });
    render(<HandleField variant="ink" where="hero" />);
    expect((await screen.findByRole("link", { name: WORDS.action.open })).getAttribute("href")).toBe("/home");
  });
  it("a member with a plan sees Open Attila even with a handle kept for them: never sent to the cards", async () => {
    signIn();
    keep({ userId: USER, handle: "nia.tests", platform: "tiktok" });
    facts({ anonymous: false, hasPlan: true });
    render(<HandleField variant="ink" where="hero" />);
    expect(await screen.findByRole("link", { name: WORDS.action.open })).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
  });
  it("a signed-in visitor without a plan gets the field and keeps their own account (no anonymous session)", async () => {
    signIn();
    facts({ anonymous: false, hasPlan: false });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
  });
  it("while a signed-in visitor's facts are read, the button waits: a submit makes no session", () => {
    signIn();
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise<Response>(() => {}));
    render(<HandleField variant="ink" where="hero" />);
    expect(button().disabled).toBe(true);
    type("nia.tests");
    fireEvent.submit(button().form!);
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
});

describe("HandleField resumes a visitor who already started (spec §1 Resume)", () => {
  const started = { userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow" };

  it.each([
    ["anonymous", true],
    ["signed in without a plan", false],
  ])("%s, with a handle kept for them: back to their card, no session, answers untouched", async (_label, anonymous) => {
    signIn();
    keep(started);
    facts({ anonymous, hasPlan: false });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(kept()).toEqual(started);
  });
  it("left on card 1 (a bare @, no platform yet): back to it, the answers untouched", async () => {
    signIn();
    keep({ userId: USER, handle: "nia.tests" });
    facts({ anonymous: true, hasPlan: false });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(kept()).toStrictEqual({ userId: USER, handle: "nia.tests" });
  });
  it("answers kept for another user are not theirs: the field, ready, and they stay", async () => {
    signIn();
    keep({ ...started, userId: OTHER });
    facts({ anonymous: false, hasPlan: false });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(goTo).not.toHaveBeenCalled();
  });
  it.each([
    ["a visitor", { userId: USER }, { anonymous: true, hasPlan: false }],
    ["a paid anonymous buyer", { userId: USER, paidAt: 1_765_000_000_000 }, { anonymous: true, hasPlan: true }],
  ] as const)("back from 'Use a different handle' (%s): no resume, the field; a new handle keeps the payment", async (_label, answers, who) => {
    signIn();
    keep(answers);
    facts(who);
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(screen.getByLabelText(w.label)).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    type("other.one");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(kept()).toStrictEqual({ ...answers, handle: "other.one" });
  });
  it("a payment kept for another user is not carried to this one", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    keep({ userId: OTHER, paidAt: 1_765_000_000_000 });
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(kept()).toStrictEqual({ userId: USER, handle: "nia.tests" });
  });
  it("the hero's field and the close's read once and send the visitor once", async () => {
    signIn();
    keep(started);
    const fetch = facts({ anonymous: true });
    render(
      <>
        <HandleField variant="ink" where="hero" />
        <HandleField variant="cream" where="close" />
      </>,
    );
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    await new Promise((r) => setTimeout(r, 0));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(goTo).toHaveBeenCalledTimes(1);
  });
});

describe("HandleField and the Back button", () => {
  const started = { userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow" };

  it.each([["navigate"], ["reload"], [undefined]])("a visit by %s (no entry: a fresh visit) resumes", async (type) => {
    arrived(type);
    signIn();
    keep(started);
    facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
  });
  it("reached by Back or Forward: the field, ready, nothing sends them on, the answers stay", async () => {
    arrived("back_forward");
    signIn();
    keep(started);
    facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    await new Promise((r) => setTimeout(r, 0));
    expect(goTo).not.toHaveBeenCalled();
    expect(kept()).toEqual(started);
  });
  it("reached by Back, a submit goes forward with what they typed (a new start for this user, no session)", async () => {
    arrived("back_forward");
    signIn();
    keep(started);
    facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.real");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(kept()).toStrictEqual({ userId: USER, handle: "nia.real" });
  });
  it("reached by Back, and the facts come back only on submit: still what they typed, not the old card", async () => {
    arrived("back_forward");
    signIn();
    keep(started);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(new Response(factsBody({ anonymous: true })));
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.real");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(kept()).toStrictEqual({ userId: USER, handle: "nia.real" });
  });
  it("a page restored from the back/forward cache is usable again: the button frees, nothing navigates by itself", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(button().disabled).toBe(true);
    act(() => restored());
    expect(button().disabled).toBe(false);
    await new Promise((r) => setTimeout(r, 0));
    expect(goTo).toHaveBeenCalledTimes(1);
    // and it can send them again
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(2));
  });
  it("a pageshow that is not a restore changes nothing", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    });
    expect(button().disabled).toBe(true);
  });
});

describe("HandleField when the server's facts cannot be read (Task 11's 503)", () => {
  const started = { userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow" };

  it("is never 'nothing': the kept answers stay, no session is made, and a submit reads again", async () => {
    signIn();
    keep(started);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => unavailable());
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("someone.else");
    fireEvent.click(button());
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(goTo).not.toHaveBeenCalled();
    expect(kept()).toEqual(started);
  });

  it.each([
    ["anonymous", true],
    ["signed in without a plan", false],
  ])("%s: the read that comes back on submit sends a visitor who started back to their card, answers untouched", async (_label, anonymous) => {
    signIn();
    keep(started);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(new Response(factsBody({ anonymous, hasPlan: false })));
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("someone.else");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(kept()).toEqual(started);
  });

  it("a read that takes over five seconds is no answer: the button frees, and a submit makes no session", async () => {
    signIn();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const clock = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(clock.signal);
    // a fetch that never answers on its own, only to its signal
    vi.spyOn(globalThis, "fetch").mockImplementation(
      (_url, init) =>
        new Promise<Response>((_ok, fail) => {
          const signal = init?.signal;
          if (signal?.aborted) return fail(signal.reason);
          signal?.addEventListener("abort", () => fail(signal.reason));
        }),
    );
    render(<HandleField variant="ink" where="hero" />);
    expect(button().disabled).toBe(true);
    expect(timeout).toHaveBeenCalledWith(5000);
    clock.abort(new DOMException("signal timed out", "TimeoutError"));
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.tests");
    fireEvent.click(button());
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(goTo).not.toHaveBeenCalled();
  });

  it("a session cookie the server refuses (401: a reaped anonymous user, a bad token) is dropped here first, then a new anonymous session", async () => {
    document.cookie = "sb-x-auth-token=stale; path=/";
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }));
    signOut.mockResolvedValue({ error: null });
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(signOut.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(ensureAnonymousSession).mock.invocationCallOrder[0]!);
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(kept()).toStrictEqual({ userId: USER, handle: "nia.tests" });
  });
  it("the refused session could not be dropped (the sign-out call failed): one line, no session reused, nothing kept", async () => {
    document.cookie = "sb-x-auth-token=stale; path=/";
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    signOut.mockResolvedValue({ error: new Error("fetch failed") });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.tests");
    fireEvent.click(button());
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(goTo).not.toHaveBeenCalled();
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
  it("the sign-out call failed but took the dead session with it (no session cookie left): carries on to a new one", async () => {
    document.cookie = "sb-x-auth-token=stale; path=/";
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    signOut.mockImplementation(async () => {
      document.cookie = `sb-x-auth-token=; ${EXPIRED}`;
      return { error: new Error("fetch failed") };
    });
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(w.noSession)).toBeNull();
  });
  it("a signed-out visitor (no cookie) signs nothing out", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("HandleField never sends the visitor on by itself after this page's own submit or a restore", () => {
  const started = { userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow" };

  it("first visit: the submit's sign-in writes the cookie, then Back restores the page from bfcache: one goTo, the submit's", async () => {
    arrived("navigate");
    signsIn();
    const fetch = facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    expect(fetch).not.toHaveBeenCalled();
    act(() => restored());
    // the re-render sees the new cookie and reads the facts: they say "started", and still nothing sends them on
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(goTo).toHaveBeenCalledTimes(1);
  });
  it("restored from bfcache with a session that appeared meanwhile (another tab): typing reads it, and nothing resumes", async () => {
    arrived("navigate");
    keep(started);
    const fetch = facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    signIn();
    act(() => restored());
    type("nia");
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(goTo).not.toHaveBeenCalled();
    expect(kept()).toEqual(started);
  });
  it("a navigation the visitor stopped (Stop, Esc): after a few seconds the button is back, the new session's facts are read without a resume, and a submit navigates again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      arrived("navigate");
      signsIn();
      const fetch = facts({ anonymous: true });
      render(<HandleField variant="ink" where="hero" />);
      type("nia.tests");
      fireEvent.click(button());
      await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
      expect(button().disabled).toBe(true);
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(button().disabled).toBe(false));
      expect(goTo).toHaveBeenCalledTimes(1);
      fireEvent.click(button());
      await waitFor(() => expect(goTo).toHaveBeenCalledTimes(2));
      // the second goes as the user the first one made: no second session
      expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("HandleField: a visitor's own submit always navigates", () => {
  it("a page-load resume that was stopped (Stop, Esc), then a submit right away: the first click goes", async () => {
    arrived("navigate");
    signIn();
    keep({ userId: USER, handle: "nia.tests", platform: "tiktok" });
    facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
    type("nia.real");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledTimes(2));
    expect(kept()).toStrictEqual({ userId: USER, handle: "nia.real" });
  });
});

describe("HandleField's stopped navigation, after a resume on submit", () => {
  it("503, then the submit's read resumes, and that navigation is stopped: the button comes back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signIn();
      keep({ userId: USER, handle: "nia.tests", platform: "tiktok" });
      vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(unavailable())
        .mockResolvedValueOnce(new Response(factsBody({ anonymous: true })));
      render(<HandleField variant="ink" where="hero" />);
      await waitFor(() => expect(button().disabled).toBe(false));
      type("nia.tests");
      fireEvent.click(button());
      await waitFor(() => expect(goTo).toHaveBeenCalledTimes(1));
      expect(button().disabled).toBe(true);
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(button().disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("HandleField's facts read, the edges", () => {
  /** A browser without `AbortSignal.timeout` (Safari before 16); gives back the one it hid (own or inherited). */
  const withoutTimeout = () => {
    const own = Object.getOwnPropertyDescriptor(AbortSignal, "timeout");
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true, writable: true });
    return () => {
      if (own) Object.defineProperty(AbortSignal, "timeout", own);
      else delete (AbortSignal as { timeout?: unknown }).timeout;
    };
  };
  afterEach(() => expect(typeof AbortSignal.timeout).toBe("function"));

  it("a browser without AbortSignal.timeout (iOS 15 and older) still reads the facts", async () => {
    const giveBack = withoutTimeout();
    try {
      signIn();
      facts({ anonymous: false, hasPlan: true });
      render(<HandleField variant="ink" where="hero" />);
      expect(await screen.findByRole("link", { name: WORDS.action.open })).toBeTruthy();
    } finally {
      giveBack();
    }
  });
  it("…and its read still gives up after five seconds", async () => {
    const giveBack = withoutTimeout();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signIn();
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(
        (_url, init) =>
          new Promise<Response>((_ok, fail) => {
            const signal = init?.signal;
            if (signal?.aborted) return fail(signal.reason);
            signal?.addEventListener("abort", () => fail(signal.reason));
          }),
      );
      render(<HandleField variant="ink" where="hero" />);
      const signal = fetch.mock.calls[0]?.[1]?.signal;
      expect(signal?.aborted).toBe(false);
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(signal?.aborted).toBe(true);
      await waitFor(() => expect(button().disabled).toBe(false));
    } finally {
      vi.useRealTimers();
      giveBack();
    }
  });
  it("a shared read that settles after a newer one started does not drop the newer one", async () => {
    signIn();
    const answers: ((r: Response) => void)[] = [];
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise<Response>((ok) => answers.push(ok)));
    render(<HandleField variant="ink" where="hero" />);
    expect(fetch).toHaveBeenCalledTimes(1);
    __resetHandleField();
    render(<HandleField variant="cream" where="close" />);
    expect(fetch).toHaveBeenCalledTimes(2);
    await act(async () => {
      answers[0]!(new Response(factsBody({ anonymous: false, hasPlan: false })));
      await new Promise((r) => setTimeout(r, 0));
    });
    // a third field joins the read still in flight
    render(<HandleField variant="cream" where="close" />);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
