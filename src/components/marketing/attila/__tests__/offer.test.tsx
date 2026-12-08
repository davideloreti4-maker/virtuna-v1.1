/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { Offer } from "../offer";
import { buildPriceWords, priceWords, type PricingSource } from "../price-words";
import { count, SCALE } from "../scale";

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
const pills = () => within(screen.getByRole("group", { name: "Plans" })).getAllByRole("button");
const pressed = () => pills().filter((b) => b.getAttribute("aria-pressed") === "true").map(said);

/** A card as a reader scans it (Opus Clip's): its name and badge, who it is for, its price, its button, the terms
    under it, then its list. */
function read(card: HTMLElement) {
  const [who, price, terms] = [...card.querySelectorAll(":scope > p")].map(said);
  return {
    name: said(card.querySelector("h3")), badge: card.querySelector("em") ? said(card.querySelector("em")) : null,
    who, price, button: said(within(card).getByRole("link")), terms,
    list: [...card.querySelectorAll("li")].map(said),
  };
}

const EVERY = [
  `Your ${count(SCALE.viewersPerTest)} viewers, built from your account`,
  "See where they scroll away, before you post",
  `${Math.floor(SCALE.dataset / 1e6)}M+ viral videos to steal from`,
  "Remixes, hooks and scripts",
];

describe("the offer (owner 2026-12-08): HeyGen's pill bar over Opus Clip's cards, each its own short $1 button, usage 1x 5x 20x", () => {
  it("leads with the promise and the price, no counts: 'Know before you post.' then 'Start for $1.' in the grey", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const h2 = screen.getByRole("heading", { level: 2 });
    expect(said(h2)).toBe("Know before you post. Start for $1.");
    expect(h2.querySelector("span")).toHaveTextContent("Start for $1.");
  });

  it("puts a pill per plan over the cards, cheapest first, the plan pricing marks (Pro) picked", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(pills().map(said)).toEqual(["Creator", "Pro", "Studio"]);
    expect(pills().every((b) => b.getAttribute("type") === "button")).toBe(true);
    expect(pressed()).toEqual(["Pro"]);
    // the pills come before the cards they pick from
    expect(screen.getByRole("group", { name: "Plans" }).compareDocumentPosition(cards()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a pill picks its plan: one pressed at a time", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    fireEvent.click(pills()[0]!);
    expect(pressed()).toEqual(["Creator"]);
    fireEvent.click(pills()[2]!);
    expect(pressed()).toEqual(["Studio"]);
  });

  it("draws a card per plan: its name, who it is for, its price, its button with 'Cancel anytime' in it, the terms, its list led by its usage", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(cards().map((c) => c.dataset.planCard)).toEqual(["starter", "pro", "studio"]);
    expect(cards().map(read)).toEqual([
      {
        name: "Creator", badge: null, who: "For creators posting a few times a week", price: "$49/month",
        button: "Try Creator for $1 Cancel anytime", terms: "$1 for 3 days, then $49/month",
        list: ["1× usage", ...EVERY],
      },
      {
        name: "Pro", badge: "Best value", who: "For creators who post every day", price: "$99/month",
        button: "Try Pro for $1 Cancel anytime", terms: "$1 for 3 days, then $99/month",
        list: ["5× more usage than Creator", ...EVERY, "Priority support"],
      },
      {
        name: "Studio", badge: null, who: "For agencies running several accounts", price: "$499/month",
        button: "Try Studio for $1 Cancel anytime", terms: "$1 for 3 days, then $499/month",
        list: ["20× more usage than Creator", ...EVERY, "Dedicated support"],
      },
    ]);
    // the usage's figure in bold, as Opus Clip sets its credit count
    expect(cards().map((c) => said(c.querySelector(":scope ul b")))).toEqual(["1×", "5×", "20×"]);
    // each plan's name is a heading under the section's, so a screen reader can jump card to card
    expect(within(offer()).getAllByRole("heading", { level: 3 }).map(said)).toEqual(["Creator", "Pro", "Studio"]);
  });

  it("starts each card's own plan from its button, the renewal right under it, and no other link in the section", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    const go = cards().map((c) => within(c).getByRole("link"));
    expect(go.map((a) => a.getAttribute("href"))).toEqual(["/start?plan=starter", "/start?plan=pro", "/start?plan=studio"]);
    for (const a of go) {
      expect(a).toHaveAttribute("data-start-main");
      // every card's button filled: one card is on a phone's screen at a time (HeyGen's are all filled)
      expect(a.className).toMatch(/inkBtn/);
      expect(a.nextElementSibling).toHaveTextContent(/^\$1 for 3 days, then \$\d+\/month$/);
    }
    expect(within(section()).getAllByRole("link")).toHaveLength(3);
    expect(within(section()).queryByRole("radiogroup")).toBeNull();
  });

  it("frames the plan pricing marks (Pro), Opus Clip's way: its ring", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(cards().map((c) => /lead/.test(c.className))).toEqual([false, true, false]);
  });

  it("says no test or credit amount anywhere (owner 2026-12-08: the usage meter replaces them)", () => {
    render(<Offer words={buildPriceWords(MAIN)} />);
    expect(section().textContent).not.toMatch(/credit|\d[\d,]* (video )?tests?\b|\d[\d,]* (of your )?videos tested|tested a (month|day)/i);
    expect(section().querySelector("details, table, [data-offer-then]")).toBeNull();
    // the library rounded down to whole millions: never more than the hero's counted figure
    expect(Math.floor(SCALE.dataset / 1e6) * 1e6).toBeLessThanOrEqual(SCALE.dataset);
  });

  it("draws every price, plan and day from pricing: other numbers in, other numbers out", () => {
    render(<Offer words={buildPriceWords(ODD)} />);
    expect(said(screen.getByRole("heading", { level: 2 }))).toBe("Know before you post. Start for $2.");
    expect(pills().map(said)).toEqual(["Solo", "Max", "Team"]);
    expect(pressed()).toEqual(["Max"]);
    expect(cards().map((c) => [read(c).name, read(c).badge, read(c).price, read(c).button, read(c).terms, read(c).list[0]])).toEqual([
      ["Solo", null, "$50/month", "Try Solo for $2 Cancel anytime", "$2 for 14 days, then $50/month", "1× usage"],
      ["Max", "Top", "$120/month", "Try Max for $2 Cancel anytime", "$2 for 14 days, then $120/month", "5× more usage than Solo"],
      ["Team", null, "$600/month", "Try Team for $2 Cancel anytime", "$2 for 14 days, then $600/month", "20× more usage than Solo"],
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
