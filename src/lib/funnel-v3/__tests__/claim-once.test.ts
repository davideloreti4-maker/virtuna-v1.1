/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const supa = vi.hoisted(() => ({ updateUser: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser: supa.updateUser, getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => ({ upsert: async () => ({ error: null }) }),
  }),
}));

import { readSent } from "@/lib/funnel-next/claim-sent";

import { claimStateOf, sendCodeOnce } from "../claim-once";

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  supa.updateUser.mockReset();
});

describe("sendCodeOnce", () => {
  it("asks Supabase once; the account card then opens at the code", async () => {
    supa.updateUser.mockResolvedValue({ data: { user: { id: "u1", new_email: "buyer@example.com" } }, error: null });
    expect(await sendCodeOnce("u1", "Buyer@Example.com ")).toBe("sent");
    expect(await sendCodeOnce("u1", "buyer@example.com")).toBe("sent");
    expect(supa.updateUser).toHaveBeenCalledTimes(1);
    expect(supa.updateUser).toHaveBeenCalledWith({ email: "buyer@example.com" });
    expect(readSent("u1")).toEqual({ userId: "u1", email: "buyer@example.com", phase: "code" });
  });

  it("an email that already has an account is kept as taken (the sheet says so)", async () => {
    supa.updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "already registered" } });
    expect(await sendCodeOnce("u1", "member@example.com")).toBe("taken");
    expect(claimStateOf("u1")).toBe("taken");
  });

  it("a send that did not go is tried again next time; another user's state is not this one's", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    supa.updateUser.mockResolvedValue({ data: { user: null }, error: { message: "rate limited" } });
    expect(await sendCodeOnce("u1", "buyer@example.com")).toBeNull();
    expect(claimStateOf("u1")).toBeNull();
    window.localStorage.setItem("attila.firstRun.claim", JSON.stringify({ userId: "someone-else", state: "sent" }));
    expect(claimStateOf("u1")).toBeNull();
  });
});
