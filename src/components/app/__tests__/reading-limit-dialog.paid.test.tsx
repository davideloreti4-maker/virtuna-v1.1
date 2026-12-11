/** @vitest-environment happy-dom */
import { StrictMode, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CheckoutModal } from "@/components/app/checkout-modal";
import { CreditWallListener } from "@/components/app/credit-wall-listener";
import { ReadingLimitDialog } from "@/components/app/reading-limit-dialog";
import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import { raiseCreditWall, raisedWall } from "@/lib/billing/credit-wall";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { openPaywall, paywallPaid, PLAN_WAIT } from "@/lib/paywall/open";
import { readPickedPlan, writePickedPlan } from "@/lib/paywall/picked-plan";
import * as pricing from "@/lib/pricing";
import { TRIAL, getPlan, type PaidPlanId } from "@/lib/pricing";

/** The new look is on in production: the wall is Claude's dialog (wall-surface.flag-off.test.tsx: the old one). */
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

/**
 * THE WALL, PAID — from `openPaywall` to the action running, through the real listener, dialog, checkout
 * modal, subscription hook and picked-plan store. Two things are stood in for, both I/O: `fetch` (the plan,
 * the audiences, the checkout's creation) and Whop's embed, whose button is a finished payment.
 *
 * The wall is found by its role, never by its title: which of the dialog's titles a signed-in creator's
 * `trial_required` gets is PR #589's to change. What is pinned here is the plan bought, what the wall says the
 * dollar buys, and what happens to the action.
 */
const embed = vi.hoisted(() => ({ completions: 1 }));
vi.mock("@whop/elements", () => ({ loadWhop: () => Promise.resolve({}) }));
vi.mock("@whop/elements-react", () => ({
  WhopElements: ({ children }: { children: ReactNode }) => <>{children}</>,
  Checkout: ({ onComplete }: { onComplete?: (c: { result: string; sessionId: string; paymentId: string }) => void }) => (
    <button
      type="button"
      onClick={() => {
        for (let i = 0; i < embed.completions; i++) onComplete?.({ result: "payment", sessionId: "chs_1", paymentId: "pay_1" });
      }}
    >
      finish-payment
    </button>
  ),
  CheckoutElement: () => null,
}));

const FREE = { tier: "free", isTrial: false, trialUsed: false };
/** What the webhook leaves once the payment has landed. */
const TRIAL_ON = { tier: "starter", isTrial: true, trialUsed: true };

/** What `/api/subscription` answers now; a test changes it to land the webhook. */
let plan: Record<string, unknown>;
let audiences: unknown[];
/** Whether `/api/whop/checkout` gives the trial it is asked for. */
let trialGranted: boolean;
/** The bodies `/api/whop/checkout` was sent. */
let checkouts: Array<Record<string, unknown>>;
let planReads: () => number;

const answer = (body: unknown) => new Response(JSON.stringify(body));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The sentence worked out from pricing a second time, not read from the code under test. */
const offer = (planId: PaidPlanId) =>
  `Every skill, tested on your audience. ${TRIAL.price} for ${TRIAL.days} days, then ${getPlan(planId).price} a month. Cancel anytime.`;

beforeEach(() => {
  plan = FREE;
  audiences = [];
  trialGranted = true;
  checkouts = [];
  embed.completions = 1;
  window.localStorage.clear();
  __resetFunnel();
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/subscription") return answer(plan);
    if (url === "/api/audiences") return answer({ audiences });
    if (url === "/api/whop/checkout") {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      checkouts.push(body);
      return answer({ checkoutConfigId: "ch_test", planId: body.planId, trialApplied: trialGranted && body.trial === true });
    }
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  planReads = () => fetchMock.mock.calls.filter(([input]) => String(input) === "/api/subscription").length;
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A creator without a plan asks for `pending` (Test on my viewers): `openPaywall` raises the wall. */
async function ask(pending: () => void | Promise<void> = vi.fn()): Promise<HTMLElement> {
  await act(() => openPaywall({ reason: "trial_required", context: {}, pending }));
  return screen.findByRole("dialog");
}

/** The wall's door, then a finished payment in the checkout it opens. */
async function pay(door = `Start for ${TRIAL.price}`): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: door }));
  fireEvent.click(await screen.findByRole("button", { name: "finish-payment" }));
}

const gone = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

describe("the plan picked on the landing", () => {
  it("a Pro pick: the wall prices Pro, the checkout is asked for Pro's trial and names Pro", async () => {
    writePickedPlan(window.localStorage, { plan: "pro", annual: false });
    render(<CreditWallListener />);
    const wall = await ask();
    expect(within(wall).getByText(offer("pro"))).toBeTruthy();
    expect(offer("pro")).toContain("then $99 a month");
    expect(screen.queryByText(/unlocks the whole platform/)).toBeNull();

    fireEvent.click(within(wall).getByRole("button", { name: `Start for ${TRIAL.price}` }));
    const checkout = await screen.findByRole("dialog", { name: `Start Pro for ${TRIAL.price}` });
    // The checkout no longer repeats the wall's offer (owner, 2026-12-07): its title names the plan, Whop's form the price.
    expect(within(checkout).queryByText(offer("pro"))).toBeNull();
    await waitFor(() => expect(checkouts).toHaveLength(1));
    expect(checkouts[0]).toMatchObject({ planId: "pro", trial: true });
    expect(screen.queryByText(/Creator/)).toBeNull();
    expect(screen.queryByText(/\$49/)).toBeNull();
  });

  it("a Studio pick, while pricing sells Studio: the wall prices Studio, the checkout is asked for Studio's trial", async () => {
    // Billing (#589) lists what is sold (`OFFERED_PLANS`) and takes Studio off it: the pick is then refused
    // where it is read (`picked-plan.ts`) and the wall is the default plan's. Until that list exists, Studio.
    const offered = (pricing as Record<string, unknown>).OFFERED_PLANS as readonly { id: string }[] | undefined;
    const bought: PaidPlanId = !offered || offered.some((p) => p.id === "studio") ? "studio" : "starter";
    if (!offered) expect(bought).toBe("studio");
    expect(offer("studio")).toContain("then $399 a month");

    writePickedPlan(window.localStorage, { plan: "studio", annual: false });
    render(<CreditWallListener />);
    const wall = await ask();
    expect(within(wall).getByText(offer(bought))).toBeTruthy();

    fireEvent.click(within(wall).getByRole("button", { name: `Start for ${TRIAL.price}` }));
    const checkout = await screen.findByRole("dialog", { name: `Start ${getPlan(bought).name} for ${TRIAL.price}` });
    // The checkout no longer repeats the wall's offer (owner, 2026-12-07): its title names the plan, Whop's form the price.
    expect(within(checkout).queryByText(offer(bought))).toBeNull();
    await waitFor(() => expect(checkouts).toHaveLength(1));
    expect(checkouts[0]).toMatchObject({ planId: bought, trial: true });
  });

  it("no pick: Creator, as before", async () => {
    render(<CreditWallListener />);
    const wall = await ask();
    expect(within(wall).getByText(offer("starter"))).toBeTruthy();
    expect(offer("starter")).toContain("then $49 a month");

    fireEvent.click(within(wall).getByRole("button", { name: `Start for ${TRIAL.price}` }));
    const checkout = await screen.findByRole("dialog", { name: `Start Creator for ${TRIAL.price}` });
    // The checkout no longer repeats the wall's offer (owner, 2026-12-07): its title names the plan, Whop's form the price.
    expect(within(checkout).queryByText(offer("starter"))).toBeNull();
    await waitFor(() => expect(checkouts).toHaveLength(1));
    expect(checkouts[0]).toMatchObject({ planId: "starter", trial: true });
  });

  it("a yearly pick starts the monthly plan's trial (the checkout has no yearly billing until PR #589)", async () => {
    writePickedPlan(window.localStorage, { plan: "starter", annual: true });
    render(<CreditWallListener />);
    const wall = await ask();
    expect(within(wall).getByText(offer("starter"))).toBeTruthy();
    fireEvent.click(within(wall).getByRole("button", { name: `Start for ${TRIAL.price}` }));
    await waitFor(() => expect(checkouts).toHaveLength(1));
    expect(checkouts[0]).toMatchObject({ planId: "starter", trial: true });
  });

  it("the pick is kept until its checkout is paid: not by the wall opening, not by a checkout left unpaid", async () => {
    const pick = { plan: "pro", annual: false } as const;
    writePickedPlan(window.localStorage, pick);
    render(<CreditWallListener />);
    await ask();
    fireEvent.click(await screen.findByRole("button", { name: `Start for ${TRIAL.price}` }));
    await screen.findByRole("button", { name: "finish-payment" });
    expect(readPickedPlan(window.localStorage)).toEqual(pick);
    // The checkout is left (Escape), then the wall is closed: nothing was bought.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "finish-payment" })).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    await gone();
    expect(readPickedPlan(window.localStorage)).toEqual(pick);

    // Asked again, and paid this time.
    await ask();
    await pay();
    expect(checkouts.at(-1)).toMatchObject({ planId: "pro", trial: true });
    expect(readPickedPlan(window.localStorage)).toBeNull();
  });

  it("a used trial keeps the full-price door: Creator, whatever was picked, and the wall unlocks a plan", async () => {
    plan = { ...FREE, trialUsed: true };
    writePickedPlan(window.localStorage, { plan: "pro", annual: false });
    const pending = vi.fn();
    render(<CreditWallListener />);
    await ask(pending);
    await pay(`Start ${getPlan("starter").name}`);
    expect(checkouts[0]).toMatchObject({ planId: "starter", trial: false });
    expect(await screen.findByRole("dialog", { name: "Unlocking your plan…" })).toBeTruthy();
    plan = { tier: "starter", isTrial: false, trialUsed: true };
    await wait(PLAN_WAIT.maxStepMs);
    await waitFor(() => expect(pending).toHaveBeenCalledOnce());
  });
});

describe("after the payment, the action the creator asked for", () => {
  it("the wall stays and says it is unlocking; once the plan shows it closes and the action runs, once", async () => {
    const pending = vi.fn();
    render(<CreditWallListener />);
    const wall = await ask(pending);
    await pay();

    // The same dialog, not a new one: nothing closes and reopens between the payment and the action.
    const unlocking = await screen.findByRole("dialog", { name: "Unlocking your trial…" });
    expect(unlocking).toBe(wall);
    expect(within(unlocking).getByText("Payment received. This takes a few seconds.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /start for/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "finish-payment" })).toBeNull();
    expect(__funnelBuffer().filter((e) => e.event === "checkout_paid")).toHaveLength(1);
    expect(pending).not.toHaveBeenCalled();

    // The webhook has not landed at the first read: still unlocking, nothing run. (The exact pacing of the
    // reads is pinned in open.test.ts, on a clock that only the test moves.)
    const before = planReads();
    await wait(PLAN_WAIT.firstMs);
    await waitFor(() => expect(planReads()).toBeGreaterThan(before));
    expect(screen.getByRole("dialog", { name: "Unlocking your trial…" })).toBeTruthy();
    expect(pending).not.toHaveBeenCalled();

    // The webhook lands; the longest gap between two reads is enough for the next one to see it.
    plan = TRIAL_ON;
    await wait(PLAN_WAIT.maxStepMs);
    await waitFor(() => expect(pending).toHaveBeenCalledOnce());
    await gone();
    await wait(PLAN_WAIT.totalMs);
    expect(pending).toHaveBeenCalledOnce();
  });

  it("the plan does not show in time: the wall says so plainly, and the action is not run", async () => {
    const pending = vi.fn();
    render(<CreditWallListener />);
    const wall = await ask(pending);
    await pay();
    await screen.findByRole("dialog", { name: "Unlocking your trial…" });

    await wait(PLAN_WAIT.totalMs);
    const late = await screen.findByRole("dialog", { name: "Payment received" });
    expect(late).toBe(wall);
    expect(within(late).getByText("Your plan is still activating. Try again in a moment.")).toBeTruthy();
    expect(pending).not.toHaveBeenCalled();

    // The plan landing after that runs nothing behind the creator's back; the wall closes on Close.
    plan = TRIAL_ON;
    await wait(PLAN_WAIT.totalMs);
    expect(pending).not.toHaveBeenCalled();
    fireEvent.click(within(late).getByRole("button", { name: "Close" }));
    await gone();
  });

  it("the embed reporting the payment twice: the wall keeps unlocking, and the action runs once", async () => {
    embed.completions = 2;
    const pending = vi.fn();
    render(<CreditWallListener />);
    await ask(pending);
    await pay();
    expect(await screen.findByRole("dialog", { name: "Unlocking your trial…" })).toBeTruthy();
    plan = TRIAL_ON;
    await wait(PLAN_WAIT.maxStepMs);
    await waitFor(() => expect(pending).toHaveBeenCalledOnce());
    await gone();
    await wait(PLAN_WAIT.totalMs);
    expect(pending).toHaveBeenCalledOnce();
  });

  it("under StrictMode's double effects: still kept, still once", async () => {
    const pending = vi.fn();
    render(
      <StrictMode>
        <CreditWallListener />
      </StrictMode>
    );
    await ask(pending);
    await pay();
    await screen.findByRole("dialog", { name: "Unlocking your trial…" });
    plan = TRIAL_ON;
    await wait(PLAN_WAIT.maxStepMs);
    await waitFor(() => expect(pending).toHaveBeenCalledOnce());
    await gone();
  });

  it("closed without paying: the action is dropped (nothing is left for that wall to run)", async () => {
    const pending = vi.fn();
    render(<CreditWallListener />);
    const wall = await ask(pending);
    const raised = raisedWall()!;
    fireEvent.click(within(wall).getByRole("button", { name: "Not now" }));
    await gone();
    // Asked of the module directly: a payment reported for the closed wall has nothing to run.
    expect(paywallPaid(raised)).toBeNull();
    plan = TRIAL_ON;
    await wait(PLAN_WAIT.totalMs);
    expect(pending).not.toHaveBeenCalled();
  });

  it("closed while it unlocks: the action is dropped, though the plan shows a moment later", async () => {
    const pending = vi.fn();
    render(<CreditWallListener />);
    await ask(pending);
    await pay();
    const unlocking = await screen.findByRole("dialog", { name: "Unlocking your trial…" });
    fireEvent.click(within(unlocking).getByRole("button", { name: "Close" }));
    await gone();
    plan = TRIAL_ON;
    await wait(PLAN_WAIT.totalMs);
    expect(pending).not.toHaveBeenCalled();
  });

  it("a server 402's wall keeps nothing: paid, it closes at once and reads no plan, as before", async () => {
    const other = vi.fn();
    render(<CreditWallListener />);
    // The hardest case: an action's wall is still up when a 402 from elsewhere raises its own over it. The
    // action was kept for the first wall, so the wall now on screen has none to run.
    await ask(other);

    const server: CreditQuotaExceeded = {
      message: "Start a plan to run a Reading.",
      tier: "free",
      inTrial: false,
      reason: "allowance",
      percentUsed: 100,
      resetsAt: null,
    };
    act(() => raiseCreditWall(server));
    const wall = await screen.findByRole("dialog");
    // The server's sentence is not shown (the wall writes its own words); the trial's door is the same.
    expect(await within(wall).findByRole("heading", { name: "Start your trial to keep going" })).toBeTruthy();
    expect(within(wall).queryByText(server.message)).toBeNull();
    const reads = planReads();
    await pay();
    await gone();
    expect(screen.queryByText(/unlocking/i)).toBeNull();
    plan = TRIAL_ON;
    await wait(PLAN_WAIT.totalMs);
    expect(planReads()).toBe(reads);
    expect(other).not.toHaveBeenCalled();
  });

  it("a wall mounted without the listener (the composer's own): paid, its onClose is called once, at once", async () => {
    const onClose = vi.fn();
    const quota: CreditQuotaExceeded = {
      message: "Start a plan to run a Reading.",
      tier: "free",
      inTrial: false,
      reason: "allowance",
      percentUsed: 100,
      resetsAt: null,
    };
    render(<ReadingLimitDialog open quota={quota} onClose={onClose} />);
    const reads = planReads();
    await pay();
    expect(checkouts[0]).toMatchObject({ planId: "starter", trial: true });
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByText(/unlocking/i)).toBeNull();
    await wait(PLAN_WAIT.totalMs);
    expect(planReads()).toBe(reads);
  });
});

describe("what the trial's wall says", () => {
  /**
   * THE FUNNEL'S OWN CASE: a new account builds its audience free, then asks for a Test. It is told what the
   * dollar tests, not the just-activated wall's sentence about a card (none was written for it).
   *
   * ⚠️ PR #589 redraws a signed-in `trial_required` as the no-plan or the just-activated wall. Merged as it
   * stands, a creator with an audience gets the card's wall here and this fails: that is the decision to take
   * there, not a flake.
   */
  it("a creator with a calibrated audience who asked for a Test: what the dollar buys, and the $1 door", async () => {
    audiences = [{ id: "aud-own", name: "@nia.cooks", is_general: false, personas: Array.from({ length: 10 }, (_, i) => ({ id: `p${i}` })) }];
    render(<CreditWallListener />);
    const wall = await ask();
    // Once the audience has been read (it decides the just-activated wall), the wall is still the trial's.
    await wait(50);
    expect(within(wall).getByText(offer("starter"))).toBeTruthy();
    expect(within(wall).queryByText(/written for|write for all|more people/i)).toBeNull();
    expect(within(wall).getByRole("button", { name: `Start for ${TRIAL.price}` })).toBeTruthy();
  });

  it("names no count or price that is not pricing's, and has no em dash", async () => {
    render(<CreditWallListener />);
    const wall = await ask();
    const body = within(wall).getByText(offer("starter")).textContent ?? "";
    expect(body).not.toContain("—");
    expect(body).toContain("Every skill, tested on your audience.");
    expect(body).not.toMatch(/credit/i);
    expect(body).toContain(`${TRIAL.days} days`);
  });
});

describe("the checkout modal", () => {
  it("a trial the server refuses: the plan at full price, the trial's price read from pricing", async () => {
    trialGranted = false;
    render(<CheckoutModal open onClose={vi.fn()} planId="pro" trial />);
    const checkout = await screen.findByRole("dialog", { name: "Get Pro" });
    expect(within(checkout).getByText(`Your account has already used its ${TRIAL.price} trial — Pro is $99/mo.`)).toBeTruthy();
    expect(checkouts[0]).toMatchObject({ planId: "pro", trial: true });
  });
});
