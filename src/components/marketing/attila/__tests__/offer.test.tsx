/** @vitest-environment happy-dom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { Offer } from "../offer";
import { buildPriceWords, priceWords, type PricingSource } from "../price-words";
import { SCALE } from "../scale";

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
    { id: "pro", name: "Max", price: "$120", monthlyPriceUsd: 120, creditsPerMonth: 2800, badge: "Top", highlighted: true },
    { id: "studio", name: "Team", price: "$600", monthlyPriceUsd: 600, creditsPerMonth: null },
  ],
  CREDIT_COSTS: { score: 20, remix: 15, script: 3, hooks: 2 },
  UNLIMITED_DAILY_CREDIT_CEILING: 440,
};

const offer = () => document.querySelector<HTMLElement>("[data-offer-card]")!;
const said = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const cards = () => [...offer().querySelectorAll<HTMLElement>("[data-plan-card]")];
const section = () => document.getElementById("price")!;

/** A card as a reader scans it: its name line, who it is for, its price line, its button, the terms under it. */
function read(card: HTMLElement) {
  const [who, price, terms] = [...card.querySelectorAll("p")].map(said);
  return { name: said(card.querySelector("h3")), who, price, button: said(within(card).getByRole("link")), terms };
}

describe("the offer (owner 2026-12-08): a SaaS plan card per plan, each its own $1 button, usage 1x 5x 20x", () => {
  it("leads with the promise and the price, no counts: 'Know before you post.' then 'Start for $1.' in the grey", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const h2 = screen.getByRole("heading", { level: 2 });
    expect(said(h2)).toBe("Know before you post. Start for $1.");
    expect(h2.querySelector("span")).toHaveTextContent("Start for $1.");
  });

  it("draws a card per plan, cheapest first: its name, who it is for, its monthly price with its usage, its button, its terms", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(cards().map((c) => c.dataset.planCard)).toEqual(["starter", "pro", "studio"]);
    expect(cards().map(read)).toEqual([
      {
        name: "Creator", who: "For creators posting a few times a week", price: "$49/month1× usage",
        button: "Start Creator for $1", terms: "$1 for 3 days, then $49/month. Cancel anytime.",
      },
      {
        name: "ProBest value", who: "For creators who post every day", price: "$99/month5× usage",
        button: "Start Pro for $1", terms: "$1 for 3 days, then $99/month. Cancel anytime.",
      },
      {
        name: "Studio", who: "For agencies running several accounts", price: "$499/month20× usage",
        button: "Start Studio for $1", terms: "$1 for 3 days, then $499/month. Cancel anytime.",
      },
    ]);
    // each plan's name is a heading under the section's, so a screen reader can jump card to card
    expect(within(offer()).getAllByRole("heading", { level: 3 }).map(said)).toEqual(["Creator", "ProBest value", "Studio", "Every plan includes"]);
  });

  it("starts each card's own plan from its button, and says the renewal right under it", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const go = cards().map((c) => within(c).getByRole("link"));
    expect(go.map((a) => a.getAttribute("href"))).toEqual(["/start?plan=starter", "/start?plan=pro", "/start?plan=studio"]);
    for (const a of go) {
      expect(a).toHaveAttribute("data-start-main");
      // the terms line is what follows the button, the card's last thing
      expect(a.nextElementSibling).toBe(a.closest("[data-plan-card]")!.lastElementChild);
      expect(a.nextElementSibling).toHaveTextContent(/^\$1 for 3 days, then \$\d+\/month\. Cancel anytime\.$/);
    }
    // and nothing else in the section is a button: no radio group, no shared button under the cards
    expect(within(section()).getAllByRole("link")).toHaveLength(3);
    expect(within(section()).queryByRole("radiogroup")).toBeNull();
  });

  it("lights the plan pricing marks (Pro): its ring and its filled button; the others are outlined", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const [creator, pro, studio] = cards();
    expect(pro!.className).toMatch(/lead/);
    expect(creator!.className).not.toMatch(/lead/);
    expect(studio!.className).not.toMatch(/lead/);
    expect(within(pro!).getByRole("link").className).toMatch(/inkBtn/);
    expect(within(creator!).getByRole("link").className).toMatch(/lineBtn/);
    expect(within(studio!).getByRole("link").className).toMatch(/lineBtn/);
  });

  it("says once, under the cards, what every plan includes: the 1,000 viewers, the scroll-away, the library in millions, the making", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const incl = within(offer()).getByRole("heading", { name: "Every plan includes" }).parentElement!;
    expect([...incl.querySelectorAll("li")].map(said)).toEqual([
      "Your 1,000 viewers, built from your account",
      "See where they scroll away, before you post",
      `${Math.floor(SCALE.dataset / 1e6)}M+ viral videos to steal from`,
      "Remixes, hooks and scripts",
    ]);
    // the library rounded down to whole millions: never more than the hero's counted figure
    expect(Math.floor(SCALE.dataset / 1e6) * 1e6).toBeLessThanOrEqual(SCALE.dataset);
    expect(incl.compareDocumentPosition(cards().at(-1)!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("says no test or credit amount anywhere (owner 2026-12-08: the usage meter replaces them)", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(section().textContent).not.toMatch(/credit|\d[\d,]* (video )?tests?\b|\d[\d,]* (of your )?videos tested|tested a (month|day)/i);
    expect(section().querySelector("details, table, [data-offer-then]")).toBeNull();
  });

  it("draws every price, plan and day from pricing: other numbers in, other numbers out", () => {
    render(<Offer words={buildPriceWords(ODD)} />);
    expect(said(screen.getByRole("heading", { level: 2 }))).toBe("Know before you post. Start for $2.");
    expect(cards().map((c) => [read(c).name, read(c).price, read(c).button, read(c).terms])).toEqual([
      ["Solo", "$50/month1× usage", "Start Solo for $2", "$2 for 14 days, then $50/month. Cancel anytime."],
      ["MaxTop", "$120/month5× usage", "Start Max for $2", "$2 for 14 days, then $120/month. Cancel anytime."],
      ["Team", "$600/month20× usage", "Start Team for $2", "$2 for 14 days, then $600/month. Cancel anytime."],
    ]);
    expect(cards()[1]!.className).toMatch(/lead/);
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
