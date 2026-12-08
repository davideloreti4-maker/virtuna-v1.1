/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Card 7's plan-move path, built and tested while it ships off (`PLAN_MOVE_READY = false` until the webhook writes the
 * buyer email). Only the release switch is turned on here (the module's own value otherwise, `restorePlan` real); the
 * faked edges are Supabase's browser client and `fetch` (POST /api/funnel/restore). `otp.ts`, `claim-code.ts` and the
 * kept answers run.
 */
vi.mock("@/lib/funnel-next/restore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/funnel-next/restore")>()),
  PLAN_MOVE_READY: true,
}));
const supa = vi.hoisted(() => ({ updateUser: vi.fn(), verifyOtp: vi.fn(), signInWithOtp: vi.fn(), upsert: vi.fn(async () => ({ error: null })) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      updateUser: supa.updateUser,
      verifyOtp: supa.verifyOtp,
      signInWithOtp: supa.signInWithOtp,
      linkIdentity: vi.fn(),
      getUser: async () => ({ data: { user: { id: "anon-1" } } }),
    },
    from: () => ({ upsert: supa.upsert }),
  }),
}));
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import { PLAN_MOVE_READY, RESTORE_RETRY } from "@/lib/funnel-next/restore";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { AccountCard } from "../cards/account-card";

const w = FUNNEL_WORDS.account;
const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const TAKEN = { data: { user: null }, error: { code: "email_exists", message: "A user with this email address has already been registered" } };
/** The restore route's answers, in turn (the last one repeats). */
let restore: [number, unknown][];
let restores: number;

beforeEach(() => {
  restores = 0;
  restore = [[200, { outcome: "moved" }]];
  supa.updateUser.mockResolvedValue(TAKEN);
  supa.signInWithOtp.mockResolvedValue({ data: {}, error: null });
  supa.verifyOtp.mockResolvedValue({ data: {}, error: null });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
    if (String(input) !== "/api/funnel/restore") return new Response("{}", { status: 404 });
    restores += 1;
    const [status, body] = restore.length > 1 ? restore.shift()! : restore[0]!;
    return new Response(JSON.stringify(body), { status });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  supa.updateUser.mockReset();
  supa.verifyOtp.mockReset();
  supa.signInWithOtp.mockReset();
  sessionStorage.clear();
  localStorage.clear();
});

/** The address that has an account: a sign-in code goes there, then the code is typed and saved. */
const signInWithCode = async (onDone = vi.fn(), digits = "123456") => {
  render(<AccountCard userId={USER} next="/x" onDone={onDone} />);
  fireEvent.change(screen.getByLabelText(w.email), { target: { value: " Buyer@Example.com " } });
  fireEvent.click(screen.getByRole("button", { name: w.send }));
  fireEvent.change(await screen.findByLabelText(w.code), { target: { value: digits } });
  fireEvent.click(screen.getByRole("button", { name: w.save }));
  return onDone;
};

describe("AccountCard: the plan move (on)", () => {
  it("the switch is on in this file only", () => {
    expect(PLAN_MOVE_READY).toBe(true);
  });
  it("an address that has an account: a sign-in code goes there, said in one sentence; the code signs in, and the plan moves", async () => {
    const onDone = vi.fn();
    render(<AccountCard userId={USER} next="/x" onDone={onDone} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: " Buyer@Example.com " } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    expect(await screen.findByText(w.restoreTaken)).toBeTruthy();
    expect(supa.signInWithOtp).toHaveBeenCalledWith({ email: "buyer@example.com", options: { shouldCreateUser: true } });
    fireEvent.change(screen.getByLabelText(w.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: w.save }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(undefined));
    // A sign-in code (`amr` otp, which the route accepts), never the email-change code.
    expect(supa.verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email" });
    expect(restores).toBe(1);
  });
  it("the account already has a plan: one sentence, the new trial stays where it is", async () => {
    restore = [[200, { outcome: "target-has-plan" }]];
    const onDone = await signInWithCode();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(w.targetHasPlan));
  });
  it.each([
    ["nothing to move", [200, { outcome: "none" }], w.restoreNone],
    ["the move failed", [500, { error: "Could not move the plan." }], w.failed],
  ] as const)("%s: said, never a silent close", async (_case, answer, said) => {
    restore = [answer as [number, unknown]];
    const onDone = await signInWithCode();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(said));
  });
  it("a session the route refuses (403 verify_email): the card asks for an email code and stays", async () => {
    restore = [[403, { error: "verify_email" }]];
    const onDone = await signInWithCode();
    expect(await screen.findByText(w.verifyEmail)).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });
  it("a wrong sign-in code: one sentence, and nothing asked of the restore route", async () => {
    supa.verifyOtp.mockResolvedValue({ data: {}, error: { message: "Token has expired or is invalid" } });
    const onDone = await signInWithCode(vi.fn(), "000000");
    expect(await screen.findByText(w.failed)).toBeTruthy();
    expect(restores).toBe(0);
    expect(onDone).not.toHaveBeenCalled();
  });
  it("paid in this browser: 'none' is asked again while the grant may still be landing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", paidAt: Date.now() - 5_000 }));
    restore = [[200, { outcome: "none" }], [200, { outcome: "none" }], [200, { outcome: "moved" }]];
    const onDone = await signInWithCode();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * RESTORE_RETRY.gapMs);
    });
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(undefined));
    expect(restores).toBe(3);
  });
  it("not paid here: asked once", async () => {
    restore = [[200, { outcome: "none" }], [200, { outcome: "moved" }]];
    const onDone = await signInWithCode();
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(w.restoreNone));
    expect(restores).toBe(1);
  });
});
