/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
/** Supabase's browser client is the faked edge (with `fetch` for POST /api/funnel/restore); the card, claim-code.ts,
 *  otp.ts, restore.ts and the events run. */
const supa = vi.hoisted(() => ({ updateUser: vi.fn(), verifyOtp: vi.fn(), signInWithOtp: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser: supa.updateUser, verifyOtp: supa.verifyOtp, signInWithOtp: supa.signInWithOtp, getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
  }),
}));

import { settleClock } from "@/components/thread-next/answer-sheet";
import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import { markCodeSent } from "@/lib/funnel-next/claim-sent";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { FIRST_RUN_WORDS as W } from "@/lib/funnel-v3/first-run-words";

import { ConfirmEmailLine, ConfirmEmailSettings } from "../confirm-email";

let tick = 0;
beforeEach(() => {
  settleClock.now = () => (tick += 1000);
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  supa.updateUser.mockReset();
  supa.verifyOtp.mockReset();
  supa.signInWithOtp.mockReset();
  __resetFunnel();
});

describe("ConfirmEmailLine", () => {
  it("one quiet line; Enter code opens the sheet at the code (the code went out on the first run)", async () => {
    markCodeSent("u1", "buyer@example.com");
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" />);
    expect(screen.getByText(W.confirm.line)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    expect(await screen.findByRole("heading", { name: W.confirm.title })).toBeTruthy();
    expect(screen.getByLabelText("The code from your email")).toBeTruthy();
  });

  it("dismissed: gone for this visit", () => {
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.dismiss }));
    expect(screen.queryByText(W.confirm.line)).toBeNull();
    cleanup();
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" />);
    expect(screen.queryByText(W.confirm.line)).toBeNull();
  });

  it("not dismissable in Settings", () => {
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" dismissable={false} />);
    expect(screen.queryByRole("button", { name: W.confirm.dismiss })).toBeNull();
  });

  it("Settings: the confirm line and the trial's cancel on Whop", () => {
    render(<ConfirmEmailSettings email="buyer@example.com" userId="u1" />);
    expect(screen.getByText(W.confirm.line)).toBeTruthy();
    expect(screen.getByText("Cancel anytime on Whop: sign in there with buyer@example.com.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manage on Whop" }).getAttribute("href")).toBe("https://whop.com/hub/memberships");
  });

  it("an email that has an account: the sheet says so, and that only the trial moves", async () => {
    window.localStorage.setItem("attila.firstRun.claim", JSON.stringify({ userId: "u1", state: "taken" }));
    render(<ConfirmEmailLine email="member@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    expect(await screen.findByText(W.confirm.taken)).toBeTruthy();
    expect(screen.getByText(W.confirm.takenNote)).toBeTruthy();
    // The email step, prefilled with the lead's email: Send code signs in to that account (the plan move).
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("member@example.com");
  });

  it("confirmed: counted once, and Home loads again with the new session", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    markCodeSent("u1", "buyer@example.com");
    supa.verifyOtp.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmEmailLine email="buyer@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    fireEvent.change(await screen.findByLabelText(FUNNEL_WORDS.account.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: FUNNEL_WORDS.account.save }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/home"));
    expect(supa.verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" });
    expect(__funnelBuffer().filter((e) => e.payload.step === "email_confirmed")).toHaveLength(1);
  });

  it("the plan move finds no trial to move: said in the sheet, with the way to Home; never counted as confirmed", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) =>
      String(input) === "/api/funnel/restore" ? new Response(JSON.stringify({ outcome: "none" }), { status: 200 }) : new Response("{}", { status: 404 }),
    );
    window.localStorage.setItem("attila.firstRun.claim", JSON.stringify({ userId: "u1", state: "taken" }));
    supa.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    supa.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    supa.verifyOtp.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmEmailLine email="member@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    fireEvent.click(await screen.findByRole("button", { name: FUNNEL_WORDS.account.send }));
    fireEvent.change(await screen.findByLabelText(FUNNEL_WORDS.account.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: FUNNEL_WORDS.account.save }));
    expect(await screen.findByText(FUNNEL_WORDS.account.restoreNone)).toBeTruthy();
    expect(screen.getByRole("link", { name: FUNNEL_WORDS.account.open }).getAttribute("href")).toBe("/home");
    // The sign-in code (the plan move), never the email-change code.
    expect(supa.verifyOtp).toHaveBeenCalledWith({ email: "member@example.com", token: "123456", type: "email" });
    expect(assign).not.toHaveBeenCalled();
    expect(__funnelBuffer().filter((e) => e.payload.step === "email_confirmed")).toHaveLength(0);
  });

  it("the v3 sheet moves the trial (v2's switch stays off): signed in by a sign-in code, moved, Home loads again", async () => {
    const assign = vi.fn();
    vi.spyOn(window.location, "assign").mockImplementation(assign);
    const restore = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) =>
      String(input) === "/api/funnel/restore" ? new Response(JSON.stringify({ outcome: "moved" }), { status: 200 }) : new Response("{}", { status: 404 }),
    );
    window.localStorage.setItem("attila.firstRun.claim", JSON.stringify({ userId: "u1", state: "taken" }));
    supa.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    supa.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    supa.verifyOtp.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmEmailLine email="member@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    fireEvent.click(await screen.findByRole("button", { name: FUNNEL_WORDS.account.send }));
    fireEvent.change(await screen.findByLabelText(FUNNEL_WORDS.account.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: FUNNEL_WORDS.account.save }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/home"));
    expect(supa.signInWithOtp).toHaveBeenCalledWith({ email: "member@example.com", options: { shouldCreateUser: true } });
    expect(supa.verifyOtp).toHaveBeenCalledWith({ email: "member@example.com", token: "123456", type: "email" });
    expect(restore.mock.calls.filter(([url]) => String(url) === "/api/funnel/restore")).toHaveLength(1);
    expect(__funnelBuffer().filter((e) => e.payload.step === "email_confirmed")).toHaveLength(1);
  });

  it("the card finds the email taken on Send code (the first run's send did not): the two lines before the code is typed, and again in this tab", async () => {
    supa.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    supa.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    render(<ConfirmEmailLine email="member@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    fireEvent.click(await screen.findByRole("button", { name: FUNNEL_WORDS.account.send }));
    expect(screen.queryByText(W.confirm.takenNote)).toBeNull();
    const code = await screen.findByLabelText(FUNNEL_WORDS.account.code);
    expect(screen.getByText(W.confirm.taken)).toBeTruthy();
    expect(screen.getByText(W.confirm.takenNote)).toBeTruthy();
    expect((code as HTMLInputElement).value).toBe("");
    // The sheet opened again in this tab (the sign-in code still on its way): the same lines over the code step.
    cleanup();
    render(<ConfirmEmailLine email="member@example.com" userId="u1" />);
    fireEvent.click(screen.getByRole("button", { name: W.confirm.action }));
    expect(await screen.findByText(W.confirm.takenNote)).toBeTruthy();
    expect(screen.getByLabelText(FUNNEL_WORDS.account.code)).toBeTruthy();
  });
});
