/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: vi.fn() }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn() }));
vi.mock("@/lib/analytics/funnel-events", () => ({ track: vi.fn() }));

import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { goTo } from "@/lib/funnel-next/navigate";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { priceWords } from "../price-words";
import { HandleField } from "../handle-field";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const w = FUNNEL_WORDS.field;
// happy-dom keeps a cookie set with `max-age=0` (as an empty value, which still reads as a session): expire it instead.
const EXPIRED = "expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
const facts = (f: Record<string, unknown>) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ userId: USER, anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free", ...f })));
const unavailable = () => new Response(JSON.stringify({ error: "facts_unavailable" }), { status: 503 });

beforeEach(() => {
  localStorage.clear();
  document.cookie = "funnel_v2=1; path=/";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(ensureAnonymousSession).mockReset();
  vi.mocked(goTo).mockReset();
  for (const c of ["funnel_v2", "sb-x-auth-token"]) document.cookie = `${c}=; ${EXPIRED}`;
});

describe("HandleField with the funnel off", () => {
  it("is today's StartLink (or what `off` names), byte for byte", () => {
    document.cookie = `funnel_v2=; ${EXPIRED}`;
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("link", { name: priceWords().headerAction })).toBeTruthy();
    cleanup();
    render(<HandleField variant="cream" where="close" off={<p>{"today's close"}</p>} />);
    expect(screen.getByText("today's close")).toBeTruthy();
  });
});

describe("HandleField with the funnel on", () => {
  it("a field and the button; not a handle: one line, no session", async () => {
    render(<HandleField variant="ink" where="hero" />);
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "two words" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    expect(await screen.findByText(w.invalid)).toBeTruthy();
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
  });
  it("a handle: an anonymous session on submit, the answers kept for that user, the app opens", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "https://www.tiktok.com/@Nia.Tests" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!)).toEqual({ userId: USER, handle: "nia.tests", platform: "tiktok" });
  });
  it("the session could not start: one line, nothing kept", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: false, error: "Anonymous sign-ins are disabled" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<HandleField variant="ink" where="hero" />);
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "nia.tests" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
  it("Instagram is hidden until parity: no switch, and an Instagram link is not taken", async () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.queryByRole("button", { name: w.instagram })).toBeNull();
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "https://www.instagram.com/zachking/" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    expect(await screen.findByText(w.invalid)).toBeTruthy();
  });
  it("'Already paid? Sign in' sits under the field", () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("link", { name: w.alreadyPaid }).getAttribute("href")).toBe("/login");
  });
  it("a member with a plan sees Open Attila", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    facts({ anonymous: false, hasPlan: true });
    render(<HandleField variant="ink" where="hero" />);
    expect((await screen.findByRole("link", { name: w.open })).getAttribute("href")).toBe("/home");
  });
  it("a signed-in visitor without a plan gets the field and keeps their own account (no anonymous session)", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    facts({ anonymous: false, hasPlan: false });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect((screen.getByRole("button", { name: w.go }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "nia.tests" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
  });
  it("while a signed-in visitor's facts are read, the button waits: a submit makes no session", () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise<Response>(() => {}));
    render(<HandleField variant="ink" where="hero" />);
    const go = screen.getByRole("button", { name: w.go }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "nia.tests" } });
    fireEvent.submit(go.form!);
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
  it("an anonymous visitor who started returns to their card (spec §1 Resume)", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok" }));
    facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
  });
});

describe("HandleField when the server's facts cannot be read (Task 11's 503)", () => {
  const kept = { userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow" };

  it("is never 'nothing': the kept answers stay, no session is made, and a submit reads again", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(kept));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => unavailable());
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect((screen.getByRole("button", { name: w.go }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "someone.else" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(goTo).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!)).toEqual(kept);
  });

  it("the read that comes back on submit decides: a visitor who started goes back to their card, answers untouched", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(kept));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(new Response(JSON.stringify({ userId: USER, anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free" })));
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect((screen.getByRole("button", { name: w.go }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "someone.else" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!)).toEqual(kept);
  });

  it("a session cookie the server refuses (401) is signed out: the submit makes the anonymous session", async () => {
    document.cookie = "sb-x-auth-token=stale; path=/";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }));
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect((screen.getByRole("button", { name: w.go }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "nia.tests" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!)).toEqual({ userId: USER, handle: "nia.tests", platform: "tiktok" });
  });
});
