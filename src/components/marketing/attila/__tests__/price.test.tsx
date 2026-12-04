/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { Price } from "../price";
import { buildPriceWords, priceWords, type PricingSource } from "../price-words";
import { WORDS } from "../words";

afterEach(cleanup);

/** The billing branch's values (#589): three cards, the year included. Same numbers as price-words.test.ts. */
const PLANS = [
  { id: "starter", name: "Creator", price: "$49", monthlyPriceUsd: 49, creditsPerMonth: 500, tagline: "For the creator posting every week." },
  { id: "pro", name: "Pro", price: "$99", monthlyPriceUsd: 99, creditsPerMonth: 1500, badge: "Best value", tagline: "For the creator who posts daily and can't afford a miss." },
  { id: "studio", name: "Studio", price: "$499", monthlyPriceUsd: 499, creditsPerMonth: null, tagline: "For agencies and teams running many accounts." },
];
const BILLING: PricingSource = {
  TRIAL: { price: "$1", days: 7, credits: 100 },
  PLANS,
  CREDIT_COSTS: { score: 10, remix: 10, script: 2, hooks: 1 },
  ANNUAL: { planId: "starter", price: "$399", yearlyPriceUsd: 399 },
  OFFERED_PLANS: PLANS.filter((p) => p.id !== "studio"),
};

/** The innermost element in `root` whose whole text is `text` (it may hold a <b> inside). */
const whole = (root: HTMLElement, text: string) =>
  within(root).getByText((_, el) => el?.textContent === text && ![...el.children].some((c) => c.textContent === text));

describe("price", () => {
  it("shows the trial line once and one card per plan, nothing under the buttons", () => {
    render(<Price />);
    const w = priceWords();
    expect(screen.getAllByText(w.trialLine)).toHaveLength(1);
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(w.plans.length);
    for (const [i, card] of cards.entries()) {
      const plan = w.plans[i]!;
      const link = within(card).getByRole("link", { name: plan.action });
      expect(link).toHaveAttribute("href", plan.href);
      expect(link.nextElementSibling?.tagName).not.toBe("P"); // no line under the button
      for (const line of plan.included) expect(within(card).getByText(line)).toBeInTheDocument();
    }
  });

  it("has no Everything-in-Attila grid and no trial track", () => {
    render(<Price />);
    expect(screen.queryByText("Everything in Attila")).toBeNull();
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("draws the year from the billing values: the saving, the struck month, the annual link", () => {
    const w = buildPriceWords(BILLING);
    render(<Price words={w} />);
    const cards = screen.getAllByRole("article");
    expect(cards.map((c) => c.dataset.card)).toEqual(["starter", "pro", "yearly"]);
    for (const c of cards) expect(c).toHaveAttribute("data-price-card");

    const [creator, pro, year] = cards as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(creator).getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=starter");
    expect(within(pro).getByText("Best value")).toBeInTheDocument();
    expect(within(pro).getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=pro");

    expect(within(year).getByText("Save $189")).toBeInTheDocument();
    expect(within(year).getByText("$33")).toBeInTheDocument();
    expect(within(year).getByText("$49").tagName).toBe("S");
    const billed = whole(year, "$399 billed today");
    expect(billed.querySelector("b")).toHaveTextContent("$399"); // the amount in bold, as the prototype
    expect(within(year).getByRole("link", { name: "Get the year" })).toHaveAttribute("href", "/start?plan=starter&cycle=annual");
    // each card's rows in order: name (+ badge), who it is for, price, billing note, button, included list; the
    // billing note sits right above the button and nothing follows the button but the list
    for (const [i, card] of cards.entries()) {
      const plan = w.plans[i]!;
      const link = within(card).getByRole("link");
      expect(link.previousElementSibling).toBe(whole(card, plan.billing));
      expect(link.nextElementSibling?.tagName).not.toBe("P");
      expect(link.nextElementSibling).toHaveTextContent(plan.includedTitle);
    }
  });

  it("keeps the line under the cards and the trial terms out of the cards", () => {
    const w = buildPriceWords(BILLING);
    render(<Price words={w} />);
    expect(screen.getByText(w.underCards)).toBeInTheDocument();
    for (const card of screen.getAllByRole("article")) expect(card.textContent).not.toContain(w.trialLine);
  });
});

describe("the phone's plan switcher", () => {
  const section = () => document.getElementById("price")!;
  /** The cards' switcher (the compare table has its own, tested below). */
  const radio = (name: string) =>
    within(screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick })).getByRole("radio", { name });

  it("offers one choice per card, Pro picked, and the section shows Pro before any script runs", () => {
    const w = buildPriceWords(BILLING);
    render(<Price words={w} />);
    const group = screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Creator", "Pro", "Yearly"]);
    expect(within(group).getByRole("radio", { checked: true })).toHaveTextContent("Pro");
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    expect(section()).toHaveAttribute("data-plan", "pro");
  });

  it("puts the picked plan on the section, so the cards (and the compare table) show it", () => {
    render(<Price words={buildPriceWords(BILLING)} />);
    fireEvent.click(radio("Yearly"));
    expect(section()).toHaveAttribute("data-plan", "yearly");
    expect(radio("Yearly")).toHaveAttribute("aria-checked", "true");
    expect(radio("Pro")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(radio("Creator"));
    expect(section()).toHaveAttribute("data-plan", "starter");
  });

  it("moves with the arrow keys, wrapping at the ends, and takes the focus along", () => {
    render(<Price words={buildPriceWords(BILLING)} />);
    const pro = radio("Pro");
    act(() => pro.focus());
    fireEvent.keyDown(pro, { key: "ArrowRight" });
    const year = radio("Yearly");
    expect(section()).toHaveAttribute("data-plan", "yearly");
    expect(document.activeElement).toBe(year);
    expect(year.tabIndex).toBe(0);
    fireEvent.keyDown(year, { key: "ArrowRight" });
    expect(section()).toHaveAttribute("data-plan", "starter");
    fireEvent.keyDown(radio("Creator"), { key: "ArrowLeft" });
    expect(section()).toHaveAttribute("data-plan", "yearly");
    fireEvent.keyDown(year, { key: "ArrowDown" });
    expect(section()).toHaveAttribute("data-plan", "starter");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Price words={buildPriceWords(BILLING)} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("the compare table", () => {
  const section = () => document.getElementById("price")!;
  const table = () => screen.getByRole("table", { name: WORDS.offer.compare.title });

  it("renders the compare table from the price words", () => {
    render(<Price />);
    const t = screen.getByRole("table", { name: "Compare plans" });
    const w = priceWords();
    for (const c of w.compare.columns) expect(within(t).getByRole("columnheader", { name: new RegExp(c.name) })).toBeInTheDocument();
    for (const g of w.compare.groups) for (const r of g.rows) expect(within(t).getByRole("rowheader", { name: r.label })).toBeInTheDocument();
    expect(within(t).getAllByLabelText("Included").length).toBeGreaterThan(0);
  });

  it("draws one column per plan with its price, a group header per group, and a value for every plan in every row", () => {
    const w = buildPriceWords(BILLING);
    render(<Price words={w} />);
    const t = table();
    const ids = w.compare.columns.map((c) => c.id);
    expect(ids).toEqual(["starter", "pro", "yearly"]);

    const heads = within(t).getAllByRole("columnheader");
    expect(heads.map((h) => h.dataset.col)).toEqual(["label", ...ids]);
    for (const [i, c] of w.compare.columns.entries()) {
      expect(heads[i + 1]).toHaveTextContent(c.name);
      expect(heads[i + 1]).toHaveTextContent(c.price); // "$49 a month", "$399 a year": from pricing
    }

    // one row group per group, opened by its title across the whole width
    const bodies = t.querySelectorAll("tbody");
    expect(bodies).toHaveLength(w.compare.groups.length);
    for (const [i, g] of w.compare.groups.entries()) {
      const head = bodies[i]!.querySelector("tr > th[scope='rowgroup']")!;
      expect(head).toHaveTextContent(g.title);
      expect(head).toHaveAttribute("colspan", String(ids.length + 1));
      expect(bodies[i]!.querySelectorAll("th[scope='row']")).toHaveLength(g.rows.length);
    }

    // every cell says which column it is, so a phone can show one plan
    for (const cell of t.querySelectorAll("th, td")) expect(cell).toHaveAttribute("data-col");

    const cellsOf = (label: string) => [...within(t).getByRole("rowheader", { name: label }).parentElement!.querySelectorAll("td")];
    // words as words, true as a check, false as a dash; each value in its plan's column
    const credits = cellsOf("Credits each month");
    expect(credits.map((c) => c.dataset.col)).toEqual(ids);
    expect(credits.map((c) => c.textContent)).toEqual(["500", "1,500", "500"]);
    expect(cellsOf("How it starts").map((c) => c.textContent)).toEqual(["7 days for $1, 100 credits", "7 days for $1, 100 credits", "No trial"]);
    const support = cellsOf("Priority support");
    expect(support.map((c) => within(c).queryByLabelText("Included") !== null)).toEqual([false, true, false]);
    expect(support.map((c) => within(c).queryByLabelText("Not included") !== null)).toEqual([true, false, true]);
    expect(cellsOf("Your strategist, 24/7").every((c) => within(c).queryByLabelText("Included"))).toBe(true);

    // a value for every plan: one cell across all the plan columns
    const simulation = cellsOf("A full simulation");
    expect(simulation).toHaveLength(1);
    expect(simulation[0]).toHaveTextContent("10 credits");
    expect(simulation[0]).toHaveAttribute("colspan", String(ids.length));
    expect(simulation[0]).toHaveAttribute("data-col", "all");
  });

  it("has the two monthly columns only without the year", () => {
    const { ANNUAL: _, ...main } = BILLING;
    render(<Price words={buildPriceWords(main)} />);
    const heads = within(table()).getAllByRole("columnheader");
    expect(heads.map((h) => h.dataset.col)).toEqual(["label", "starter", "pro"]);
    expect(within(table()).getByRole("rowheader", { name: "A script" }).nextElementSibling).toHaveAttribute("colspan", "2");
  });

  it("sits under the cards' line, after the cards", () => {
    const w = buildPriceWords(BILLING);
    render(<Price words={w} />);
    const free = screen.getByText(w.underCards);
    expect(free.compareDocumentPosition(table()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps its phone switcher and the cards' switcher in step through the section's pick", () => {
    render(<Price words={buildPriceWords(BILLING)} />);
    const cardsPick = screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick });
    const tablePick = screen.getByRole("radiogroup", { name: WORDS.offer.compare.pick });
    const checked = (g: HTMLElement) => within(g).getByRole("radio", { checked: true }).textContent;
    expect([checked(cardsPick), checked(tablePick)]).toEqual(["Pro", "Pro"]);

    fireEvent.click(within(tablePick).getByRole("radio", { name: "Yearly" }));
    expect(section()).toHaveAttribute("data-plan", "yearly");
    expect([checked(cardsPick), checked(tablePick)]).toEqual(["Yearly", "Yearly"]);
    expect(within(cardsPick).getByRole("radio", { name: "Yearly" }).tabIndex).toBe(0);

    fireEvent.click(within(cardsPick).getByRole("radio", { name: "Creator" }));
    expect(section()).toHaveAttribute("data-plan", "starter");
    expect([checked(cardsPick), checked(tablePick)]).toEqual(["Creator", "Creator"]);

    const creator = within(tablePick).getByRole("radio", { name: "Creator" });
    act(() => creator.focus());
    fireEvent.keyDown(creator, { key: "ArrowLeft" });
    expect(section()).toHaveAttribute("data-plan", "yearly");
    expect(document.activeElement).toBe(within(tablePick).getByRole("radio", { name: "Yearly" }));
    expect(checked(cardsPick)).toBe("Yearly");
  });
});
