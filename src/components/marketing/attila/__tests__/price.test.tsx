/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { Price } from "../price";
import { buildPriceWords, priceWords, type PlanCard, type PricingSource } from "../price-words";
import { WORDS } from "../words";

afterEach(cleanup);

const PLANS = [
  { id: "starter", name: "Creator", price: "$49", monthlyPriceUsd: 49, creditsPerMonth: 500, seats: 1 },
  { id: "pro", name: "Pro", price: "$99", monthlyPriceUsd: 99, creditsPerMonth: 1500, seats: 1, badge: "Best value", highlighted: true },
  { id: "studio", name: "Studio", price: "$499", monthlyPriceUsd: 499, creditsPerMonth: null, seats: 5 },
];
const COSTS = { score: 10, remix: 10, script: 2, hooks: 1 };
/** main today: Creator, Pro and Studio, all sold, no year. Same numbers as price-words.test.ts. */
const MAIN: PricingSource = { TRIAL: { price: "$1", days: 3, credits: 50 }, PLANS, CREDIT_COSTS: COSTS, UNLIMITED_DAILY_CREDIT_CEILING: 300 };
/** The billing branch's values (#589): a longer trial, the year, Studio not offered. */
const BILLING: PricingSource = {
  TRIAL: { price: "$1", days: 7, credits: 100 },
  PLANS,
  CREDIT_COSTS: COSTS,
  UNLIMITED_DAILY_CREDIT_CEILING: 300,
  ANNUAL: { planId: "starter", price: "$399", yearlyPriceUsd: 399 },
  OFFERED_PLANS: PLANS.filter((p) => p.id !== "studio"),
};
/** Every plan and the year: four cards. */
const FOUR: PricingSource = { ...MAIN, ANNUAL: BILLING.ANNUAL };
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

/** The innermost element in `root` whose whole text is `text` (it may hold a <b> inside, or a span a sentence). */
const whole = (root: HTMLElement, text: string) =>
  within(root).getByText((_, el) => el?.textContent === text && ![...el.children].some((c) => c.textContent === text));

const cardsOf = () => screen.getAllByRole("article") as HTMLElement[];
/** A card's words as a reader gets them: one space between its parts. */
const said = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

/** What a card must draw for `plan`, in the order it draws it. */
function expectCard(card: HTMLElement, plan: PlanCard) {
  expect(card.dataset.card).toBe(plan.id);
  expect(within(card).getByRole("heading", { level: 3 })).toHaveTextContent(plan.name);
  expect(within(card).getByText(plan.tagline)).toBeInTheDocument();
  expect(within(card).getByText(plan.price)).toBeInTheDocument();
  whole(card, plan.billing);
  // what the plan gives: the figure and its unit, the credits behind it, one way to spend them
  expect(said(card.querySelector("[data-allowance]"))).toBe(`${plan.allowance.figure} ${plan.allowance.unit}`);
  expect(within(card).getByText(plan.allowance.credits)).toBeInTheDocument();
  const mix = card.querySelector<HTMLElement>("[data-mix]")!;
  expect(within(mix).getByText(plan.allowance.mixTitle)).toBeInTheDocument();
  expect(within(mix).getAllByRole("listitem").map(said)).toEqual(plan.allowance.mix.map((m) => `${m.count} ${m.what}`));
  // the button, then this plan's terms right under it, then what is included
  const link = within(card).getByRole("link", { name: plan.action });
  expect(link).toHaveAttribute("href", plan.href);
  expect(link.nextElementSibling).toHaveAttribute("data-terms");
  expect(link.nextElementSibling).toHaveTextContent(plan.terms);
  expect(link.nextElementSibling!.nextElementSibling).toHaveTextContent(plan.includedTitle);
  for (const line of plan.included) expect(within(card).getByText(line)).toBeInTheDocument();
  // the card's eight rows, which the CSS grid lines up across the cards (price.module.css: `repeat(8, auto)`)
  expect(card.children).toHaveLength(8);
}

describe("price", () => {
  it("shows the trial line once, what the dollar buys, and one card per plan with its own terms", () => {
    render(<Price />);
    const w = priceWords();
    expect(screen.getAllByText(w.trialLine)).toHaveLength(1);
    // what the dollar buys: every line with its note (a card's list may say a line again, so look inside the box)
    const stack = within(screen.getByRole("heading", { level: 3, name: w.stack.title }).parentElement!);
    for (const row of w.stack.rows) expect(stack.getByText(row.what).closest("li")).toHaveTextContent(row.note);
    const cards = cardsOf();
    expect(cards).toHaveLength(w.plans.length);
    for (const [i, card] of cards.entries()) expectCard(card, w.plans[i]!);
  });

  it("has no Everything-in-Attila grid and no trial track", () => {
    render(<Price />);
    expect(screen.queryByText("Everything in Attila")).toBeNull();
    // The removed track was a Today / then / cancel timeline box. The one line under a card's button ("$1 today, then
    // $49 a month. Cancel anytime.") is not it: there is still no "Today" step anywhere, and no list of steps.
    expect(screen.queryByText("Today")).toBeNull();
    for (const card of cardsOf()) expect(card.querySelectorAll("[data-terms]")).toHaveLength(1);
  });

  it("draws Creator, Pro and Studio in order of price, each with what it gives and its own link", () => {
    const w = buildPriceWords(MAIN);
    render(<Price words={w} />);
    const cards = cardsOf();
    expect(cards.map((c) => c.dataset.card)).toEqual(["starter", "pro", "studio"]);
    for (const c of cards) expect(c).toHaveAttribute("data-price-card");
    for (const [i, card] of cards.entries()) expectCard(card, w.plans[i]!);
    const [creator, pro, studio] = cards as [HTMLElement, HTMLElement, HTMLElement];

    expect(said(creator.querySelector("[data-allowance]"))).toBe("50 videos tested a month");
    expect(within(creator).getByText("500 credits a month. Spend them on tests, remixes, scripts and hooks.")).toBeInTheDocument();
    expect(within(creator.querySelector<HTMLElement>("[data-mix]")!).getAllByRole("listitem").map(said)).toEqual(["30 tests", "15 remixes", "25 scripts"]);
    expect(within(creator).getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=starter");
    whole(creator, "$1 today, then $49 a month. Cancel anytime.");
    expect(within(creator).getByText("What’s included")).toBeInTheDocument();

    expect(within(pro).getByText("Best value")).toBeInTheDocument();
    expect(said(pro.querySelector("[data-allowance]"))).toBe("150 videos tested a month");
    expect(within(pro).getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=pro");
    whole(pro, "$1 today, then $99 a month. Cancel anytime.");
    expect(within(pro).getByText("Everything in Creator, plus:")).toBeInTheDocument();
    // one badge on the page: the highlighted plan's
    expect(within(creator).queryByText("Best value")).toBeNull();
    expect(within(studio).queryByText("Best value")).toBeNull();

    expect(within(studio).getByRole("heading", { level: 3 })).toHaveTextContent("Studio");
    expect(within(studio).getByText("$499")).toBeInTheDocument();
    expect(said(studio.querySelector("[data-allowance]"))).toBe("Unlimited videos tested, up to 30 a day");
    expect(within(studio).getByText("No monthly limit. Up to 300 credits a day for tests, remixes, scripts and hooks.")).toBeInTheDocument();
    expect(within(studio.querySelector<HTMLElement>("[data-mix]")!).getByText("One day could be")).toBeInTheDocument();
    expect(within(studio).getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=studio");
    whole(studio, "$1 today, then $499 a month. Cancel anytime.");
    expect(within(studio).getByText("Everything in Pro, plus:")).toBeInTheDocument();
    // nothing the app cannot give: no seats (price-words.ts TEAM_SEATS_LIVE), no API
    expect(document.getElementById("price")!.textContent).not.toMatch(/seats?\b|\bAPI\b/i);
  });

  it("draws every figure from the source: other numbers in, other numbers on the cards", () => {
    const w = buildPriceWords(ODD);
    render(<Price words={w} />);
    const [solo, max, team] = cardsOf() as [HTMLElement, HTMLElement, HTMLElement];
    for (const [i, card] of [solo, max, team].entries()) expectCard(card, w.plans[i]!);
    expect(said(solo.querySelector("[data-allowance]"))).toBe("35 videos tested a month");
    expect(within(solo.querySelector<HTMLElement>("[data-mix]")!).getAllByRole("listitem").map(said)).toEqual(["21 tests", "14 remixes", "23 scripts"]);
    whole(solo, "$2 today, then $50 a month. Cancel anytime.");
    expect(within(solo).getByRole("link", { name: "Start for $2" })).toHaveAttribute("href", "/start?plan=starter");
    expect(within(max).getByText("Top")).toBeInTheDocument();
    expect(within(max).getByText("4× the videos tested: 140 a month")).toBeInTheDocument();
    expect(said(team.querySelector("[data-allowance]"))).toBe("Unlimited videos tested, up to 22 a day");
    whole(team, "$2 today, then $600 a month. Cancel anytime.");
    expect(document.getElementById("price")!.textContent).not.toMatch(/\$49|\$99|\$499|1,500|\b30 a day/);
  });

  it("draws the year from the billing values: the saving, the struck month, the annual link, no Studio", () => {
    const w = buildPriceWords(BILLING);
    render(<Price words={w} />);
    const cards = cardsOf();
    expect(cards.map((c) => c.dataset.card)).toEqual(["starter", "pro", "yearly"]);
    for (const [i, card] of cards.entries()) expectCard(card, w.plans[i]!);

    const [creator, pro, year] = cards as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(creator).getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=starter");
    expect(within(pro).getByText("Best value")).toBeInTheDocument();
    expect(within(pro).getByRole("link", { name: "Start for $1" })).toHaveAttribute("href", "/start?plan=pro");

    expect(within(year).getByRole("heading", { level: 3 })).toHaveTextContent(/^Yearly$/); // the saving is beside the name, not in it
    expect(within(year).getByText("Save $189")).toBeInTheDocument();
    expect(within(year).getByText("$33")).toBeInTheDocument();
    expect(within(year).getByText("$49").tagName).toBe("S");
    const billed = whole(year, "$399 billed today");
    expect(billed.querySelector("b")).toHaveTextContent("$399"); // the amount in bold, as the prototype
    expect(within(year).getByRole("link", { name: "Pay yearly" })).toHaveAttribute("href", "/start?plan=starter&cycle=annual");
    expect(whole(year, "No trial. The year starts today.")).toHaveAttribute("data-terms");
    expect(document.getElementById("price")!.textContent).not.toMatch(/Studio|\$499/);
  });

  it("appends the year after the three monthly cards when pricing has all of them", () => {
    render(<Price words={buildPriceWords(FOUR)} />);
    expect(cardsOf().map((c) => c.dataset.card)).toEqual(["starter", "pro", "studio", "yearly"]);
    // four cards: the grid is told, so each is drawn a little tighter
    expect(cardsOf()[0]!.parentElement).toHaveAttribute("data-many");
    cleanup();
    render(<Price words={buildPriceWords(MAIN)} />);
    expect(cardsOf()[0]!.parentElement).not.toHaveAttribute("data-many");
  });

  it("keeps the line under the cards and the trial line out of the cards", () => {
    const w = buildPriceWords(MAIN);
    render(<Price words={w} />);
    expect(screen.getByText(w.underCards)).toBeInTheDocument();
    for (const card of cardsOf()) {
      expect(card.textContent).not.toContain(w.trialLine);
      expect(card.textContent).not.toMatch(/days for|\d+ days/); // the trial's length is said once, above
    }
  });

  it("puts what the dollar buys above the cards, after the trial line", () => {
    const w = buildPriceWords(MAIN);
    render(<Price words={w} />);
    const stack = screen.getByRole("heading", { level: 3, name: "What $1 gets you" });
    const after = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(screen.getByText(w.trialLine), stack)).toBe(true);
    expect(after(stack, cardsOf()[0]!)).toBe(true);
    const rows = within(stack.parentElement!).getAllByRole("listitem");
    expect(rows.map(said)).toEqual(w.stack.rows.map((r) => `${r.what} ${r.note}`));
  });
});

describe("the phone's plan switcher", () => {
  const section = () => document.getElementById("price")!;
  /** The cards' switcher (the compare table has its own, tested below). */
  const radio = (name: string) =>
    within(screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick })).getByRole("radio", { name });

  it("offers one choice per card, Pro picked, and the section shows Pro before any script runs", () => {
    render(<Price words={buildPriceWords(MAIN)} />);
    const group = screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Creator", "Pro", "Studio"]);
    expect(within(group).getByRole("radio", { checked: true })).toHaveTextContent("Pro");
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
    expect(section()).toHaveAttribute("data-plan", "pro");
  });

  it("offers four choices with the year, and three after billing stops offering Studio", () => {
    render(<Price words={buildPriceWords(FOUR)} />);
    const names = () => within(screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick })).getAllByRole("radio").map((r) => r.textContent);
    expect(names()).toEqual(["Creator", "Pro", "Studio", "Yearly"]);
    cleanup();
    render(<Price words={buildPriceWords(BILLING)} />);
    expect(names()).toEqual(["Creator", "Pro", "Yearly"]);
  });

  it("puts the picked plan on the section, so the cards (and the compare table) show it", () => {
    render(<Price words={buildPriceWords(MAIN)} />);
    fireEvent.click(radio("Studio"));
    expect(section()).toHaveAttribute("data-plan", "studio");
    expect(radio("Studio")).toHaveAttribute("aria-checked", "true");
    expect(radio("Pro")).toHaveAttribute("aria-checked", "false");
    fireEvent.click(radio("Creator"));
    expect(section()).toHaveAttribute("data-plan", "starter");
  });

  it("names on the section only plans that have a card to show", () => {
    render(<Price words={buildPriceWords(FOUR)} />);
    const shown = cardsOf().map((c) => c.dataset.card);
    for (const name of ["Creator", "Pro", "Studio", "Yearly"]) {
      fireEvent.click(radio(name));
      expect(shown).toContain(section().dataset.plan);
    }
  });

  it("moves with the arrow keys, wrapping at the ends, and takes the focus along", () => {
    render(<Price words={buildPriceWords(MAIN)} />);
    const pro = radio("Pro");
    act(() => pro.focus());
    fireEvent.keyDown(pro, { key: "ArrowRight" });
    const studio = radio("Studio");
    expect(section()).toHaveAttribute("data-plan", "studio");
    expect(document.activeElement).toBe(studio);
    expect(studio.tabIndex).toBe(0);
    fireEvent.keyDown(studio, { key: "ArrowRight" });
    expect(section()).toHaveAttribute("data-plan", "starter");
    fireEvent.keyDown(radio("Creator"), { key: "ArrowLeft" });
    expect(section()).toHaveAttribute("data-plan", "studio");
    fireEvent.keyDown(studio, { key: "ArrowDown" });
    expect(section()).toHaveAttribute("data-plan", "starter");
  });

  it("has no accessibility violations in the offer, the switcher, the cards and the table: three cards, and the year", async () => {
    // The parts this file covers. (The app pieces and the cost block between them have their own tests.)
    for (const src of [MAIN, BILLING, FOUR]) {
      render(<Price words={buildPriceWords(src)} />);
      const parts = [
        screen.getByRole("heading", { level: 3, name: /^What \$\d+ gets you$/ }).parentElement!,
        screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick }),
        cardsOf()[0]!.parentElement!,
        screen.getByRole("table", { name: WORDS.offer.compare.title }).closest("details")!,
      ];
      for (const part of parts) {
        // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
        expect(await axe(part)).toHaveNoViolations();
      }
      cleanup();
    }
  });

  it("has no accessibility violations in the whole section", async () => {
    const { container } = render(<Price words={buildPriceWords(MAIN)} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("the compare table", () => {
  it("is folded away under the cards, behind one line that opens it without script", () => {
    render(<Price />);
    const fold = screen.getByRole("table", { name: WORDS.offer.compare.title }).closest("details")!;
    expect(fold).not.toBeNull();
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")).toHaveTextContent(WORDS.offer.compare.open);
    // the cards stay outside the fold
    for (const card of cardsOf()) expect(fold.contains(card)).toBe(false);
  });

  const section = () => document.getElementById("price")!;
  const table = () => screen.getByRole("table", { name: WORDS.offer.compare.title });
  const cellsOf = (label: string) => [...within(table()).getByRole("rowheader", { name: label }).parentElement!.querySelectorAll("td")];

  it("renders the compare table from the price words", () => {
    render(<Price />);
    const t = screen.getByRole("table", { name: "Compare plans" });
    const w = priceWords();
    for (const c of w.compare.columns) expect(within(t).getByRole("columnheader", { name: new RegExp(c.name) })).toBeInTheDocument();
    for (const g of w.compare.groups) for (const r of g.rows) expect(within(t).getByRole("rowheader", { name: r.label })).toBeInTheDocument();
    expect(within(t).getAllByLabelText("Included").length).toBeGreaterThan(0);
  });

  it("has the Studio column: unlimited with its daily limit, its support, no seats row", () => {
    const w = buildPriceWords(MAIN);
    render(<Price words={w} />);
    const heads = within(table()).getAllByRole("columnheader");
    expect(heads.map((h) => h.dataset.col)).toEqual(["label", "starter", "pro", "studio"]);
    expect(heads[3]).toHaveTextContent("Studio");
    expect(heads[3]).toHaveTextContent("$499 a month");
    expect(cellsOf("Credits each month").map((c) => c.textContent)).toEqual(["500", "1,500", "Unlimited, up to 300 a day"]);
    expect(cellsOf("Videos tested each month").map((c) => c.textContent)).toEqual(["Up to 50", "Up to 150", "Up to 30 a day"]);
    expect(cellsOf("How it starts").map((c) => c.textContent)).toEqual(Array(3).fill("3 days for $1, 50 credits"));
    expect(cellsOf("Support").map((c) => c.textContent)).toEqual(["Standard", "Priority", "Dedicated"]);
    expect(within(table()).queryByRole("rowheader", { name: "Seats" })).toBeNull();
    // every yes/no row says yes for Studio too
    expect(cellsOf("Your strategist, 24/7").map((c) => c.dataset.col)).toEqual(["starter", "pro", "studio"]);
    expect(cellsOf("Your strategist, 24/7").every((c) => within(c).queryByLabelText("Included"))).toBe(true);
    expect(cellsOf("A video tested")[0]).toHaveAttribute("colspan", "3");
  });

  it("draws the seats row once seats are switched on", () => {
    render(<Price words={buildPriceWords(MAIN, { seatsLive: true })} />);
    expect(cellsOf("Seats").map((c) => c.textContent)).toEqual(["1", "1", "5"]);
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
      expect(head).toHaveAttribute("data-col", "group");
      expect(bodies[i]!.querySelectorAll("th[scope='row']")).toHaveLength(g.rows.length);
    }

    // every cell says which column it is, so a phone can show one plan
    for (const cell of t.querySelectorAll("th, td")) expect(cell).toHaveAttribute("data-col");

    // words as words, true as a check; each value in its plan's column
    const credits = cellsOf("Credits each month");
    expect(credits.map((c) => c.dataset.col)).toEqual(ids);
    expect(credits.map((c) => c.textContent)).toEqual(["500", "1,500", "500"]);
    expect(cellsOf("How it starts").map((c) => c.textContent)).toEqual(["7 days for $1, 100 credits", "7 days for $1, 100 credits", "No trial"]);
    expect(cellsOf("Support").map((c) => c.textContent)).toEqual(["Standard", "Priority", "Standard"]);
    expect(cellsOf("Your strategist, 24/7").every((c) => within(c).queryByLabelText("Included"))).toBe(true);

    // a value for every plan: one cell across all the plan columns
    const test = cellsOf("A video tested");
    expect(test).toHaveLength(1);
    expect(test[0]).toHaveTextContent("10 credits");
    expect(test[0]).toHaveAttribute("colspan", String(ids.length));
    expect(test[0]).toHaveAttribute("data-col", "all");
  });

  it("has the two monthly columns only when pricing offers two and has no year", () => {
    const { ANNUAL: _, ...two } = BILLING;
    render(<Price words={buildPriceWords(two)} />);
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
    render(<Price words={buildPriceWords(MAIN)} />);
    const cardsPick = screen.getByRole("radiogroup", { name: WORDS.offer.plans.pick });
    const tablePick = screen.getByRole("radiogroup", { name: WORDS.offer.compare.pick });
    const checked = (g: HTMLElement) => within(g).getByRole("radio", { checked: true }).textContent;
    expect(within(tablePick).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Creator", "Pro", "Studio"]);
    expect([checked(cardsPick), checked(tablePick)]).toEqual(["Pro", "Pro"]);

    fireEvent.click(within(tablePick).getByRole("radio", { name: "Studio" }));
    expect(section()).toHaveAttribute("data-plan", "studio");
    expect([checked(cardsPick), checked(tablePick)]).toEqual(["Studio", "Studio"]);
    expect(within(cardsPick).getByRole("radio", { name: "Studio" }).tabIndex).toBe(0);

    fireEvent.click(within(cardsPick).getByRole("radio", { name: "Creator" }));
    expect(section()).toHaveAttribute("data-plan", "starter");
    expect([checked(cardsPick), checked(tablePick)]).toEqual(["Creator", "Creator"]);

    const creator = within(tablePick).getByRole("radio", { name: "Creator" });
    act(() => creator.focus());
    fireEvent.keyDown(creator, { key: "ArrowLeft" });
    expect(section()).toHaveAttribute("data-plan", "studio");
    expect(document.activeElement).toBe(within(tablePick).getByRole("radio", { name: "Studio" }));
    expect(checked(cardsPick)).toBe("Studio");
  });
});
