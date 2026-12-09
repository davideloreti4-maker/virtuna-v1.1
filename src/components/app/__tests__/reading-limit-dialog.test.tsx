/** @vitest-environment happy-dom */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

import { ReadingLimitDialog } from "@/components/app/reading-limit-dialog";
import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { PAY_FIRST_REFUSAL } from "@/lib/funnel-next/ip-bucket";

/**
 * THE WALL. Four walls, and they must NOT offer the same way out — the trial one especially.
 *
 * The checkout embed is the one thing worth stubbing: it talks to Whop over the network, and
 * what this test cares about is which door we open, not what is behind it.
 */
vi.mock("@/components/app/checkout-modal", () => ({
  CheckoutModal: ({ planId, trial }: { planId: string; trial?: boolean }) => (
    <div data-testid="checkout" data-plan={planId} data-trial={String(!!trial)} />
  ),
}));

/**
 * The activation wall reads two hooks. Every test above this leaves them unmocked, so they
 * degrade to `null` and the personalised branch never fires — which is exactly why the
 * collision below went uncovered. These give a test control over the one input that decides it.
 */
const hooks = vi.hoisted(() => ({
  calibrated: null as { name: string; personas: unknown[] } | null,
  trialUsed: false,
}));
vi.mock("@/hooks/use-calibrated-audience", () => ({
  useCalibratedAudience: () => ({ audience: hooks.calibrated, loading: false }),
}));
vi.mock("@/hooks/use-subscription", () => ({
  useSubscription: () => ({ trialUsed: hooks.trialUsed, usage: null }),
}));

beforeEach(() => {
  hooks.calibrated = null;
  hooks.trialUsed = false;
});

const wall = (over: Partial<CreditQuotaExceeded> = {}): CreditQuotaExceeded => ({
  message: "You've used all 500 credits on your plan this month.",
  tier: "starter",
  used: 500,
  limit: 500,
  inTrial: false,
  reason: "allowance",
  cost: 10,
  ...over,
});

describe("the quota wall", () => {
  it("shows the server's human message, never the slug", () => {
    render(<ReadingLimitDialog open quota={wall()} onClose={vi.fn()} />);

    expect(screen.getByText(/used all 500 credits/i)).toBeTruthy();
    // The regression this whole thing exists to prevent: the machine slug on screen.
    expect(screen.queryByText(/credit_quota_exceeded/)).toBeNull();
    expect(screen.queryByText(/reading_quota_exceeded/)).toBeNull();
  });

  it("offers a TRIAL customer a date, not a second purchase", () => {
    // They have already paid $1 and their plan starts on its own. Putting a checkout in front
    // of them here is a way to charge the same customer twice for the same plan.
    render(
      <ReadingLimitDialog
        open
        quota={wall({
          inTrial: true,
          limit: 50,
          used: 50,
          message: "Your $1 trial includes 50 credits.",
        })}
        renewsAt="2026-07-16T11:00:00.000Z"
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText(/Creator allowance starts July 16/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /start for/i })).toBeNull();
  });

  it("offers a customer with NO plan the $1 trial — the only door in", () => {
    render(
      <ReadingLimitDialog
        open
        quota={wall({ tier: "free", limit: 0, used: 0, message: "Start a plan to run a Reading." })}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
  });

  it("does not say the same sentence twice — the title states the situation, the body the action", () => {
    // The no-plan title used to BE the server's message, so the dialog rendered
    // "Start a plan to run a Reading" as both its heading and its body.
    render(
      <ReadingLimitDialog
        open
        quota={wall({ tier: "free", limit: 0, used: 0, message: "Start a plan to run a Reading." })}
        onClose={vi.fn()}
      />
    );
    expect(screen.getAllByText(/Start a plan to run a Reading/i)).toHaveLength(1);
  });

  it("offers a spent Creator the next plan up, and says when theirs resets", () => {
    render(
      <ReadingLimitDialog open quota={wall()} renewsAt="2026-08-01T00:00:00.000Z" onClose={vi.fn()} />
    );

    expect(screen.getByRole("button", { name: /upgrade to pro/i })).toBeTruthy();
    // "Wait until the 1st" is a real answer, and it costs them nothing — so say it.
    expect(screen.getByText(/reset August 1/i)).toBeTruthy();
    // ...and the offer is priced in the unit being sold.
    expect(screen.getByText(/1,500 credits a month/i)).toBeTruthy();
  });

  it("gives a Studio team at the fair-use ceiling a TIME — no upsell, no misleading reset date", () => {
    // There is nothing above Studio to sell, and the wall resets at midnight UTC — showing
    // the monthly renewal date next to it would be the wrong date.
    render(
      <ReadingLimitDialog
        open
        quota={wall({
          tier: "studio",
          limit: null,
          used: 300,
          reason: "fair_use",
          message: "You've hit today's fair-use ceiling of 300 credits. It resets at midnight UTC.",
        })}
        renewsAt="2026-08-01T00:00:00.000Z"
        onClose={vi.fn()}
      />
    );

    // Title AND body both name the wall — assert each in its own role.
    expect(screen.getByRole("heading", { name: /fair-use ceiling/i })).toBeTruthy();
    expect(screen.getByText(/midnight UTC/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
    expect(screen.queryByText(/reset August 1/i)).toBeNull();
  });

  it("names the /go visitor's actual situation — never 'you don't have a plan yet'", () => {
    // The funnel's highest-intent moment. An anonymous visitor is tier `free` with no plan, so
    // they used to fall into the no-plan branch and get a heading about not having a plan —
    // directly contradicting its own body, one screen after /go promised "free · no account".
    // The $1 door still opens; only the sentence above it changes.
    render(
      <ReadingLimitDialog
        open
        quota={wall({
          tier: "free",
          limit: 10,
          used: 10,
          reason: "demo_used",
          message: "That was your free test. $1 unlocks the simulation and 50 credits for 3 days.",
        })}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: /free test used/i })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /don't have a plan/i })).toBeNull();
    expect(screen.getByText(/\$1 unlocks the simulation/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /start for/i })).toBeTruthy();
  });

  it("does not claim the /go visitor spent a test they still have — the trial wall", () => {
    // One step before the wall above: they tapped a skill the free demo never included (Ideas,
    // hooks, a script…). Their free Test is untouched, so "That's your free test used" would be
    // a lie — and "You don't have a plan yet" is the no-plan branch they also match. The door is
    // the same $1; the sentence is not.
    render(
      <ReadingLimitDialog
        open
        quota={wall({
          tier: "free",
          limit: 10,
          used: 0,
          cost: 1,
          reason: "trial_required",
          message: "$1 unlocks the whole platform for 3 days — every skill.",
        })}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: /needs the trial/i })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /free test used/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: /don't have a plan/i })).toBeNull();
    // The body says what the dollar buys, in the server's sentence's place (the exact sentence is pinned
    // against pricing in reading-limit-dialog.paid.test.tsx; no pick here, so the default plan's price).
    expect(
      screen.getByText(/^Test your videos on your audience for \$1\. \d+ days, then \$49 a month\. Cancel anytime\.$/)
    ).toBeTruthy();
    expect(screen.queryByText(/unlocks the whole platform/i)).toBeNull();
    // The $1 door still opens, and it opens as a TRIAL (not a plan purchase).
    expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
  });

  it("does not push a plan at a trialling Studio's ceiling — a trial never upsells", () => {
    render(
      <ReadingLimitDialog
        open
        quota={wall({ tier: "studio", inTrial: true, limit: 50, used: 50 })}
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
  });

  /**
   * THE COLLISION. An anonymous visitor CAN own a calibrated audience — middleware exempts them
   * from the /welcome redirect rather than blocking them, and `/api/audiences/calibrate` admits
   * anyone `getUser()` returns. Tier `free` then makes `noPlan` true, so the activation branch
   * fired underneath a demo verdict: the heading said "That's your free test used" while the
   * body described a card written for their room and the button read "Write for all 10 — $1".
   * The heading already ordered demo above activation; the body and CTA did not.
   */
  describe("a demo verdict outranks the activation wall", () => {
    it("keeps the demo's own copy when the visitor also has an audience", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };

      render(
        <ReadingLimitDialog
          open
          quota={wall({
            tier: "free",
            limit: 10,
            used: 10,
            cost: 10,
            reason: "demo_used",
            message: "That was your free test. $1 unlocks the whole platform for 3 days.",
          })}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: /free test used/i })).toBeTruthy();
      expect(screen.getByText(/That was your free test/i)).toBeTruthy();
      // The activation copy must not appear under a demo heading.
      expect(screen.queryByText(/written for one of the/i)).toBeNull();
      expect(screen.queryByRole("button", { name: /write for all/i })).toBeNull();
      expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
    });

    it("keeps the trial_required copy too", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };

      render(
        <ReadingLimitDialog
          open
          quota={wall({
            tier: "free",
            limit: 10,
            used: 0,
            cost: 1,
            reason: "trial_required",
            message: "$1 unlocks the whole platform for 3 days — every skill.",
          })}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: /needs the trial/i })).toBeTruthy();
      expect(screen.queryByText(/written for one of the/i)).toBeNull();
      expect(screen.queryByRole("button", { name: /write for all/i })).toBeNull();
    });

    /** The real activation wall still fires — the fix narrows the branch, it does not delete it. */
    it("still personalises for a calibrated creator who is simply out of allowance", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };

      render(
        <ReadingLimitDialog
          open
          quota={wall({
            tier: "free",
            limit: 0,
            used: 0,
            cost: 1,
            reason: "allowance",
            message: "Start a plan — the $1 trial includes 50 credits.",
          })}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: /9 more people to write for/i })).toBeTruthy();
      expect(screen.getByText(/written for one of the 10 people/i)).toBeTruthy();
      expect(screen.getByRole("button", { name: /write for all 10/i })).toBeTruthy();
    });

    /** The funnel's per-IP cap (PAY_FIRST_REFUSAL) reaches the wall on /audience/new and Read again: the creator
     *  hit a connection's daily limit, not the end of a free card, so it is not the activation moment. */
    it("an IP-cap refusal never shows the activation title, nor counts as activation_wall_shown", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };
      __resetFunnel();

      render(<ReadingLimitDialog open quota={wall({ ...PAY_FIRST_REFUSAL })} onClose={vi.fn()} />);

      expect(screen.queryByRole("heading", { name: /more people to write for|your audience is ready/i })).toBeNull();
      expect(screen.queryByText(/written for one of the/i)).toBeNull();
      expect(screen.queryByRole("button", { name: /write for all/i })).toBeNull();
      expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
      expect(__funnelBuffer().map((r) => r.event)).not.toContain("activation_wall_shown");
    });
  });
});

/**
 * The weekly usage meter's 402 (BILLING_METER=usd, spec 2026-12-08 §2): a percentage and a reset instant, never a credit
 * count. Its words say "this week" and "usage"; the reset is read from the refusal itself, in the viewer's time zone.
 */
describe("the wall under the weekly usage meter", () => {
  const usdWall = (over: Partial<CreditQuotaExceeded> = {}): CreditQuotaExceeded => ({
    message: "Upgrade to keep going now, or wait for the reset.",
    tier: "starter",
    inTrial: false,
    reason: "allowance",
    percentUsed: 100,
    resetsAt: "2026-12-14T00:00:00.000Z",
    ...over,
  });
  // The reset in the test machine's own zone, as the browser reads it.
  const DAY_TIME = /(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) \d{1,2}:\d{2} (AM|PM)/;

  it("a spent Creator: this week's limit, when it resets, Pro at 5× Creator's usage; never credits", () => {
    render(<ReadingLimitDialog open quota={usdWall()} onClose={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "You've hit this week's limit" })).toBeTruthy();
    expect(screen.getByText("Upgrade to keep going now, or wait for the reset.")).toBeTruthy();
    expect(screen.getByText(/^Resets /).textContent).toMatch(new RegExp(`^Resets ${DAY_TIME.source}\\.$`));
    expect(screen.getByText("Pro gives you 5× Creator's usage for $99/mo.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/credit/i);
  });

  it("a spent Pro: Studio at 20× Creator's usage", () => {
    render(<ReadingLimitDialog open quota={usdWall({ tier: "pro" })} onClose={vi.fn()} />);
    expect(screen.getByText("Studio gives you 20× Creator's usage for $499/mo.")).toBeTruthy();
  });

  it("a spent Studio: the reset, no plan above it", () => {
    render(<ReadingLimitDialog open quota={usdWall({ tier: "studio", message: "Your usage resets every Monday." })} onClose={vi.fn()} />);
    expect(screen.getByText(/^Resets /)).toBeTruthy();
    expect(screen.queryByText(/gives you/)).toBeNull();
  });

  it("the trial's pool: its own title, the day the plan starts, no checkout", () => {
    render(
      <ReadingLimitDialog
        open
        quota={usdWall({ inTrial: true, resetsAt: "2026-12-10T17:12:00.000Z", message: "Your plan's weekly usage starts when the trial ends." })}
        renewsAt="2026-07-16T11:00:00.000Z"
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: "You've used your trial's usage" })).toBeTruthy();
    expect(screen.getByText(/^Your Creator plan starts /).textContent).toMatch(DAY_TIME);
    // The credit meter's renewal prop is not this meter's reset: never shown beside it.
    expect(screen.queryByText(/July 16/)).toBeNull();
    expect(screen.queryByRole("button", { name: /upgrade|start for/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/credit/i);
  });
});
