/** @vitest-environment happy-dom */
/**
 * The new-look landing and coming-soon, rendered for real. Nothing is stood in for but the flag: the
 * words come from the same lists and `TRIAL` the legacy page reads, which is what these tests hold.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { FAQ_ITEMS } from "@/components/marketing/faq/faq-accordion";
import { FEATURES } from "@/components/marketing/story/feature-blocks";
import { STEPS } from "@/components/marketing/story/how-it-works";
import { NAV_LINKS } from "@/lib/nav";
import { TRIAL } from "@/lib/pricing";
import { LOGIN_URL, MARKETING_CTA_URL } from "@/lib/routes";

import { ComingSoonNext } from "../coming-soon-next";
import { LandingNext } from "../landing-next";

afterEach(cleanup);

describe("LandingNext", () => {
  it("has a target for every anchor the header offers, in the header's order", () => {
    const { container } = render(<LandingNext />);
    const ids = [...container.querySelectorAll("main > section[id]")].map((s) => s.id);
    const targets = NAV_LINKS.map((l) => l.href.slice(1));
    expect(ids.filter((id) => targets.includes(id))).toEqual(targets);
  });

  it("asks for what the checkout charges, never a free start", () => {
    render(<LandingNext />);
    const starts = screen.getAllByRole("link", { name: `Start for ${TRIAL.price}` });
    expect(starts.length).toBeGreaterThanOrEqual(3);
    for (const link of starts) expect(link).toHaveAttribute("href", MARKETING_CTA_URL);
    expect(screen.queryByRole("link", { name: /free/i })).toBeNull();
    for (const link of screen.getAllByRole("link", { name: "Sign in" })) expect(link).toHaveAttribute("href", LOGIN_URL);
  });

  it("states the trial from TRIAL and sends the plans to /pricing", () => {
    render(<LandingNext />);
    const pricing = within(screen.getByRole("region", { name: "Simple pricing" }));
    expect(pricing.getByText(new RegExp(`${TRIAL.days} days, with ${TRIAL.credits} credits`))).toBeInTheDocument();
    expect(pricing.getByRole("link", { name: "See the plans" })).toHaveAttribute("href", "/pricing");
  });

  it("tells the legacy page's story from the legacy page's own lists", () => {
    render(<LandingNext />);
    for (const step of STEPS) expect(screen.getByRole("heading", { name: step.title })).toBeInTheDocument();
    for (const feature of FEATURES) expect(screen.getByRole("img", { name: feature.alt })).toBeInTheDocument();
    for (const item of FAQ_ITEMS) expect(screen.getByText(item.q)).toBeInTheDocument();
  });

  it("shows no testimonials: the legacy ones are fictional placeholders", () => {
    const { container } = render(<LandingNext />);
    expect(container.querySelector("blockquote")).toBeNull();
    expect(container.querySelector("#testimonials, #social-proof")).toBeNull();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<LandingNext />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("ComingSoonNext", () => {
  it("says so, and leads home", () => {
    render(<ComingSoonNext />);
    expect(screen.getByRole("heading", { level: 1, name: "Coming soon" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
  });
});
