/** @vitest-environment happy-dom */
/**
 * /coming-soon in the new look, with the marketing header it carries, rendered for real. Nothing is
 * stood in for but the flag: the call to action's price comes from `TRIAL`, which is what these hold.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { TRIAL } from "@/lib/pricing";
import { LOGIN_URL, MARKETING_CTA_URL } from "@/lib/routes";

import { ComingSoonNext } from "../coming-soon-next";

afterEach(cleanup);

describe("ComingSoonNext", () => {
  it("says so, and leads home", () => {
    render(<ComingSoonNext />);
    expect(screen.getByRole("heading", { level: 1, name: "Coming soon" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute("href", "/");
  });

  it("has a header that asks for what the checkout charges, never a free start, and signs in", () => {
    render(<ComingSoonNext />);
    expect(screen.getByRole("link", { name: `Start for ${TRIAL.price}` })).toHaveAttribute("href", MARKETING_CTA_URL);
    expect(screen.queryByRole("link", { name: /free/i })).toBeNull();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", LOGIN_URL);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ComingSoonNext />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});
