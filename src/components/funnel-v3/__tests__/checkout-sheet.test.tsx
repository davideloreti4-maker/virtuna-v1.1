/** @vitest-environment happy-dom */
/**
 * CheckoutSheet (plan funnel v3 part 1, Task 15): rendered for real (Radix's dialog, the dated timeline, the real local
 * storage). Stand-ins only at the edges: Whop's form (third party; its props are recorded) and `track` (the analytics
 * sink). `usePrepared`'s result is handed in as a plain object: the checkout behind it is network.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/funnel-events", async (o) => ({ ...(await o<object>()), track }));
const whop = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("@/components/checkout/whop-checkout", async (o) => ({
  ...(await o<object>()),
  WhopCheckout: (p: Record<string, unknown>) => (whop.push(p), <div data-testid="whop" />),
}));

import { FUNNEL_V3_ANSWERS_KEY } from "@/lib/funnel-v3/answers";
import { writePickedPlan } from "@/lib/paywall/picked-plan";

import { CheckoutSheet } from "../checkout-sheet";

const prepared = () => ({
  checkout: { id: "ch_1", trialApplied: true, planId: "starter" },
  prepareCheckout: vi.fn(async () => ({ id: "ch_1", trialApplied: true, planId: "starter" })),
  renewCheckout: vi.fn(async () => ({ id: "ch_2", trialApplied: true, planId: "starter" })),
});

const FAILED = "Checkout didn't open. Try again in a minute.";
const noop = () => {};
const failLast = (reason = "expired") => act(async () => (whop.at(-1)!.onFail as (r: string) => void)(reason));

beforeEach(() => {
  whop.length = 0;
  track.mockClear();
  localStorage.clear();
  // Only the clock: Radix's dialog uses real timers for its focus scope.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00"));
});

describe("CheckoutSheet", () => {
  it("step 1: the dated timeline, the email, Continue", () => {
    const onEmail = vi.fn();
    render(<CheckoutSheet pay="email" answers={{ goal: "grow", handle: "sierra", platform: "tiktok" }} prepared={prepared() as never} onEmail={onEmail} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByText("How your trial works")).toBeTruthy();
    expect(screen.getByText("Dec 12")).toBeTruthy();
    expect(screen.getByText("Dec 13")).toBeTruthy();
    expect(screen.getByText("Creator, $49/mo")).toBeTruthy();
    const cont = screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    expect(cont.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " Ana@Example.com " } });
    fireEvent.click(cont);
    expect(onEmail).toHaveBeenCalledWith("ana@example.com");
    expect(track).toHaveBeenCalledWith("checkout_open", expect.anything());
    expect(track).toHaveBeenCalledWith("funnel_step", expect.objectContaining({ step: "checkout_email" }));
  });
  it("step 2: Whop's form with the prepared session and the email locked", () => {
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "ana@example.com" }} prepared={prepared() as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByRole("heading", { name: "Start your trial" })).toBeTruthy();
    expect(whop[0]).toMatchObject({ sessionId: "ch_1", buyerEmail: "ana@example.com", lockBuyerEmail: true });
    expect(String(whop[0]!.returnUrl)).toMatch(/\/home\?funnel=paid$/);
    expect(screen.getByText("Secured by Whop. Cancel anytime in Settings.")).toBeTruthy();
  });
  it("a refused session is made again once, then the sentence", async () => {
    const p = prepared();
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={p as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    await failLast();
    expect(p.renewCheckout).toHaveBeenCalledTimes(1);
    await failLast();
    expect(screen.getByText(FAILED)).toBeTruthy();
  });
  it("paid: checkout_paid, then onPaid", () => {
    const onPaid = vi.fn();
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={prepared() as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={onPaid} />);
    (whop[0]!.onPaid as () => void)();
    expect(track).toHaveBeenCalledWith("checkout_paid", { planId: "starter", trial: true, funnel: "v3" });
    expect(onPaid).toHaveBeenCalled();
  });

  // ── Beyond the brief's four: the carried rulings and the edges around them ──

  it("paid: the email leaves this browser before the tab moves; the other answers stay (part 2's fallback)", () => {
    const USER = "11111111-1111-4111-8111-111111111111";
    localStorage.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ userId: USER, goal: "grow", handle: "sierra", platform: "tiktok", email: "a@b.co" }));
    const atPaid = { kept: null as unknown, tracked: false };
    render(
      <CheckoutSheet
        pay="card"
        answers={{ goal: "grow", handle: "sierra", platform: "tiktok", email: "a@b.co" }}
        prepared={prepared() as never}
        onEmail={noop}
        onCard={noop}
        onClose={noop}
        onPaid={() => {
          atPaid.kept = JSON.parse(localStorage.getItem(FUNNEL_V3_ANSWERS_KEY) ?? "null");
          atPaid.tracked = track.mock.calls.some((c) => c[0] === "checkout_paid");
        }}
      />,
    );
    (whop[0]!.onPaid as () => void)();
    expect(atPaid).toEqual({ kept: { userId: USER, goal: "grow", handle: "sierra", platform: "tiktok" }, tracked: true });
  });

  it("no account: today says the first video; the email kept earlier is in the field", () => {
    render(<CheckoutSheet pay="email" answers={{ goal: "sell", noAccount: true, email: "ana@example.com" }} prepared={prepared() as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByText("Your 1,000 simulated viewers built and your first video tested.")).toBeTruthy();
    const field = screen.getByLabelText("Email") as HTMLInputElement;
    expect(field.value).toBe("ana@example.com");
    expect(field.type).toBe("email");
    expect(field.getAttribute("autocomplete")).toBe("email");
    expect(field.getAttribute("inputmode")).toBe("email");
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("the charge row follows the prepared plan, else the plan picked on the landing", () => {
    const pro = { ...prepared(), checkout: { id: "ch_1", trialApplied: true, planId: "pro" } };
    const { unmount } = render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={pro as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByText("Pro, $99/mo")).toBeTruthy();
    unmount();
    writePickedPlan(localStorage, { plan: "studio", annual: false });
    render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={{ ...prepared(), checkout: null } as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByText("Studio, $499/mo")).toBeTruthy();
    expect(track).toHaveBeenCalledWith("checkout_open", expect.objectContaining({ planId: "studio" }));
  });

  it("a refused trial: no $1 timeline; the plan's price in the modal's words, then the email", () => {
    const used = { ...prepared(), checkout: { id: "ch_1", trialApplied: false, planId: "pro" } };
    const { rerender } = render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={used as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByRole("heading", { name: "Get Pro" })).toBeTruthy();
    expect(screen.getByText("Your account has already used its $1 trial — Pro is $99/mo.")).toBeTruthy();
    expect(screen.queryByText("How your trial works")).toBeNull();
    expect(screen.queryByText(/\$1/, { selector: "li *" })).toBeNull();
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
    rerender(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={used as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByRole("heading", { name: "Get Pro" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Start your trial" })).toBeNull();
    (whop.at(-1)!.onPaid as () => void)();
    expect(track).toHaveBeenCalledWith("checkout_paid", { planId: "pro", trial: false, funnel: "v3" });
  });

  it("not prepared yet: the sheet waits for it, then mounts Whop's form with it", async () => {
    let done!: (c: unknown) => void;
    const p = { ...prepared(), checkout: null, prepareCheckout: vi.fn(() => new Promise((r) => (done = r))) };
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={p as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(whop).toHaveLength(0);
    expect(p.prepareCheckout).toHaveBeenCalled();
    await act(async () => done({ id: "ch_9", trialApplied: true, planId: "starter" }));
    expect(whop.at(-1)).toMatchObject({ sessionId: "ch_9", buyerEmail: "a@b.co" });
  });

  it("not prepared and preparing fails: the sentence, no Whop form", async () => {
    const p = { ...prepared(), checkout: null, prepareCheckout: vi.fn(async () => null) };
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={p as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    await act(async () => {});
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(whop).toHaveLength(0);
  });

  it("one load reporting twice (the script and the element) is one refusal", async () => {
    const p = prepared();
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={p as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    const first = whop.at(-1)!.onFail as (r: string) => void;
    await act(async () => {
      first("script failed");
      first("element error");
    });
    expect(p.renewCheckout).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(whop.at(-1)).toMatchObject({ sessionId: "ch_2" });
  });

  it("the renewal is the sheet's one: after Change email and back, a refusal shows the sentence", async () => {
    const p = prepared();
    const props = { answers: { goal: "grow" as const, noAccount: true as const, email: "a@b.co" }, prepared: p as never, onEmail: noop, onCard: noop, onClose: noop, onPaid: noop };
    const { rerender } = render(<CheckoutSheet pay="card" {...props} />);
    await failLast();
    expect(p.renewCheckout).toHaveBeenCalledTimes(1);
    rerender(<CheckoutSheet pay="email" {...props} />);
    rerender(<CheckoutSheet pay="card" {...props} />);
    await failLast();
    expect(p.renewCheckout).toHaveBeenCalledTimes(1);
    expect(screen.getByText(FAILED)).toBeTruthy();
  });

  it("Change email, Close and Esc hand back to the flow; checkout_open once, a funnel_step per step", () => {
    const onCard = vi.fn();
    const onClose = vi.fn();
    const props = { answers: { goal: "grow" as const, handle: "sierra", platform: "tiktok" as const, email: "a@b.co" }, prepared: prepared() as never, onEmail: noop, onCard, onClose, onPaid: noop };
    const { rerender } = render(<CheckoutSheet pay="email" {...props} />);
    rerender(<CheckoutSheet pay="card" {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Change email" }));
    expect(onCard).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(track.mock.calls.filter((c) => c[0] === "checkout_open")).toHaveLength(1);
    const steps = track.mock.calls.filter((c) => c[0] === "funnel_step").map((c) => c[1]);
    expect(steps).toEqual([
      expect.objectContaining({ step: "checkout_email", flow: "v3", goal: "grow", platform: "tiktok", noAccount: false }),
      expect.objectContaining({ step: "checkout_card", flow: "v3", goal: "grow" }),
    ]);
    // Never the handle or the email in an event.
    expect(JSON.stringify(track.mock.calls)).not.toMatch(/sierra|a@b\.co/);
  });

  it("the sheet is white and labelled by its step's title", () => {
    render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={prepared() as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    const dialog = screen.getByRole("dialog", { name: "How your trial works" });
    expect(dialog.style.getPropertyValue("--color-surface")).toBe("#ffffff");
    // The ink button reads the light action tokens, not the dark app's.
    expect(dialog.style.getPropertyValue("--color-action")).toBe("#191918");
    expect(dialog.style.getPropertyValue("--color-action-foreground")).toBe("#ffffff");
    expect(dialog.style.getPropertyValue("--focus-ring")).toBe("#191918");
    expect(dialog.style.getPropertyValue("--color-surface-sunken")).toBe("rgba(25, 25, 24, 0.05)");
  });
});
