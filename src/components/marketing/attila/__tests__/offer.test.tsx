/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { Offer } from "../offer";
import { buildPriceWords, priceWords, type PricingSource } from "../price-words";
import { datasetAt, SCALE } from "../scale";
import { WORDS } from "../words";

afterEach(cleanup);

const PLANS = [
  { id: "starter", name: "Creator", price: "$49", monthlyPriceUsd: 49, creditsPerMonth: 500, seats: 1 },
  { id: "pro", name: "Pro", price: "$99", monthlyPriceUsd: 99, creditsPerMonth: 1500, seats: 1, badge: "Best value", highlighted: true },
  { id: "studio", name: "Studio", price: "$499", monthlyPriceUsd: 499, creditsPerMonth: null, seats: 5 },
];
const COSTS = { score: 10, remix: 10, script: 2, hooks: 1 };
/** main today: Creator, Pro and Studio, all sold, no year. */
const MAIN: PricingSource = { TRIAL: { price: "$1", days: 3, credits: 50 }, PLANS, CREDIT_COSTS: COSTS, UNLIMITED_DAILY_CREDIT_CEILING: 300 };
/** Values no real plan has, so nothing drawn can be a typed number. */
const ODD: PricingSource = {
  TRIAL: { price: "$2", days: 14, credits: 250 },
  PLANS: [
    { id: "starter", name: "Solo", price: "$50", monthlyPriceUsd: 50, creditsPerMonth: 700 },
    { id: "pro", name: "Max", price: "$120", monthlyPriceUsd: 120, creditsPerMonth: 2800, badge: "Top" },
    { id: "studio", name: "Team", price: "$600", monthlyPriceUsd: 600, creditsPerMonth: null },
  ],
  CREDIT_COSTS: { score: 20, remix: 15, script: 3, hooks: 2 },
  UNLIMITED_DAILY_CREDIT_CEILING: 440,
};

const card = () => document.querySelector<HTMLElement>("[data-offer-card]")!;
const said = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const rows = () => within(card()).getByRole("radiogroup");
const picked = () => within(rows()).getByRole("radio", { checked: true });
const section = () => document.getElementById("price")!;

describe("the offer (owner page sketch round 2): one card, the trial first", () => {
  it("says what the dollar tests, then $1 for 3 days with what it holds, what follows, and what it gets", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Test 5 videos for $1.");
    const c = card();
    expect(said(c.querySelector("p"))).toBe("$1 for 3 days 5 video tests · 50 credits");
    expect(c.querySelector("[data-offer-then]")).toHaveTextContent("Then $99 a month for Pro. Cancel before then and you’ve paid $1, nothing more.");
    const gets = [...c.querySelectorAll("ul li")].map(said);
    expect(gets).toHaveLength(4);
    expect([gets[0], gets[1], gets[3]]).toEqual(["Your 1,000 audience clones", "5 of your videos tested on them", "Remixes, hooks and scripts"]);
    // the dataset as the hero's counter states it (scale.ts datasetAt): the figure now, never under the counted one
    const n = Number(/^([\d,]+) viral videos to steal from$/.exec(gets[2]!)![1]!.replace(/,/g, ""));
    expect(n).toBeGreaterThanOrEqual(SCALE.dataset);
    expect(n).toBe(datasetAt(Date.now()));
  });

  it("holds the plans as rows, Pro picked first with Best value, each with what it gives and its price, then one $1 button", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(within(card()).getByText("After 3 days, the plan you pick")).toBeInTheDocument();
    const radios = within(rows()).getAllByRole("radio");
    expect(radios.map(said)).toEqual([
      "Creator 50 videos tested a month $49/mo",
      "Pro Best value 150 videos tested a month $99/mo",
      "Studio Unlimited, up to 30 a day $499/mo",
    ]);
    expect(picked()).toHaveTextContent("Pro");
    expect(section()).toHaveAttribute("data-plan", "pro");
    const go = within(card()).getAllByRole("link");
    expect(go).toHaveLength(1);
    expect(go[0]).toHaveTextContent("Try Attila for $1");
    expect(go[0]).toHaveAttribute("href", "/start?plan=pro");
    expect(go[0]).toHaveAttribute("data-start-main");
  });

  it("follows the pick: the line after the dollar and the button name the plan picked", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    fireEvent.click(within(rows()).getByRole("radio", { name: /Creator/ }));
    expect(picked()).toHaveTextContent("Creator");
    expect(card().querySelector("[data-offer-then]")).toHaveTextContent("Then $49 a month for Creator.");
    expect(within(card()).getByRole("link")).toHaveAttribute("href", "/start?plan=starter");
    fireEvent.click(within(rows()).getByRole("radio", { name: /Studio/ }));
    expect(card().querySelector("[data-offer-then]")).toHaveTextContent("Then $499 a month for Studio.");
    expect(within(card()).getByRole("link")).toHaveAttribute("href", "/start?plan=studio");
  });

  it("moves the pick with the arrow keys, wrapping, and takes the focus along (a radio group)", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const pro = within(rows()).getByRole("radio", { name: /Pro/ });
    expect(pro.tabIndex).toBe(0);
    act(() => pro.focus());
    fireEvent.keyDown(pro, { key: "ArrowDown" });
    expect(picked()).toHaveTextContent("Studio");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(picked()).toHaveTextContent("Creator");
    expect(document.activeElement).toBe(within(rows()).getByRole("radio", { name: /Creator/ }));
  });

  it("draws every price and count from pricing: other numbers in, other numbers out", () => {
    render(<Offer words={buildPriceWords(ODD)} />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Test 12 videos for $2.");
    expect(said(card().querySelector("p"))).toBe("$2 for 14 days 12 video tests · 250 credits");
    expect(within(rows()).getAllByRole("radio").map(said)).toEqual([
      "Solo 35 videos tested a month $50/mo",
      "Max Top 140 videos tested a month $120/mo",
      "Team Unlimited, up to 22 a day $600/mo",
    ]);
    expect(card().querySelector("[data-offer-then]")).toHaveTextContent("Then $120 a month for Max.");
  });

  it("has no ladder, no strike-through, no countdown, no guarantee", () => {
    render(<Offer />);
    const text = section().textContent!;
    expect(section().querySelector("s, del")).toBeNull();
    expect(text).not.toMatch(/spots left|sold|ends in|hurry|guarantee|refund/i);
    expect(text).toContain(priceWords().offerTitle);
  });

  it("folds every plan compared under the card, one tap away, and the table shows the plan picked on a phone", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const table = screen.getByRole("table", { name: WORDS.offer.compare.title });
    const fold = table.closest("details")!;
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")).toHaveTextContent(WORDS.offer.card.compare);
    expect(fold.contains(card())).toBe(false);
    expect(card().compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the table's own switcher and the card's rows share the page's one pick
    const tablePick = screen.getByRole("radiogroup", { name: WORDS.offer.compare.pick });
    fireEvent.click(within(tablePick).getByRole("radio", { name: "Studio" }));
    expect(section()).toHaveAttribute("data-plan", "studio");
    expect(picked()).toHaveTextContent("Studio");
    fireEvent.click(within(rows()).getByRole("radio", { name: /Creator/ }));
    expect(within(tablePick).getByRole("radio", { checked: true })).toHaveTextContent("Creator");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Offer />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
    expect(await axe(container)).toHaveNoViolations();
  });
});
