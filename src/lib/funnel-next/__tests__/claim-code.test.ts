import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Card 7's save (spec §3): the anonymous buyer keeps their user id and gains an email through a 6-digit code. Supabase's
 * browser client is the faked edge; `stampOnboardingComplete` and the code's own rules run.
 */
const updateUser = vi.fn();
const verifyOtp = vi.fn();
const upsert = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser, verifyOtp, getUser: async () => ({ data: { user: { id: "anon-1" } } }) },
    from: () => ({ upsert }),
  }),
}));

import { sendClaimCode, verifyClaimCode } from "../claim-code";

beforeEach(() => {
  updateUser.mockReset();
  verifyOtp.mockReset();
  upsert.mockClear();
});

describe("sendClaimCode", () => {
  it("stamps onboarding, then asks Supabase to send the email-change code ('Confirm email' on: the address waits)", async () => {
    updateUser.mockResolvedValue({ data: { user: { id: "anon-1", email: null, new_email: "buyer@example.com", email_change_sent_at: "2026-12-08T10:00:00Z" } }, error: null });
    expect(await sendClaimCode(" Buyer@Example.com ")).toEqual({ ok: true });
    expect(upsert).toHaveBeenCalled();
    expect(updateUser).toHaveBeenCalledWith({ email: "buyer@example.com" });
  });
  it("an email that already has an account is 'taken', not a dead end", async () => {
    updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    expect(await sendClaimCode("buyer@example.com")).toMatchObject({ ok: false, taken: true });
  });
  it("'Confirm email' off: Supabase applied the email with no code, so nothing is proven and the card says so", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    updateUser.mockResolvedValue({ data: { user: { id: "anon-1", email: "buyer@example.com" } }, error: null });
    expect(await sendClaimCode("buyer@example.com")).toEqual({ ok: false, taken: false, unavailable: true, error: "confirm_email_off" });
    expect(log).toHaveBeenCalledWith("[funnel] confirm_email_off", { userId: "anon-1" });
    log.mockRestore();
  });
});

describe("verifyClaimCode", () => {
  it("verifies the six digits as an email change", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    expect(await verifyClaimCode("buyer@example.com", "123456")).toEqual({ ok: true });
    expect(verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" });
  });
  it("a wrong code is an error the card can show", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    expect(await verifyClaimCode("buyer@example.com", "000000")).toMatchObject({ ok: false, taken: false });
  });
});
