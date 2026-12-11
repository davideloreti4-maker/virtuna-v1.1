/** @vitest-environment happy-dom */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

import { ReadingLimitDialog } from "@/components/app/reading-limit-dialog";
import { __funnelBuffer, __resetFunnel } from "@/lib/analytics/funnel-events";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { PAY_FIRST_REFUSAL } from "@/lib/funnel-next/ip-bucket";

/** The new look is on in production: the wall is Claude's dialog (wall-surface.flag-off.test.tsx: the old one). */
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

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
  message: "Upgrade to keep going now, or wait for the reset.",
  tier: "starter",
  inTrial: false,
  reason: "allowance",
  percentUsed: 100,
  resetsAt: "2026-12-14T00:00:00.000Z",
  ...over,
});

describe("the quota wall", () => {
  it("never shows the slug, nor the server's sentence: the wall writes its own words (spec 2026-12-11)", () => {
    render(<ReadingLimitDialog open quota={wall()} onClose={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "You've hit this week's limit" })).toBeTruthy();
    expect(screen.queryByText("Upgrade to keep going now, or wait for the reset.")).toBeNull();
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
          resetsAt: "2026-12-10T17:12:00.000Z",
          message: "Your plan's weekly usage starts when the trial ends.",
        })}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText(/^Your Creator plan starts /)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /start for/i })).toBeNull();
  });

  it("offers a customer with NO plan the $1 trial — the only door in", () => {
    render(
      <ReadingLimitDialog
        open
        quota={wall({ tier: "free", percentUsed: 100, resetsAt: null, message: "Start a plan to run a Reading." })}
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
        quota={wall({ tier: "free", percentUsed: 100, resetsAt: null, message: "Start a plan to run a Reading." })}
        onClose={vi.fn()}
      />
    );
    expect(screen.getAllByRole("heading", { name: "Start your trial to keep going" })).toHaveLength(1);
    expect(screen.queryAllByText(/Start a plan to run a Reading/i)).toHaveLength(0);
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
          percentUsed: 100,
          resetsAt: null,
          reason: "demo_used",
          message: "That was your free test. $1 unlocks the whole platform for 3 days — the simulation verdict included.",
        })}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "That was your free test" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /don't have a plan/i })).toBeNull();
    expect(
      screen.getByText(/^Start your trial to see the full verdict and use every skill\. \$1 for 3 days, then \$49 a month\. Cancel anytime\.$/)
    ).toBeTruthy();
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
          percentUsed: 100,
          resetsAt: null,
          reason: "trial_required",
          message: "$1 unlocks the whole platform for 3 days — every skill.",
        })}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: /needs the trial/i })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /free test/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: /don't have a plan/i })).toBeNull();
    // The body says what the dollar buys, in the server's sentence's place (the exact sentence is pinned
    // against pricing in reading-limit-dialog.paid.test.tsx; no pick here, so the default plan's price).
    expect(
      screen.getByText(/^Every skill, tested on your audience\. \$1 for \d+ days, then \$49 a month\. Cancel anytime\.$/)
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
        quota={wall({ tier: "studio", inTrial: true })}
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
            percentUsed: 100,
            resetsAt: null,
            reason: "demo_used",
            message: "That was your free test. $1 unlocks the whole platform for 3 days.",
          })}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: "That was your free test" })).toBeTruthy();
      // The activation wall's words and its count must not appear under a demo heading.
      expect(screen.queryByRole("heading", { name: "Start your trial to keep going" })).toBeNull();
      expect(document.body.textContent).not.toMatch(/written for|write for all|more people/i);
      expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
    });

    it("keeps the trial_required copy too", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };

      render(
        <ReadingLimitDialog
          open
          quota={wall({
            tier: "free",
            percentUsed: 100,
            resetsAt: null,
            reason: "trial_required",
            message: "$1 unlocks the whole platform for 3 days — every skill.",
          })}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: /needs the trial/i })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Start your trial to keep going" })).toBeNull();
    });

    /** The real activation wall still fires and is counted; its words no longer claim a card was just written
     *  (it fired on any refused action, a plain chat question included). */
    it("the calibrated creator out of allowance: the trial's door, counted once as activation_wall_shown", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };
      __resetFunnel();

      render(
        <ReadingLimitDialog
          open
          quota={wall({
            tier: "free",
            percentUsed: 100,
            resetsAt: null,
            reason: "allowance",
            message: "Start a plan — the $1 trial unlocks every skill for 3 days.",
          })}
          onClose={vi.fn()}
        />
      );

      expect(screen.getByRole("heading", { name: "Start your trial to keep going" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Start for $1" })).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/written for|write for all|more people/i);
      expect(__funnelBuffer().filter((r) => r.event === "activation_wall_shown")).toHaveLength(1);
    });

    /** The funnel's per-IP cap (PAY_FIRST_REFUSAL) reaches the wall on /audience/new and Read again: the creator
     *  hit a connection's daily limit, not the end of a free card, so it is not the activation moment. */
    it("an IP-cap refusal never shows the activation title, nor counts as activation_wall_shown", () => {
      hooks.calibrated = { name: "@zachking", personas: Array.from({ length: 10 }) };
      __resetFunnel();

      render(<ReadingLimitDialog open quota={wall({ ...PAY_FIRST_REFUSAL, percentUsed: undefined, resetsAt: undefined })} onClose={vi.fn()} />);

      expect(screen.getByRole("heading", { name: "Today's free builds are used" })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Start your trial to keep going" })).toBeNull();
      expect(screen.getByRole("button", { name: /start for \$1/i })).toBeTruthy();
      expect(__funnelBuffer().map((r) => r.event)).not.toContain("activation_wall_shown");
    });
  });
});

/**
 * The weekly usage meter's 402 (spec 2026-12-08 §2): a percentage and a reset instant, never a credit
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
    expect(screen.getByText(/^Resets /).textContent).toMatch(new RegExp(`^Resets ${DAY_TIME.source}$`));
    expect(screen.getByRole("meter", { name: "Usage this week" }).getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByText("100% used")).toBeTruthy();
    expect(screen.getByText("Pro has 5× Creator's usage, $99 a month.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Upgrade to Pro" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/credit/i);
  });

  it("a spent Pro: Studio at 20× Creator's usage", () => {
    render(<ReadingLimitDialog open quota={usdWall({ tier: "pro" })} onClose={vi.fn()} />);
    expect(screen.getByText("Studio has 20× Creator's usage, $499 a month.")).toBeTruthy();
  });

  it("a spent Studio: the reset, no plan above it", () => {
    render(<ReadingLimitDialog open quota={usdWall({ tier: "studio", message: "Your usage resets every Monday." })} onClose={vi.fn()} />);
    expect(screen.getByText(/^Resets /)).toBeTruthy();
    expect(screen.queryByText(/ has \d+× /)).toBeNull();
    expect(screen.queryByRole("button", { name: /upgrade/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("the trial's pool: its own title, the day the plan starts, no checkout", () => {
    render(
      <ReadingLimitDialog
        open
        quota={usdWall({ inTrial: true, resetsAt: "2026-12-10T17:12:00.000Z", message: "Your plan's weekly usage starts when the trial ends." })}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: "You've used your trial's usage" })).toBeTruthy();
    expect(screen.getByText(/^Your Creator plan starts /).textContent).toMatch(DAY_TIME);
    expect(screen.queryByRole("button", { name: /upgrade|start for/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/credit/i);
  });

  it("a funnel door without a reset says no date at all", () => {
    render(<ReadingLimitDialog open quota={usdWall({ tier: "free", reason: "ip_daily_cap", percentUsed: undefined, resetsAt: undefined, message: "Today's free builds from this connection are used." })} onClose={vi.fn()} />);
    expect(screen.queryByText(/^Resets /)).toBeNull();
    expect(screen.queryByText(/ has \d+× /)).toBeNull();
  });
});
