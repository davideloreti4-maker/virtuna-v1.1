/** @vitest-environment happy-dom */
/**
 * The old-look sign in (flag off) after an emailed code: it opens `next` only when `next` is on this
 * site. The form and `useEmailOtp` are the real ones; stood in for: Supabase's OTP calls (the network
 * edge), the server action module, the Supabase client and the router (a Next.js boundary).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/auth/otp", async (real) => ({
  ...(await real<typeof import("@/lib/auth/otp")>()),
  sendOtp: async () => ({ ok: true }),
  verifyOtp: async () => ({ ok: true }),
}));
vi.mock("../actions", () => ({ login: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signInWithOAuth: vi.fn() } }) }));

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn(), push: vi.fn() }) }));

import { LoginForm } from "../login-form";

afterEach(() => {
  cleanup();
  replace.mockClear();
});

async function signInWithCode(next: string) {
  render(<LoginForm next={next} />);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "nia@example.com" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });
  await act(async () => {
    fireEvent.change(screen.getByLabelText(/digit code/), { target: { value: "123456" } });
  });
}

describe("old-look sign in, after the emailed code", () => {
  it("opens a same-site next", async () => {
    await signInWithCode("/library?tab=saved");
    expect(replace).toHaveBeenCalledWith("/library?tab=saved");
  });

  it("opens Home when next points off the site", async () => {
    await signInWithCode("//elsewhere.example");
    expect(replace).toHaveBeenCalledWith("/home");
  });
});
