/** @vitest-environment happy-dom */
/**
 * The legacy (flag off) Billing tab (billing spec 2026-11-26-billing-trial-annual, 2.1 and 6): the plans
 * for sale only (Creator, Pro; Studio is not sold), the trial's words from `TRIAL`, and no "Switch to …"
 * while a plan runs (the checkout refuses a second membership). Rendered for real: the section, the real
 * `useSubscription` and the real CheckoutModal. Stand-in: `fetch` (`/api/subscription` and Whop's
 * checkout route). Every id and address is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.setConfig({ testTimeout: 30_000 });

import { BillingSection } from "../billing-section";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const FREE = { tier: "free", status: "active", isTrial: false, trialEndsAt: null, trialUsed: false, whopConnected: false, cancelAtPeriodEnd: false, currentPeriodEnd: null, usage: null };
const CREATOR = {
  ...FREE,
  tier: "starter",
  trialUsed: true,
  whopConnected: true,
  currentPeriodEnd: "2026-12-14T10:00:00.000Z",
  usage: { used: 188, limit: 500, remaining: 312, enforced: true, inTrial: false, renewsAt: "2026-12-14T10:00:00.000Z", periodStart: "2026-11-14T10:00:00.000Z" },
};

let subscription: Record<string, unknown>;
let checkoutAnswer: () => Response;
let checkouts: unknown[];

beforeEach(() => {
  subscription = { ...FREE };
  checkoutAnswer = () => json({ checkoutConfigId: null, trialApplied: true });
  checkouts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/subscription") return json(subscription);
      if (url === "/api/whop/checkout") {
        checkouts.push(JSON.parse(String(init?.body)));
        return checkoutAnswer();
      }
      return json({ error: "Not found" }, 404);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function renderBilling() {
  render(<BillingSection />);
  return within(await screen.findByRole("heading", { name: /^(Choose a plan|Plans)$/ }).then((h) => h.parentElement!));
}

const planNames = (card: ReturnType<typeof within>) => card.getAllByText(/^(Creator|Pro|Studio)$/).map((el: HTMLElement) => el.textContent);

describe("BillingSection (legacy): the plans for sale", () => {
  it("no plan, the trial unused: Creator and Pro, each for $1, and the trial's words", async () => {
    const card = await renderBilling();
    expect(planNames(card)).toEqual(["Creator", "Pro"]);
    expect(card.getAllByRole("button").map((b) => b.textContent)).toEqual(["Start for $1", "Start for $1"]);
    expect(screen.getByText("Start any plan for $1 — 100 credits over 7 days.")).toBeInTheDocument();
    expect(screen.queryByText(/Studio/)).toBeNull();
  });

  it("no plan, the trial used: each at its price", async () => {
    subscription = { ...FREE, trialUsed: true };
    const card = await renderBilling();
    expect(card.getAllByRole("button").map((b) => b.textContent)).toEqual(["Upgrade · $49/month", "Upgrade · $99/month"]);
  });

  it.each([
    ["a renewing Creator", { ...CREATOR }],
    ["a Creator whose payment failed", { ...CREATOR, status: "past_due" }],
    ["a Creator in the trial", { ...CREATOR, isTrial: true }],
    ["a Studio plan (no longer sold)", { ...CREATOR, tier: "studio" }],
  ])("%s: the plans, and no Switch to … (a second plan would bill twice)", async (_case, stored) => {
    subscription = stored;
    const card = await renderBilling();
    expect(planNames(card)).toEqual(["Creator", "Pro"]);
    expect(card.queryAllByRole("button")).toEqual([]);
    expect(screen.queryByText(/Switch to/)).toBeNull();
  });

  it("the trial's start sends the plan, the trial and the monthly cycle to the checkout", async () => {
    const card = await renderBilling();
    await act(async () => fireEvent.click(card.getAllByRole("button", { name: "Start for $1" })[0]!));
    await waitFor(() => expect(checkouts).toEqual([{ planId: "starter", trial: true, billing: "monthly", funnel: false }]));
  });

  it("an annual Creator: the plan reads $399/yr, not the month's $49/mo", async () => {
    subscription = { ...CREATOR, billing: "annual" };
    render(<BillingSection />);
    expect(await screen.findByText("$399/yr")).toBeInTheDocument();
    expect(screen.queryByText("$49/mo")).toBeNull();
  });

  it("a monthly Creator: the plan reads $49/mo", async () => {
    subscription = { ...CREATOR, billing: "monthly" };
    render(<BillingSection />);
    expect(await screen.findByText("$49/mo")).toBeInTheDocument();
    expect(screen.queryByText("$399/yr")).toBeNull();
  });

  it("the plan could not be checked (503 plan_check_failed): its own retry words, not the status text", async () => {
    checkoutAnswer = () => json({ error: "plan_check_failed" }, 503);
    const card = await renderBilling();
    await act(async () => fireEvent.click(card.getAllByRole("button", { name: "Start for $1" })[0]!));
    const checkout = within(await screen.findByRole("dialog"));
    expect(await checkout.findByText("We couldn't check your plan. Try again in a minute.")).toBeInTheDocument();
    expect(checkout.queryByText(/Failed to create checkout session/)).toBeNull();
  });

  it("another 503 (checkout unavailable): the existing words", async () => {
    checkoutAnswer = () => json({ error: "Checkout is not available for this plan" }, 503);
    const card = await renderBilling();
    await act(async () => fireEvent.click(card.getAllByRole("button", { name: "Start for $1" })[0]!));
    const checkout = within(await screen.findByRole("dialog"));
    expect(await checkout.findByText(/Failed to create checkout session/)).toBeInTheDocument();
  });

  it("a plan already running (409 plan_running): the checkout says to change it on Whop", async () => {
    checkoutAnswer = () => json({ error: "plan_running" }, 409);
    const card = await renderBilling();
    await act(async () => fireEvent.click(card.getAllByRole("button", { name: "Start for $1" })[1]!));
    const checkout = within(await screen.findByRole("dialog"));
    expect(await checkout.findByText("You already have a plan. Change it on Whop.")).toBeInTheDocument();
  });
});
