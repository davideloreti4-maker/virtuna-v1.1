/** @vitest-environment happy-dom */
/**
 * CheckoutSheet (plan funnel v3 part 1, Task 15): rendered for real (Radix's dialog, the dated timeline, the real local
 * storage). Stand-ins only at the edges: Whop's form (third party; its props are recorded) and `track` (the analytics
 * sink). `usePrepared`'s result is handed in as a plain object: the checkout behind it is network. The plan row's last
 * tests run the real `usePrepared` (and the locked screen under the sheet) with only its own edges stood in: the
 * sign-in, Whop's script loader and `fetch`.
 */
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics/funnel-events", async (o) => ({ ...(await o<object>()), track }));
const whop = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("@/components/checkout/whop-checkout", async (o) => ({
  ...(await o<object>()),
  WhopCheckout: (p: Record<string, unknown>) => (whop.push(p), <div data-testid="whop" />),
}));
const ensureAnonymousSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: () => ensureAnonymousSession() }));
vi.mock("@/lib/analytics/funnel-sink", () => ({ funnelSessionId: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("@whop/elements", () => ({ loadWhop: () => ({}) }));

import { FUNNEL_V3_ANSWERS_KEY, type FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { PICKED_PLAN_KEY, writePickedPlan } from "@/lib/paywall/picked-plan";

import { CheckoutSheet } from "../checkout-sheet";
import { LockedScreen } from "../locked-screen";
import { usePrepared } from "../use-prepared";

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
afterEach(() => vi.unstubAllGlobals());

const changeButton = () => screen.getByRole("button", { name: "Change plan" });
const kept = () => JSON.parse(localStorage.getItem(PICKED_PLAN_KEY) ?? "null");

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

  it("today's short line (one line on a phone); the email kept earlier is in the field", () => {
    render(<CheckoutSheet pay="email" answers={{ goal: "sell", noAccount: true, email: "ana@example.com" }} prepared={prepared() as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    expect(screen.getByText("1,000 simulated viewers and your first Test.")).toBeTruthy();
    expect(screen.getByText("Cancel before and you pay nothing more.")).toBeTruthy();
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
    expect(screen.getByText("Your account has already used its $1 trial. Pro is $99/mo.")).toBeTruthy();
    expect(screen.queryByText("How your trial works")).toBeNull();
    expect(screen.queryByText(/\$1/, { selector: "li *" })).toBeNull();
    // No plan choice and no case card: the price is the plan's, with no trial.
    expect(screen.queryByRole("button", { name: "Change plan" })).toBeNull();
    expect(screen.queryByText("Same hook. Posted twice.")).toBeNull();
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

  it("the case card: the two real stills (the 2M post first), its line read from the pair's data, between the timeline and the email", () => {
    const { container } = render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={prepared() as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    const title = screen.getByText("Same hook. Posted twice.");
    // The numbers, then the source under them: two lines, each one line on a phone.
    const views = screen.getByText("2M views, then 604.");
    expect(views.nextElementSibling?.textContent).toBe("@meals.with.sierra on TikTok");
    expect(views.previousElementSibling).toBe(title);
    const card = title.parentElement!.parentElement!;
    const stills = [...card.querySelectorAll("img")];
    expect(stills.map((i) => i.getAttribute("src"))).toEqual(["/landing/vs/hit.webp", "/landing/vs/flop.webp"]);
    for (const i of stills) {
      expect(i.getAttribute("alt")).toBe("");
      expect(i.getAttribute("loading")).toBe("lazy");
    }
    // After the timeline, before the email's label.
    const order = [...container.ownerDocument.querySelectorAll("ol, img, label")].map((e) => e.tagName);
    expect(order).toEqual(["OL", "IMG", "IMG", "LABEL"]);
    // No rating, review or count beyond the pair's own views.
    expect(card.textContent).not.toMatch(/★|review|rating|creators|users/i);
  });

  it("the charge row's Change opens the plans under it; a pick shows at once, is kept, and prepares a checkout for it once", () => {
    const p = prepared();
    render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={p as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    const change = changeButton();
    expect(change.textContent).toBe("Change");
    expect(change.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("radiogroup", { name: "Plans" })).toBeNull();
    fireEvent.click(change);
    expect(change.getAttribute("aria-expanded")).toBe("true");
    const list = screen.getByRole("radiogroup", { name: "Plans" });
    expect(change.getAttribute("aria-controls")).toBe(list.id);
    const radios = within(list).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual([
      "Creator$49/mo1× usage",
      "Pro$99/mo5× more usage than Creator",
      "Studio$499/mo20× more usage than Creator",
    ]);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    fireEvent.click(within(list).getByRole("radio", { name: /^Pro/ }));
    expect(screen.queryByRole("radiogroup", { name: "Plans" })).toBeNull();
    expect(change.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Pro, $99/mo")).toBeTruthy();
    expect(screen.queryByText("Creator, $49/mo")).toBeNull();
    expect(kept()).toEqual({ plan: "pro", annual: false });
    expect(p.renewCheckout).toHaveBeenCalledTimes(1);
    expect(p.renewCheckout).toHaveBeenCalledWith("pro");
    // checkout_open said the plan shown when the sheet opened, once.
    expect(track.mock.calls.filter((c) => c[0] === "checkout_open")).toEqual([["checkout_open", { planId: "starter", trial: true, funnel: "v3" }]]);
  });

  it("picking the plan already shown closes the list and prepares nothing", () => {
    const p = prepared();
    render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={p as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    fireEvent.click(changeButton());
    fireEvent.click(screen.getByRole("radio", { name: /^Creator/ }));
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(p.renewCheckout).not.toHaveBeenCalled();
    expect(kept()).toBeNull();
  });

  it("the plans by keyboard: Enter on Change opens them, Tab reaches each, Space picks; focus comes back to Change", async () => {
    const user = userEvent.setup();
    const p = prepared();
    render(<CheckoutSheet pay="email" answers={{ goal: "grow", noAccount: true }} prepared={p as never} onEmail={noop} onCard={noop} onClose={noop} onPaid={noop} />);
    act(() => changeButton().focus());
    await user.keyboard("{Enter}");
    expect(changeButton().getAttribute("aria-expanded")).toBe("true");
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /^Creator/ }));
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /^Studio/ }));
    await user.keyboard(" ");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(document.activeElement).toBe(changeButton());
    expect(screen.getByText("Studio, $499/mo")).toBeTruthy();
    expect(p.renewCheckout).toHaveBeenCalledWith("studio");
  });

  it("a plan picked, the renewal still running: the locked screen under the sheet follows at once; the card step waits for it, then mounts Whop with it", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", created: false });
    const bodies: Array<Record<string, unknown>> = [];
    let answerPro!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        if (url !== "/api/whop/checkout") return new Response(null, { status: 204 });
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        bodies.push(body);
        if (body.planId === "starter") return Response.json({ checkoutConfigId: "ch_creator", trialApplied: true });
        return new Promise<Response>((r) => (answerPro = r));
      }),
    );
    function Flow() {
      const [answers, setAnswers] = useState<FunnelV3Answers>({ goal: "grow", noAccount: true });
      const [pay, setPay] = useState<"email" | "card">("email");
      const ready = usePrepared(answers);
      return (
        <>
          <LockedScreen answers={answers} prepared={ready} notice={null} onBuild={noop} />
          <CheckoutSheet
            pay={pay}
            answers={answers}
            prepared={ready}
            onEmail={(email) => {
              setAnswers((a) => ({ ...a, email }));
              setPay("card");
            }}
            onCard={() => setPay("email")}
            onClose={noop}
            onPaid={noop}
          />
        </>
      );
    }
    render(<Flow />);
    await act(async () => {});
    expect(bodies).toEqual([{ planId: "starter", trial: true, funnel: "v3" }]);
    expect(screen.getAllByText("$1 for 3 days, then $49/mo. Cancel anytime.").length).toBeGreaterThan(0);

    fireEvent.click(changeButton());
    fireEvent.click(screen.getByRole("radio", { name: /^Pro/ }));
    await act(async () => {});
    expect(bodies.at(-1)).toEqual({ planId: "pro", trial: true, funnel: "v3" });
    // The renewal is still out: the sheet and the locked screen say Pro already, never the plan before it.
    expect(screen.getByText("Pro, $99/mo")).toBeTruthy();
    expect(screen.getAllByText("$1 for 3 days, then $99/mo. Cancel anytime.").length).toBeGreaterThan(0);
    expect(screen.queryByText("$1 for 3 days, then $49/mo. Cancel anytime.")).toBeNull();

    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { name: "Start your trial" })).toBeTruthy();
    await act(async () => {});
    // Not the Creator session made before the pick: nothing until Pro's is back.
    expect(whop).toHaveLength(0);
    await act(async () => answerPro(Response.json({ checkoutConfigId: "ch_pro", trialApplied: true })));
    expect(whop.at(-1)).toMatchObject({ sessionId: "ch_pro", buyerEmail: "ana@example.com" });
    expect(whop.some((w) => w.sessionId === "ch_creator")).toBe(false);
    expect(bodies).toHaveLength(2);
    (whop.at(-1)!.onPaid as () => void)();
    expect(track).toHaveBeenCalledWith("checkout_paid", { planId: "pro", trial: true, funnel: "v3" });
  });

  it("each step fades in (motion-safe), keyed by the step", () => {
    const props = { answers: { goal: "grow" as const, noAccount: true as const, email: "a@b.co" }, prepared: prepared() as never, onEmail: noop, onCard: noop, onClose: noop, onPaid: noop };
    const { rerender } = render(<CheckoutSheet pay="email" {...props} />);
    const step = () => screen.getByRole("heading", { level: 2 }).closest("[class*='motion-safe:animate-in']")!;
    const first = step();
    expect(first.className).toContain("motion-safe:fade-in-0");
    expect(first.className).toContain("motion-safe:duration-200");
    rerender(<CheckoutSheet pay="card" {...props} />);
    expect(step()).not.toBe(first);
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
