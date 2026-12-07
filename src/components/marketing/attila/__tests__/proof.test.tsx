/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Founder, Proof, Rating, Receipts } from "../proof";
import {
  CROWD, drawn, FOUNDER, isSlot, PROOF, PROOF_PREVIEW, RATING, RECEIPTS, SLOT,
  type FounderEntry, type ProofEntry, type RatingEntry, type ReceiptEntry,
} from "../proof-data";
import { WORDS } from "../words";

afterEach(cleanup);

const CREATOR: ProofEntry = {
  name: "A Creator", handle: "@a.creator", platform: "TikTok", quote: "It works.", before: "1K", after: "9K",
  measure: "average views", photo: "/x.jpg", span: "in 60 days", followers: "12K followers", url: "https://example.com/a",
};
const FOUNDER_REAL: FounderEntry = {
  name: "A Founder", role: "Founder, Attila", photo: "/f.jpg",
  lines: ["I grew my own accounts first.", "Then I built this."],
  stats: [{ figure: "2.1M", label: "followers on own accounts" }],
};
const RATING_REAL: RatingEntry = { score: "4.8", count: "212", source: "Trustpilot", url: "https://example.com/reviews" };

describe("the proof a visitor is shown", () => {
  it("is real entries only: the page ships with open slots, and none of them is drawn outside a preview", () => {
    // the file holds only slots until the owner fills them, and the preview switch is off unless a build sets it
    expect(PROOF.every(isSlot)).toBe(true);
    expect(isSlot(FOUNDER)).toBe(true);
    expect(isSlot(RATING)).toBe(true);
    expect(isSlot(CROWD)).toBe(true);
    expect(RECEIPTS.every(isSlot)).toBe(true);
    expect(PROOF_PREVIEW).toBe(false);
    expect(drawn(PROOF)).toEqual([]);
    const { container } = render(
      <>
        <Proof />
        <Founder />
        <Rating />
        <Receipts />
      </>,
    );
    expect(container.innerHTML).toBe("");
  });

  it("draws a real entry and leaves the slots beside it out", () => {
    render(<Proof entries={[CREATOR, SLOT, SLOT]} preview={false} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(`${WORDS.proof.title} ${WORDS.proof.titleEnd}`);
    expect(screen.getAllByRole("figure")).toHaveLength(1);
    expect(screen.getByText("It works.")).toBeTruthy();
    expect(screen.getByText("1K → 9K")).toBeTruthy();
    expect(screen.getByText("average views, in 60 days")).toBeTruthy();
    expect(screen.getByText("A Creator")).toBeTruthy();
    expect(screen.getByText("@a.creator · 12K followers · TikTok")).toBeTruthy();
    // the result can be checked
    expect(screen.getByRole("link", { name: WORDS.proof.see })).toHaveAttribute("href", CREATOR.url);
    expect(document.body.textContent).not.toContain(WORDS.proof.slot.tag);
  });

  it("in a preview, draws each open slot marked as a placeholder, with no person or number that could pass as real", () => {
    render(<Proof entries={[SLOT, SLOT]} preview />);
    const cards = screen.getAllByRole("figure");
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.textContent).toContain(WORDS.proof.slot.tag);
      expect(card.textContent).toContain("000 → 0.0M");
      expect(card.querySelector("img")).toBeNull();
      expect(card.querySelector("a")).toBeNull();
    }
  });
});

describe("Founder", () => {
  it("shows the founder's own words, name and numbers once they are real", () => {
    render(<Founder entry={FOUNDER_REAL} preview={false} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("I grew my own accounts first.");
    expect(screen.getByText("Then I built this.")).toBeTruthy();
    expect(screen.getByText("A Founder")).toBeTruthy();
    expect(screen.getByText("2.1M")).toBeTruthy();
    expect(document.body.textContent).not.toContain(WORDS.proof.slot.tag);
  });

  it("is a marked placeholder in a preview, and nothing for a visitor", () => {
    const { container, rerender } = render(<Founder entry={SLOT} preview />);
    expect(container.textContent).toContain(WORDS.proof.slot.tag);
    expect(container.textContent).toContain(WORDS.founder.slot.name);
    rerender(<Founder entry={SLOT} preview={false} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("Rating", () => {
  it("names its source and links to where the reviews can be read", () => {
    render(<Rating entry={RATING_REAL} preview={false} />);
    const link = screen.getByRole("link", { name: "4.8 from 212 reviews on Trustpilot" });
    expect(link).toHaveAttribute("href", RATING_REAL.url);
    expect(screen.getByRole("img", { name: WORDS.rating.stars })).toBeTruthy();
  });

  it("is a marked placeholder in a preview, and nothing for a visitor", () => {
    const { container, rerender } = render(<Rating entry={SLOT} preview />);
    expect(container.textContent).toContain(WORDS.proof.slot.tag);
    expect(container.querySelector("a")).toBeNull();
    rerender(<Rating entry={SLOT} preview={false} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("Receipts", () => {
  const SHOT: ReceiptEntry = { label: "First 1M views", image: "/r.png", alt: "Reel insights: 1,000,308 views", who: "@a.creator", url: "https://example.com/p" };

  it("shows a creator's own screenshot under the result it shows, with the way to check it", () => {
    render(<Receipts entries={[SHOT, SLOT]} preview={false} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("First 1M views")).toBeTruthy();
    expect(screen.getByRole("img", { name: SHOT.alt })).toHaveAttribute("src", "/r.png");
    expect(screen.getByRole("link", { name: WORDS.receipts.see })).toHaveAttribute("href", SHOT.url);
  });

  it("is marked placeholders in a preview, and nothing for a visitor", () => {
    const { container, rerender } = render(<Receipts entries={[SLOT, SLOT]} preview />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain(WORDS.proof.slot.tag);
    rerender(<Receipts entries={[SLOT, SLOT]} preview={false} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("the count of creators over the rating", () => {
  it("says the count with a few faces once it is real, and is a marked placeholder in a preview", () => {
    const { container, rerender } = render(<Rating entry={SLOT} crowd={{ count: "1,240", faces: ["/a.jpg", "/b.jpg"] }} preview={false} />);
    expect(container.textContent).toContain(WORDS.crowd.line("1,240"));
    expect(container.querySelectorAll("img")).toHaveLength(2);
    rerender(<Rating entry={SLOT} crowd={SLOT} preview />);
    expect(container.textContent).toContain(WORDS.crowd.slot);
    expect(container.textContent).toContain(WORDS.proof.slot.tag);
    expect(container.querySelector("img")).toBeNull();
  });
});
