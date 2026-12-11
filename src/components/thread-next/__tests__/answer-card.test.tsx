/** @vitest-environment happy-dom */

/**
 * The card's parts (spec §3 rule 2; skill cards redesign, owner 2026-12-10, `.scratch/sc/SPEC.md` PR A rules
 * 1 and 3): the ink primary (no price, owner 2026-11-27) and the secondary beside it, the card and its
 * header. Rendered for real. (The waiting row is gone: the wait is `run-status.test.tsx`'s.)
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { AnswerCard, AnswerFoot, AnswerPrimary, AnswerSecondary, CardHeader } from "../answer-card";

afterEach(cleanup);

describe("AnswerPrimary", () => {
  it("never shows a cost: the button is named for its label alone (owner 2026-11-27)", () => {
    render(<AnswerPrimary icon={null} label="Simulate all 3" onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Simulate all 3" });
    expect(button.querySelector("em")).toBeNull();
    expect(button).not.toHaveTextContent(/credit/);
  });

  // Owner 2026-12-10: a 50 tall bar across the card was louder than the content it acts on. Every primary is
  // now 40 tall, radius 12, its words' width at the start, on a phone and a desk alike, in a card or not.
  it("40 tall, radius 12, 15 / 560, as wide as its content at the start, at every size and outside a card too", () => {
    render(
      <>
        <AnswerCard>
          <AnswerPrimary icon={null} label="Script the best" onClick={() => {}} />
        </AnswerCard>
        <AnswerPrimary icon={null} label="Script this one" onClick={() => {}} />
      </>,
    );
    for (const name of ["Script the best", "Script this one"]) {
      const classes = screen.getByRole("button", { name }).className.split(/\s+/);
      expect(classes).toEqual(expect.arrayContaining(["h-10", "min-h-10", "w-fit", "self-start", "rounded-2xl", "next:rounded-2xl", "text-ui", "font-[560]", "next:font-[560]"]));
      // The Button's own 44 / 14 / 640 / radius 10 and the old bar's widths are gone, not merely outranked.
      for (const gone of ["h-11", "min-h-[44px]", "text-sm", "next:font-[640]", "next:rounded-xl", "w-full", "md:[[data-answer=card]_&]:w-auto"]) {
        expect(classes).not.toContain(gone);
      }
      expect(classes.some((c) => c.includes("248"))).toBe(false);
    }
  });

  it("its icon is drawn at 18, whatever size the caller made it", () => {
    render(<AnswerPrimary icon={<svg data-testid="glyph" width={20} height={20} />} label="Test all 3" onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Test all 3" });
    expect(screen.getByTestId("glyph").parentElement).toHaveAttribute("data-part", "action-icon");
    expect(button.className).toContain("[&_[data-part=action-icon]>svg]:size-[18px]");
    // A little less on the icon's side, as the primary drew it.
    expect(button).toHaveClass("pl-3.5", "px-4");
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

  it("ends on the arrow when it leaves the thread (the editor, the simulation)", () => {
    render(<AnswerPrimary icon={null} label="Open editor" href="/edit/1" trailingArrow />);
    const link = screen.getByRole("link", { name: "Open editor" });
    expect(link.lastElementChild!.tagName.toLowerCase()).toBe("svg");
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

describe("AnswerSecondary and the foot", () => {
  it("the same box as the primary on the sunken tint, in the ink, no edge; described when asked", () => {
    render(
      <>
        <AnswerSecondary icon={null} label="Test" onClick={() => {}} describedBy="why" />
        <span id="why">Couldn&apos;t test</span>
      </>,
    );
    const button = screen.getByRole("button", { name: "Test" });
    expect(button).toHaveClass("h-10", "w-fit", "rounded-2xl", "next:rounded-2xl", "next:bg-surface-sunken", "text-foreground", "next:border-0");
    expect(button).not.toHaveClass("bg-action");
    expect(button).toHaveAccessibleDescription("Couldn't test");
  });

  it("with neither a handler nor an address it is disabled", () => {
    render(<AnswerSecondary icon={null} label="Test" />);
    expect(screen.getByRole("button", { name: "Test" })).toBeDisabled();
  });

  it("the foot holds the primary then the secondary in one row at the start, 8 apart", () => {
    render(
      <AnswerFoot>
        <AnswerPrimary icon={null} label="Script this one" onClick={() => {}} />
        <AnswerSecondary icon={null} label="Test" onClick={() => {}} />
      </AnswerFoot>,
    );
    const primary = screen.getByRole("button", { name: "Script this one" });
    const row = primary.parentElement!;
    expect([...row.children]).toEqual([primary, screen.getByRole("button", { name: "Test" })]);
    expect(row).toHaveClass("flex", "flex-wrap", "items-center", "gap-2");
    expect(row.className).not.toMatch(/justify-(end|center|between)/);
  });
});

describe("AnswerCard's padding", () => {
  it("even: 16 a side on a phone, 20 from md (its top 6 / 10, the first row's own 10 making up the rest)", () => {
    const { container } = render(
      <AnswerCard>
        <CardHeader left="3 hooks" />
      </AnswerCard>,
    );
    const card = container.querySelector<HTMLElement>('[data-answer="card"]')!;
    expect(card).toHaveClass("px-4", "pb-4", "pt-1.5", "md:px-5", "md:pb-5", "md:pt-2.5", "rounded-3xl", "shadow-[var(--shadow-rest)]");
    expect(card.firstElementChild).toHaveClass("pt-2.5");
  });
});
