/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { Offer } from "../offer";
import { buildPriceWords, priceWords, type PricingSource } from "../price-words";
import { datasetAt, SCALE } from "../scale";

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

describe("the offer (owner 2026-12-08): the earlier card, usage tiers, no test or credit amounts", () => {
  it("leads with the promise and the price, no counts: 'Know before you post.' then 'Start for $1.' in the grey", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const h2 = screen.getByRole("heading", { level: 2 });
    expect(said(h2)).toBe("Know before you post. Start for $1.");
    expect(h2.querySelector("span")).toHaveTextContent("Start for $1.");
  });

  it("says $1 for 3 days and nothing under it, then what the dollar gets, a check each, the library's live count third", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const c = card();
    const dollar = c.querySelector("p")!;
    expect(said(dollar)).toBe("$1 for 3 days");
    // no sentences under the price (owner 2026-12-08): the checklist follows it
    expect(dollar.nextElementSibling!.tagName).toBe("UL");
    const gets = [...c.querySelectorAll("ul li")].map(said);
    expect([gets[0], gets[1], gets[3]]).toEqual(["Your 1,000 audience clones", "Your videos tested on them", "Remixes, hooks and scripts"]);
    // the dataset as the hero's counter states it (scale.ts datasetAt): the figure now, never under the counted one
    const n = Number(/^([\d,]+) viral videos to steal from$/.exec(gets[2]!)![1]!.replace(/,/g, ""));
    expect(n).toBeGreaterThanOrEqual(SCALE.dataset);
    expect(n).toBe(datasetAt(Date.now()));
  });

  it("holds the plans as rows, each with its usage as a multiple (1x, 5x, 20x) and its price, Pro picked with Best value, then one $1 button", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(within(card()).getByText("After 3 days")).toBeInTheDocument();
    expect(within(rows()).getAllByRole("radio").map(said)).toEqual([
      "Creator 1× usage $49/mo",
      "Pro Best value 5× usage $99/mo",
      "Studio 20× usage $499/mo",
    ]);
    expect(picked()).toHaveTextContent("Pro");
    expect(section()).toHaveAttribute("data-plan", "pro");
    const go = within(section()).getAllByRole("link");
    expect(go).toHaveLength(1);
    expect(go[0]).toHaveTextContent("Try Attila for $1");
    expect(go[0]).toHaveAttribute("href", "/start?plan=pro");
    expect(go[0]).toHaveAttribute("data-start-main");
    // the button is the card's last thing: no terms line under it
    expect(card().lastElementChild).toBe(go[0]);
  });

  it("says no test or credit amount anywhere (owner 2026-12-08: the usage meter replaces them)", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(section().textContent).not.toMatch(/credit|\d[\d,]* (video )?tests?\b|\d[\d,]* (of your )?videos tested|tested a (month|day)/i);
    expect(section().querySelector("details, table, [data-offer-then]")).toBeNull();
  });

  it("follows the pick: the button starts the plan picked", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    fireEvent.click(within(rows()).getByRole("radio", { name: /Creator/ }));
    expect(picked()).toHaveTextContent("Creator");
    expect(within(card()).getByRole("link")).toHaveAttribute("href", "/start?plan=starter");
    fireEvent.click(within(rows()).getByRole("radio", { name: /Studio/ }));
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

  it("draws every price, plan and day from pricing: other numbers in, other numbers out", () => {
    render(<Offer words={buildPriceWords(ODD)} />);
    expect(said(screen.getByRole("heading", { level: 2 }))).toBe("Know before you post. Start for $2.");
    expect(said(card().querySelector("p"))).toBe("$2 for 14 days");
    expect(within(card()).getByText("After 14 days")).toBeInTheDocument();
    expect(within(rows()).getAllByRole("radio").map(said)).toEqual([
      "Solo 1× usage $50/mo",
      "Max Top 5× usage $120/mo",
      "Team 20× usage $600/mo",
    ]);
  });

  it("has no ladder, no strike-through, no countdown, no guarantee", () => {
    render(<Offer />);
    const text = section().textContent!;
    expect(section().querySelector("s, del")).toBeNull();
    expect(text).not.toMatch(/spots left|sold|ends in|hurry|guarantee|refund/i);
    expect(text).toContain(priceWords().offerTitle);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Offer />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
    expect(await axe(container)).toHaveNoViolations();
  });
});
