/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: vi.fn() }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn() }));
vi.mock("@/lib/analytics/funnel-events", () => ({ track: vi.fn() }));

import { track } from "@/lib/analytics/funnel-events";
import { ensureAnonymousSession, type AnonymousSessionResult } from "@/lib/auth/anonymous";
import { goTo } from "@/lib/funnel-next/navigate";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { __resetHandleField, HandleField } from "../handle-field";
import { StartLink } from "../start-link";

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
const button = () => screen.getByRole("button", { name: w.go }) as HTMLButtonElement;
const type = (text: string) => fireEvent.change(screen.getByLabelText(w.label), { target: { value: text } });
const keep = (answers: Record<string, unknown>) => localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(answers));
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY) ?? "null");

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
  it("Instagram is hidden until parity: no switch, and an Instagram link is not taken", async () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.queryByRole("button", { name: w.instagram })).toBeNull();
    type("https://www.instagram.com/zachking/");
    fireEvent.click(button());
    expect(await screen.findByText(w.invalid)).toBeTruthy();
  });
  it("'Already paid? Sign in' sits under the field", () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("link", { name: w.alreadyPaid }).getAttribute("href")).toBe("/login");
  });
  it("a member with a plan sees Open Attila", async () => {
    signIn();
    facts({ anonymous: false, hasPlan: true });
    render(<HandleField variant="ink" where="hero" />);
    expect((await screen.findByRole("link", { name: w.open })).getAttribute("href")).toBe("/home");
  });
  it("a member with a plan sees Open Attila even with a handle kept for them: never sent to the cards", async () => {
    signIn();
    keep({ userId: USER, handle: "nia.tests", platform: "tiktok" });
    facts({ anonymous: false, hasPlan: true });
    render(<HandleField variant="ink" where="hero" />);
    expect(await screen.findByRole("link", { name: w.open })).toBeTruthy();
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
  it("answers kept for another user are not theirs: the field, ready, and they stay", async () => {
    signIn();
    keep({ ...started, userId: OTHER });
    facts({ anonymous: false, hasPlan: false });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(goTo).not.toHaveBeenCalled();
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
  /** How the browser says this page was reached (the Navigation Timing entry), or no entry at all. */
  const arrived = (type?: string) =>
    vi.spyOn(performance, "getEntriesByType").mockImplementation((t) => (t === "navigation" && type ? [{ type } as unknown as PerformanceEntry] : []));
  /** The page shown again from the back/forward cache (happy-dom's PageTransitionEvent is a plain Event). */
  const restored = () => window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));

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
    expect(kept()).toEqual({ userId: USER, handle: "nia.real", platform: "tiktok" });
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
    expect(kept()).toEqual({ userId: USER, handle: "nia.real", platform: "tiktok" });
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

  it("a session cookie the server refuses (401) is signed out: the submit makes the anonymous session", async () => {
    document.cookie = "sb-x-auth-token=stale; path=/";
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }));
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(button().disabled).toBe(false));
    type("nia.tests");
    fireEvent.click(button());
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(kept()).toEqual({ userId: USER, handle: "nia.tests", platform: "tiktok" });
  });
});
