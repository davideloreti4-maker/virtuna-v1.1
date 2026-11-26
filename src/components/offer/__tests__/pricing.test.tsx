/** @vitest-environment happy-dom */

/**
 * The offer page's pricing section states only prices Whop sells (2026-11-26).
 *
 * It used to carry a Monthly/Annual toggle that priced EVERY plan at "12 months billed as 10" —
 * a plan that was never sold. The one annual plan is Creator's, $399 a year (`ANNUAL`), named
 * on Creator's card; Pro has none; Studio is not for sale.
 *
 * The real section. Stand-ins: matchMedia (reduced motion, so reveals land at once) and the
 * Next router the CTA needs, which happy-dom cannot run.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
}));

import { Pricing } from "../sections/pricing";
import { ANNUAL, OFFERED_PLANS, TRIAL, getPlan } from "@/lib/pricing";

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function card(name: string): HTMLElement {
  const article = screen.getByRole("heading", { name }).closest("article");
  if (!article) throw new Error(`no card for ${name}`);
  return article;
}

describe("<Pricing /> on the offer page", () => {
  it("has no billing toggle and no made-up annual price", () => {
    render(<Pricing />);
    expect(screen.queryByRole("group", { name: /billing period/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /annual/i })).toBeNull();
    expect(screen.queryByText(/2 months free/i)).toBeNull();
    expect(screen.queryByText(/billed \$[\d,]+\/yr/i)).toBeNull();
  });

  it("lists the plans for sale at their monthly price, and not Studio", () => {
    render(<Pricing />);
    for (const plan of OFFERED_PLANS) {
      expect(card(plan.name).textContent).toContain(`${plan.price}${plan.priceSuffix}`);
    }
    expect(screen.queryByRole("heading", { name: getPlan("studio").name })).toBeNull();
  });

  it("names Creator's annual plan on Creator's card only", () => {
    render(<Pricing />);
    const line = `or ${ANNUAL.label}`;
    expect(line).toBe("or $399 a year");
    expect(card(getPlan(ANNUAL.planId).name).textContent).toContain(line);
    expect(card(getPlan("pro").name).textContent).not.toContain(ANNUAL.price);
    expect(screen.getAllByText(line)).toHaveLength(1);
  });

  it("states the trial's terms under every card", () => {
    render(<Pricing />);
    expect(screen.getAllByText(TRIAL.microcopy)).toHaveLength(OFFERED_PLANS.length);
  });
});
