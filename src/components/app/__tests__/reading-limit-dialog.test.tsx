/** @vitest-environment happy-dom */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { ReadingLimitDialog } from "@/components/app/reading-limit-dialog";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";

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
  status: "active",
}));
vi.mock("@/hooks/use-calibrated-audience", () => ({
  useCalibratedAudience: () => ({ audience: hooks.calibrated, loading: false }),
}));
vi.mock("@/hooks/use-subscription", () => ({
  useSubscription: () => ({ trialUsed: hooks.trialUsed, status: hooks.status, usage: null }),
}));

beforeEach(() => {
  hooks.calibrated = null;
  hooks.trialUsed = false;
  hooks.status = "active";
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
          limit: 100,
          used: 100,
          message: "Your $1 trial includes 100 credits.",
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

  it.each(["active", "past_due"])(
    "a spent Creator whose plan runs (%s): the next plan is changed on Whop, never a second checkout",
    (status) => {
      hooks.status = status;
      render(
        <ReadingLimitDialog open quota={wall()} renewsAt="2026-08-01T00:00:00.000Z" onClose={vi.fn()} />
      );

      const link = screen.getByRole("link", { name: "Change plan on Whop, opens Whop in a new tab" });
      expect(link.getAttribute("href")).toBe("https://whop.com/hub/memberships");
      expect(link.getAttribute("target")).toBe("_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
      // No checkout door at all: a second membership is refused (409) and once billed twice.
      expect(screen.queryByRole("button", { name: /upgrade|start for/i })).toBeNull();
      expect(screen.queryByText(/gives you/i)).toBeNull();
      // "Wait until the 1st" is a real answer, and it costs them nothing — so say it.
      expect(screen.getByText(/reset August 1/i)).toBeTruthy();
    }
  );

  it("a spent Creator whose plan has stopped (cancelled): the next plan up, priced in credits, through the checkout", async () => {
    hooks.status = "cancelled";
    render(
      <ReadingLimitDialog open quota={wall()} renewsAt="2026-08-01T00:00:00.000Z" onClose={vi.fn()} />
    );

    expect(screen.queryByRole("link", { name: /change plan on whop/i })).toBeNull();
    // ...and the offer is priced in the unit being sold.
    expect(screen.getByText(/Pro gives you 1,500 credits a month/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /upgrade to pro/i }));
    const checkout = await screen.findByTestId("checkout");
    expect(checkout.getAttribute("data-plan")).toBe("pro");
    expect(checkout.getAttribute("data-trial")).toBe("false");
  });

  it("no plan: the checkout as before, and no Whop link", () => {
    render(
      <ReadingLimitDialog
        open
        quota={wall({ tier: "free", limit: 0, used: 0, message: "Start a plan to run a Reading." })}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /change plan on whop/i })).toBeNull();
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

  it("offers a spent Pro no plan above it, nor a Whop link: Studio is not sold", () => {
    render(
      <ReadingLimitDialog
        open
        quota={wall({ tier: "pro", limit: 1500, used: 1500, message: "You've used all 1,500 credits on your plan this month." })}
        renewsAt="2026-08-01T00:00:00.000Z"
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /change plan on whop/i })).toBeNull();
    expect(screen.queryByText(/Studio/)).toBeNull();
    expect(screen.getByText(/reset August 1/i)).toBeTruthy();
  });

  it("offers an existing Studio plan nothing to buy (never a step down to Creator)", () => {
    render(<ReadingLimitDialog open quota={wall({ tier: "studio", limit: null, used: 0 })} onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /change plan on whop/i })).toBeNull();
    expect(screen.queryByText(/Creator gives you/i)).toBeNull();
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
          message: "That was your free test. $1 unlocks the simulation and 100 credits for 7 days.",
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
          message: "$1 unlocks the whole platform for 7 days — every skill, 100 credits.",
        })}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: /needs the trial/i })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /free test used/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: /don't have a plan/i })).toBeNull();
    expect(screen.getByText(/unlocks the whole platform/i)).toBeTruthy();
    // The $1 door still opens, and it opens as a TRIAL (not a plan purchase).
    expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
  });

  it("does not push a plan at a trialling Studio's ceiling — a trial never upsells", () => {
    render(
      <ReadingLimitDialog
        open
        quota={wall({ tier: "studio", inTrial: true, limit: 100, used: 100 })}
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
            message: "That was your free test. $1 unlocks the whole platform for 7 days.",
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
            message: "$1 unlocks the whole platform for 7 days — every skill, 100 credits.",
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
            message: "Start a plan — the $1 trial includes 100 credits.",
          })}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: /9 more people to write for/i })).toBeTruthy();
      expect(screen.getByText(/written for one of the 10 people/i)).toBeTruthy();
      expect(screen.getByRole("button", { name: /write for all 10/i })).toBeTruthy();
    });
  });

  /**
   * SPEC 6a — a SIGNED-IN user with no trial and no plan is now refused with `trial_required`
   * (it used to be `allowance`, limit 0). The body's `isDemo: false` says it is not the /go
   * demo, so they keep the walls they had: the activation wall after their free card, else the
   * no-plan wall. Only the anonymous demo's `trial_required` is "That one needs the trial".
   */
  describe("a signed-in user's trial_required is not the demo's", () => {
    const TRIAL_SENTENCE = "$1 unlocks the whole platform for 7 days — every skill, 100 credits.";
    const signedIn = wall({
      tier: "free",
      limit: 0,
      used: 0,
      cost: 1,
      reason: "trial_required",
      isDemo: false,
      message: TRIAL_SENTENCE,
    });

    beforeEach(() => __resetFunnel());

    it("shows a calibrated creator who spent the free card the activation wall, and tracks it", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };

      render(<ReadingLimitDialog open quota={signedIn} onClose={vi.fn()} />);

      expect(screen.getByRole("heading", { name: /9 more people to write for/i })).toBeTruthy();
      expect(screen.getByText(/written for one of the 10 people/i)).toBeTruthy();
      expect(screen.getByRole("button", { name: /write for all 10/i })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: /needs the trial/i })).toBeNull();

      const walls = __funnelBuffer().filter((e) => e.event === "activation_wall_shown");
      expect(walls).toHaveLength(1);
      expect(walls[0]!.payload.personaCount).toBe(10);
    });

    it("shows an uncalibrated signed-in user the no-plan wall, with the trial's sentence", () => {
      render(<ReadingLimitDialog open quota={signedIn} onClose={vi.fn()} />);

      expect(screen.getByRole("heading", { name: /don't have a plan yet/i })).toBeTruthy();
      expect(screen.getByText(TRIAL_SENTENCE)).toBeTruthy();
      expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
      expect(__funnelBuffer().some((e) => e.event === "activation_wall_shown")).toBe(false);
    });

    it("a trial that ENDED without a plan: says so and names the plans' price, never the server's $1 sentence", () => {
      hooks.trialUsed = true;

      render(<ReadingLimitDialog open quota={signedIn} onClose={vi.fn()} />);

      expect(screen.getByRole("heading", { name: /don't have a plan yet/i })).toBeTruthy();
      expect(screen.getByText("Your trial has ended. Plans from $49 a month.")).toBeTruthy();
      expect(screen.queryByText(TRIAL_SENTENCE)).toBeNull();
      expect(screen.queryByText(/\$1 unlocks/)).toBeNull();
      expect(screen.getByRole("button", { name: "Upgrade · $49/month" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /start for \$1/i })).toBeNull();
    });

    it("leaves the anonymous demo's trial_required as it was, audience or not", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };

      render(
        <ReadingLimitDialog
          open
          quota={{ ...signedIn, limit: 10, isDemo: true }}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: /needs the trial/i })).toBeTruthy();
      expect(screen.queryByText(/written for one of the/i)).toBeNull();
      expect(screen.queryByRole("button", { name: /write for all/i })).toBeNull();
      expect(__funnelBuffer().some((e) => e.event === "activation_wall_shown")).toBe(false);
    });
  });
});
