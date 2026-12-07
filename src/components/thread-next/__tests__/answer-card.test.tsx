/** @vitest-environment happy-dom */

/**
 * The card's parts (spec §3 rule 2): the one ink primary (no price, owner 2026-11-27), the card and
 * its header. Rendered for real. (The waiting row is gone: the wait is `run-status.test.tsx`'s.)
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { AnswerCard, AnswerPrimary, CardHeader } from "../answer-card";

afterEach(cleanup);

describe("AnswerPrimary", () => {
  it("never shows a cost: the button is named for its label alone (owner 2026-11-27)", () => {
    render(<AnswerPrimary icon={null} label="Simulate all 3" onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Simulate all 3" });
    expect(button.querySelector("em")).toBeNull();
    expect(button).not.toHaveTextContent(/credit/);
  });

  it("the card's width on a phone; in a thread card from md, its content's width (248 at least)", () => {
    render(<AnswerPrimary icon={null} label="Script the best" onClick={() => {}} />);
    const classes = screen.getByRole("button", { name: /Script the best/ }).className.split(/\s+/);
    expect(classes).toContain("w-full");
    expect(classes).toEqual(
      expect.arrayContaining(["md:[[data-answer=card]_&]:w-auto", "md:[[data-answer=card]_&]:min-w-[248px]"]),
    );
  });

  it("a free action carries no price", () => {
    render(<AnswerPrimary icon={null} label="Add your take" onClick={() => {}} trailingArrow />);
    const button = screen.getByRole("button", { name: "Add your take" });
    expect(button.querySelector("em")).toBeNull();
    expect(button).not.toHaveTextContent(/credit/);
  });

  it("calls onClick", () => {
    const onClick = vi.fn();
    render(<AnswerPrimary icon={null} label="Script the best" onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: /Script the best/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("with an href it is a link", () => {
    render(<AnswerPrimary icon={null} label="Open simulation" href="/simulation/fixture-1" trailingArrow />);
    const link = screen.getByRole("link", { name: "Open simulation" });
    expect(link).toHaveAttribute("href", "/simulation/fixture-1");
  });

  it("with neither it is disabled", () => {
    render(<AnswerPrimary icon={null} label="Script the best" />);
    const button = screen.getByRole("button", { name: /Script the best/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
  });

  it("wide: the card's full width at every size (the pack's footer, spec 2026-12-07 §2.1)", () => {
    render(
      <AnswerCard>
        <AnswerPrimary icon={null} label="Test all 3 on your audience" onClick={() => {}} wide />
      </AnswerCard>,
    );
    const classes = screen.getByRole("button", { name: "Test all 3 on your audience" }).className.split(/\s+/);
    expect(classes).toContain("w-full");
    expect(classes.some((c) => c.includes("w-auto") || c.includes("min-w-[248px]"))).toBe(false);
  });
});

describe("AnswerCard and CardHeader", () => {
  it("render their content", () => {
    render(
      <AnswerCard>
        <CardHeader left="Would stop to watch" right="1 credit each" />
        <p>Row</p>
      </AnswerCard>,
    );
    expect(screen.getByText("Would stop to watch")).toBeInTheDocument();
    expect(screen.getByText("1 credit each")).toBeInTheDocument();
    expect(screen.getByText("Row")).toBeInTheDocument();
  });
});
