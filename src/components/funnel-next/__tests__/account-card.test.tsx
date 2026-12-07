/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";

/**
 * Card 7, "Save your account" (spec §1 screen 7, §3). Supabase's browser client is the faked edge; the real
 * `claim-code.ts`, `claim-account.ts` (the onboarding stamp, the Google link) and the in-app detector run.
 */
const supa = vi.hoisted(() => ({
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  linkIdentity: vi.fn(),
  signInWithOtp: vi.fn(),
  upsert: vi.fn(async () => ({ error: null })),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      updateUser: supa.updateUser,
      verifyOtp: supa.verifyOtp,
      linkIdentity: supa.linkIdentity,
      signInWithOtp: supa.signInWithOtp,
      getUser: async () => ({ data: { user: { id: "anon-1" } } }),
    },
    from: () => ({ upsert: supa.upsert }),
  }),
}));
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { AccountCard } from "../cards/account-card";

const w = FUNNEL_WORDS.account;
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const TIKTOK = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/GB isDarkMode/1 WKWebView/1 RevealType/Dialog BytedanceWebview/d8a21c6";
const as = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
/** Supabase's answer while "Confirm email" is ON: the address waits and the code went out. */
const PENDING = { data: { user: { id: "anon-1", email: null, new_email: "buyer@example.com", email_change_sent_at: "2026-12-08T10:00:00Z" } }, error: null };

afterEach(() => {
  cleanup();
  supa.updateUser.mockReset();
  supa.verifyOtp.mockReset();
  supa.linkIdentity.mockReset();
  supa.signInWithOtp.mockReset();
  supa.upsert.mockClear();
  sessionStorage.clear();
  localStorage.clear();
  vi.restoreAllMocks();
});

/** The email typed and the code asked for. */
const sendTo = async (email = "buyer@example.com") => {
  fireEvent.change(screen.getByLabelText(w.email), { target: { value: email } });
  fireEvent.click(screen.getByRole("button", { name: w.send }));
  return screen.findByLabelText(w.code);
};

describe("AccountCard (card 7)", () => {
  it("email, then the six-digit code; saved", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    supa.verifyOtp.mockResolvedValue({ error: null });
    const onDone = vi.fn();
    render(<AccountCard next="/audience/a?funnel=1" onDone={onDone} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    fireEvent.change(await screen.findByLabelText(w.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: w.save }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(undefined));
    expect(supa.updateUser).toHaveBeenCalledWith({ email: "buyer@example.com" });
    expect(supa.verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" });
  });
  it("Google outside the in-app browsers, never inside TikTok's", () => {
    as(SAFARI);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(screen.getByRole("button", { name: w.google })).toBeTruthy();
    cleanup();
    as(TIKTOK);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(screen.queryByRole("button", { name: w.google })).toBeNull();
  });
  it("an email that already has an account: one sentence, back to the email (the plan move is off)", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue({ error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    expect(await screen.findByText(w.taken)).toBeTruthy();
    expect(screen.getByLabelText(w.email)).toBeTruthy();
  });
  it("'Confirm email' off: no code field, and the card says saving is unavailable", async () => {
    as(SAFARI);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    supa.updateUser.mockResolvedValue({ data: { user: { id: "anon-1", email: "buyer@example.com" } }, error: null });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    expect(await screen.findByText(w.unavailable)).toBeTruthy();
    expect(screen.queryByLabelText(w.code)).toBeNull();
    log.mockRestore();
  });
  it("a wrong code: one sentence; 'Send again' and 'Use a different email' are there", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    supa.verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    fireEvent.change(await screen.findByLabelText(w.code), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: w.save }));
    expect(await screen.findByText(w.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: w.resend })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: w.otherEmail }));
    expect(screen.getByLabelText(w.email)).toBeTruthy();
  });
});

describe("AccountCard: the save keeps the user id", () => {
  it("nothing is sent before the onboarding stamp: the stamp lands first (the /welcome gate reads it the moment the email is proven)", async () => {
    as(SAFARI);
    const order: string[] = [];
    supa.upsert.mockImplementation(async () => {
      order.push("stamp");
      return { error: null };
    });
    supa.updateUser.mockImplementation(async () => {
      order.push("updateUser");
      return PENDING;
    });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    await sendTo();
    expect(order).toEqual(["stamp", "updateUser"]);
  });
  it("'Send again' asks Supabase for a new email-change code for the same address (never a sign-in code)", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    await sendTo(" Buyer@Example.com ");
    fireEvent.click(screen.getByRole("button", { name: w.resend }));
    await waitFor(() => expect(supa.updateUser).toHaveBeenCalledTimes(2));
    expect(supa.updateUser).toHaveBeenLastCalledWith({ email: "buyer@example.com" });
    expect(supa.signInWithOtp).not.toHaveBeenCalled();
  });
  it("Google links onto the same user (linkIdentity, never a sign-in), back to the funnel's page", async () => {
    as(SAFARI);
    supa.linkIdentity.mockResolvedValue({ data: { provider: "google", url: "https://accounts.google.com/o" }, error: null });
    render(<AccountCard next="/audience/a1?funnel=1" onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: w.google }));
    await waitFor(() => expect(supa.linkIdentity).toHaveBeenCalledTimes(1));
    expect(supa.linkIdentity).toHaveBeenCalledWith({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/audience/a1?funnel=1")}` },
    });
    expect(supa.upsert).toHaveBeenCalled();
  });
  it("a Google link Supabase refuses (manual linking off) is said, never a silent press", async () => {
    as(SAFARI);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    supa.linkIdentity.mockResolvedValue({ data: { provider: "google", url: null }, error: { message: "Manual linking is disabled" } });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: w.google }));
    expect(await screen.findByText(w.unavailable)).toBeTruthy();
    expect(log).toHaveBeenCalledWith("[funnel] google link refused", "Manual linking is disabled");
    expect((screen.getByRole("button", { name: w.google }) as HTMLButtonElement).disabled).toBe(false);
  });
  it("the server's render draws no Google, even for a browser Google accepts (read once mounted): no flash of a control Google refuses", () => {
    as(SAFARI);
    const html = renderToString(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(html).toContain(w.title);
    expect(html).not.toContain(w.google);
  });
});

describe("AccountCard: the code field", () => {
  it("one-time-code friendly: the number pad, the code from the notification, six digits", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    const field = (await sendTo()) as HTMLInputElement;
    expect(field.getAttribute("inputmode")).toBe("numeric");
    expect(field.getAttribute("autocomplete")).toBe("one-time-code");
    expect(field.getAttribute("pattern")).toBe("[0-9]{6}");
  });
  it("a pasted code with a space keeps its six digits; Save waits for all six", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    const field = (await sendTo()) as HTMLInputElement;
    const save = () => screen.getByRole("button", { name: w.save }) as HTMLButtonElement;
    fireEvent.change(field, { target: { value: "419 20" } });
    expect(field.value).toBe("41920");
    expect(save().disabled).toBe(true);
    fireEvent.change(field, { target: { value: "419 207" } });
    expect(field.value).toBe("419207");
    expect(save().disabled).toBe(false);
  });
});

describe("AccountCard: focus and announcements", () => {
  it("the title takes the focus as the card mounts; the code field once the code is sent; the email field again on 'Use a different email'", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: w.title }));
    const code = await sendTo();
    await waitFor(() => expect(document.activeElement).toBe(code));
    fireEvent.click(screen.getByRole("button", { name: w.otherEmail }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(w.email)));
  });
  it("the card's line is a live region from the start, empty until it speaks, and names the field it is about", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue({ error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    const region = document.querySelector("[data-account-line]")!;
    expect(region.getAttribute("role")).toBe("status");
    expect(region.textContent).toBe("");
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    await waitFor(() => expect(region.textContent).toBe(w.taken));
    const email = screen.getByLabelText(w.email);
    expect(email.getAttribute("aria-invalid")).toBe("true");
    expect(email.getAttribute("aria-describedby")).toBe(region.id);
  });
});

describe("AccountCard: a code on its way survives the card mounting again", () => {
  // The pay-first build lands while the buyer saves (the page moves to the audience) and the creator path's upload
  // comes between: the card mounts again, and the code already sent is still the one to type.
  it("mounted again, the card is at the code for the same address; 'Use a different email' forgets it", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    supa.verifyOtp.mockResolvedValue({ error: null });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    await sendTo(" Buyer@Example.com ");
    cleanup();
    const onDone = vi.fn();
    render(<AccountCard next="/x" onDone={onDone} />);
    fireEvent.change(screen.getByLabelText(w.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: w.save }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(undefined));
    expect(supa.verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" });
    expect(supa.updateUser).toHaveBeenCalledTimes(1);
    // Saved: nothing left to come back to.
    cleanup();
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(screen.getByLabelText(w.email)).toBeTruthy();
  });
  it("'Use a different email' forgets the code on its way", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    await sendTo();
    fireEvent.click(screen.getByRole("button", { name: w.otherEmail }));
    cleanup();
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(screen.getByLabelText(w.email)).toBeTruthy();
    expect(screen.queryByLabelText(w.code)).toBeNull();
  });
});
